use serde::Serialize;
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Manager};

const BUFFER_SIZE: usize = 1024 * 1024;
static CANCEL_REQUESTED: AtomicBool = AtomicBool::new(false);

#[derive(Debug, Clone, Serialize)]
pub struct MigrationPlan {
    pub same_disk: bool,
    pub target_exists: bool,
    pub file_count: u64,
    pub total_bytes: u64,
    pub conflict_count: u64,
    pub free_space: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MigrationProgress {
    pub copied: u64,
    pub total: u64,
    pub bytes: u64,
    pub total_bytes: u64,
    pub current_file: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct MigrationResult {
    pub moved_files: u64,
    pub skipped_conflicts: u64,
}

struct CopyContext {
    copied: u64,
    bytes: u64,
    total: u64,
    total_bytes: u64,
    skipped: u64,
    created: Vec<PathBuf>,
}

fn same_disk(a: &Path, b: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::ffi::OsStrExt;
        let root = |p: &Path| -> Option<u16> {
            p.components()
                .next()
                .and_then(|c| c.as_os_str().encode_wide().next())
                .map(|c| {
                    if (b'a' as u16..=b'z' as u16).contains(&c) {
                        c - 32
                    } else {
                        c
                    }
                })
        };
        match (root(a), root(b)) {
            (Some(x), Some(y)) => x == y,
            _ => true,
        }
    }
    #[cfg(not(windows))]
    {
        let _ = (a, b);
        true
    }
}

/// 解析路径上已存在的最长前缀并规范化，避免 Windows 大小写/ junction 造成
/// 「同目录不同写法」被误判为不同目录，进而复制进自身再删除源目录。
fn canonical_existing_prefix(path: &Path) -> PathBuf {
    let mut cursor = path.to_path_buf();
    loop {
        if cursor.exists() {
            return fs::canonicalize(&cursor).unwrap_or(cursor);
        }
        if !cursor.pop() {
            return path.to_path_buf();
        }
    }
}

fn is_cross_device(err: &std::io::Error) -> bool {
    #[cfg(windows)]
    {
        // ERROR_NOT_SAME_DEVICE
        err.raw_os_error() == Some(17)
    }
    #[cfg(not(windows))]
    {
        // EXDEV
        err.raw_os_error() == Some(18)
    }
}

fn paths_overlap(from: &Path, to: &Path) -> bool {
    let from_key = canonical_existing_prefix(from);
    let to_key = canonical_existing_prefix(to);
    from_key == to_key || to_key.starts_with(&from_key)
}

#[cfg(windows)]
fn available_space(path: &Path) -> Option<u64> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    let wide: Vec<u16> = OsStr::new(path).encode_wide().chain(Some(0)).collect();
    let mut free: u64 = 0;
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
        )
    };
    if ok != 0 {
        Some(free)
    } else {
        None
    }
}

#[cfg(windows)]
#[link(name = "kernel32")]
extern "system" {
    fn GetDiskFreeSpaceExW(
        directory_name: *const u16,
        free_bytes_available: *mut u64,
        total_bytes: *mut u64,
        total_free_bytes: *mut u64,
    ) -> i32;
}

#[cfg(not(windows))]
fn available_space(_: &Path) -> Option<u64> {
    None
}

fn scan_dir(dir: &Path, count: &mut u64, bytes: &mut u64) -> Result<(), String> {
    for entry in fs::read_dir(dir).map_err(|e| format!("读取目录失败：{}", e))? {
        let entry = entry.map_err(|e| format!("读取目录项失败：{}", e))?;
        let path = entry.path();
        let meta =
            fs::symlink_metadata(&path).map_err(|e| format!("读取文件信息失败：{}", e))?;
        if meta.file_type().is_symlink() {
            return Err(format!("源目录包含符号链接，暂不支持迁移：{}", path.display()));
        }
        if meta.is_dir() {
            scan_dir(&path, count, bytes)?;
        } else if meta.is_file() {
            *count += 1;
            *bytes += meta.len();
        }
    }
    Ok(())
}

fn count_conflicts(from: &Path, to: &Path) -> Result<u64, String> {
    let mut conflicts = 0;
    for entry in fs::read_dir(from).map_err(|e| format!("读取目录失败：{}", e))? {
        let entry = entry.map_err(|e| format!("读取目录项失败：{}", e))?;
        let src = entry.path();
        let dst = to.join(entry.file_name());
        let meta =
            fs::symlink_metadata(&src).map_err(|e| format!("读取文件信息失败：{}", e))?;
        if meta.file_type().is_symlink() {
            return Err(format!("源目录包含符号链接，暂不支持迁移：{}", src.display()));
        }
        if meta.is_dir() && dst.is_dir() {
            conflicts += count_conflicts(&src, &dst)?;
        } else if dst.symlink_metadata().is_ok() {
            conflicts += 1;
        }
    }
    Ok(conflicts)
}

fn emit_progress(
    ctx: &CopyContext,
    current_file: &str,
    on_progress: &mut dyn FnMut(&MigrationProgress),
) {
    on_progress(&MigrationProgress {
        copied: ctx.copied,
        total: ctx.total,
        bytes: ctx.bytes,
        total_bytes: ctx.total_bytes,
        current_file: current_file.to_string(),
    });
}

fn copy_file_chunked(
    from: &Path,
    to: &Path,
    is_cancelled: &dyn Fn() -> bool,
) -> Result<(), String> {
    let mut src = File::open(from).map_err(|e| format!("读取文件失败：{}", e))?;
    let mut dst = File::create(to).map_err(|e| format!("创建文件失败：{}", e))?;
    let mut buf = vec![0u8; BUFFER_SIZE];
    loop {
        if is_cancelled() {
            drop(dst);
            let _ = fs::remove_file(to);
            return Err("已取消迁移".into());
        }
        let read = src.read(&mut buf).map_err(|e| format!("读取文件失败：{}", e))?;
        if read == 0 {
            break;
        }
        dst.write_all(&buf[..read])
            .map_err(|e| format!("写入文件失败：{}", e))?;
    }
    dst.flush().map_err(|e| format!("写入文件失败：{}", e))?;
    Ok(())
}

fn rollback(created: &[PathBuf]) {
    for path in created.iter().rev() {
        if path.is_dir() {
            let _ = fs::remove_dir_all(path);
        } else {
            let _ = fs::remove_file(path);
        }
    }
}

fn copy_recursive(
    from: &Path,
    to: &Path,
    ctx: &mut CopyContext,
    on_progress: &mut dyn FnMut(&MigrationProgress),
    is_cancelled: &dyn Fn() -> bool,
) -> Result<(), String> {
    match to.symlink_metadata() {
        Err(_) => {
            fs::create_dir_all(to).map_err(|e| format!("创建目标目录失败：{}", e))?;
            ctx.created.push(to.to_path_buf());
        }
        Ok(meta) if meta.is_dir() => {}
        Ok(_) => return Err(format!("目标路径不是有效目录：{}", to.display())),
    }
    for entry in fs::read_dir(from).map_err(|e| format!("读取目录失败：{}", e))? {
        if is_cancelled() {
            return Err("已取消迁移".into());
        }
        let entry = entry.map_err(|e| format!("读取目录项失败：{}", e))?;
        let src = entry.path();
        let dst = to.join(entry.file_name());
        let meta =
            fs::symlink_metadata(&src).map_err(|e| format!("读取文件信息失败：{}", e))?;
        let name = src.to_string_lossy().to_string();
        if meta.file_type().is_symlink() {
            return Err(format!("源目录包含符号链接，暂不支持迁移：{}", src.display()));
        }
        if meta.is_dir() {
            copy_recursive(&src, &dst, ctx, &mut *on_progress, is_cancelled)?;
        } else if meta.is_file() {
            if dst.symlink_metadata().is_ok() {
                // 口径：保留目标（含悬空符号链接），同名文件不覆盖
                ctx.skipped += 1;
                ctx.copied += 1;
                ctx.bytes += meta.len();
                emit_progress(ctx, &name, &mut *on_progress);
                continue;
            }
            copy_file_chunked(&src, &dst, is_cancelled)?;
            ctx.created.push(dst);
            ctx.copied += 1;
            ctx.bytes += meta.len();
            emit_progress(ctx, &name, &mut *on_progress);
        }
    }
    Ok(())
}

fn migrate_dir(
    from: &Path,
    to: &Path,
    on_progress: Option<&mut dyn FnMut(&MigrationProgress)>,
    is_cancelled: &dyn Fn() -> bool,
) -> Result<MigrationResult, String> {
    if !from.is_dir() {
        return Err("源目录不存在或不是有效目录".into());
    }
    if to.exists() && !to.is_dir() {
        return Err("目标路径不是有效目录".into());
    }
    if paths_overlap(from, to) {
        return Err("目标目录不能与源目录相同或位于源目录内".into());
    }
    if let Some(parent) = to.parent() {
        if !parent.is_dir() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("创建目标父目录失败：{}", e))?;
        }
    }

    let same_disk = same_disk(from, to);
    if same_disk && !to.exists() {
        if is_cancelled() {
            return Err("已取消迁移".into());
        }
        match fs::rename(from, to) {
            Ok(()) => {
                if let Some(cb) = on_progress {
                    cb(&MigrationProgress {
                        copied: 1,
                        total: 1,
                        bytes: 0,
                        total_bytes: 0,
                        current_file: to.to_string_lossy().to_string(),
                    });
                }
                return Ok(MigrationResult {
                    moved_files: 0,
                    skipped_conflicts: 0,
                });
            }
            Err(err) if is_cross_device(&err) => {
                // 同盘符但不同卷（挂载点 / subst），回退到复制流程
            }
            Err(err) => return Err(format!("移动目录失败：{}", err)),
        }
    }

    let mut total = 0;
    let mut total_bytes = 0;
    scan_dir(from, &mut total, &mut total_bytes)?;

    if !same_disk {
        if let Some(free) = to.parent().and_then(available_space) {
            if free < total_bytes {
                return Err(format!(
                    "目标磁盘剩余空间不足（需要 {} 字节，剩余 {} 字节）",
                    total_bytes, free
                ));
            }
        }
    }

    let mut ctx = CopyContext {
        copied: 0,
        bytes: 0,
        total,
        total_bytes,
        skipped: 0,
        created: Vec::new(),
    };
    let mut noop = |_: &MigrationProgress| {};
    let callback: &mut dyn FnMut(&MigrationProgress) = match on_progress {
        Some(cb) => cb,
        None => &mut noop,
    };
    if let Err(err) = copy_recursive(from, to, &mut ctx, callback, is_cancelled) {
        rollback(&ctx.created);
        return Err(err);
    }
    if ctx.copied != total {
        rollback(&ctx.created);
        return Err("迁移未完成，已恢复原目录".into());
    }

    // 最后一个进度事件发出后用户仍可能点取消，删除源目录前再检查一次
    if is_cancelled() {
        rollback(&ctx.created);
        return Err("已取消迁移".into());
    }
    fs::remove_dir_all(from).map_err(|e| {
        format!(
            "源目录删除失败（目标已完整，请手动删除源目录）：{}",
            e
        )
    })?;
    Ok(MigrationResult {
        moved_files: total - ctx.skipped,
        skipped_conflicts: ctx.skipped,
    })
}

fn build_plan(from_path: &Path, to_path: &Path) -> Result<MigrationPlan, String> {
    if !from_path.is_dir() {
        return Err("源目录不存在或不是有效目录".into());
    }
    if to_path.exists() && !to_path.is_dir() {
        return Err("目标路径不是有效目录".into());
    }
    if paths_overlap(from_path, to_path) {
        return Err("目标目录不能与源目录相同或位于源目录内".into());
    }

    let mut file_count = 0;
    let mut total_bytes = 0;
    scan_dir(from_path, &mut file_count, &mut total_bytes)?;
    let target_exists = to_path.exists();
    let conflict_count = if target_exists {
        count_conflicts(from_path, to_path)?
    } else {
        0
    };
    let same_disk = same_disk(from_path, to_path);
    let free_space = if !same_disk {
        to_path.parent().and_then(available_space)
    } else {
        None
    };
    Ok(MigrationPlan {
        same_disk,
        target_exists,
        file_count,
        total_bytes,
        conflict_count,
        free_space,
    })
}

#[tauri::command]
pub async fn plan_directory_migration(from: String, to: String) -> Result<MigrationPlan, String> {
    tauri::async_runtime::spawn_blocking(move || build_plan(Path::new(&from), Path::new(&to)))
        .await
        .map_err(|e| format!("读取迁移计划失败：{}", e))?
}

#[tauri::command]
pub async fn execute_directory_migration(
    app: AppHandle,
    from: String,
    to: String,
) -> Result<MigrationResult, String> {
    CANCEL_REQUESTED.store(false, Ordering::SeqCst);
    tauri::async_runtime::spawn_blocking(move || {
        use std::time::{Duration, Instant};
        let mut last_emit = Instant::now();
        let mut emit = |progress: &MigrationProgress| {
            let now = Instant::now();
            if now.duration_since(last_emit) >= Duration::from_millis(100)
                || progress.copied >= progress.total
            {
                last_emit = now;
                let _ = app.emit_all("migration://progress", progress.clone());
            }
        };
        let result = migrate_dir(
            Path::new(&from),
            Path::new(&to),
            Some(&mut emit),
            &|| CANCEL_REQUESTED.load(Ordering::SeqCst),
        );
        CANCEL_REQUESTED.store(false, Ordering::SeqCst);
        result
    })
    .await
    .map_err(|e| format!("迁移任务执行失败：{}", e))?
}

#[tauri::command]
pub fn cancel_directory_migration() {
    CANCEL_REQUESTED.store(true, Ordering::SeqCst);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::AtomicBool;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_dir(prefix: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        std::env::temp_dir().join(format!("xspider_mig_{}_{}", prefix, nanos))
    }

    fn never_cancel() -> bool {
        false
    }

    #[test]
    fn same_disk_fast_path_renames() {
        let root = unique_dir("rename");
        let from = root.join("from");
        let to = root.join("to");
        fs::create_dir_all(&from).unwrap();
        fs::write(from.join("a.txt"), "hello").unwrap();
        let result = migrate_dir(&from, &to, None, &never_cancel);
        assert!(result.is_ok(), "{:?}", result);
        assert!(!from.exists());
        assert_eq!(fs::read_to_string(to.join("a.txt")).unwrap(), "hello");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn plan_reports_files_bytes_and_conflicts() {
        let root = unique_dir("plan");
        let from = root.join("from");
        let to = root.join("to");
        fs::create_dir_all(from.join("sub")).unwrap();
        fs::create_dir_all(&to).unwrap();
        fs::write(from.join("a.txt"), "hello").unwrap();
        fs::write(from.join("sub/b.txt"), "world!").unwrap();
        fs::write(to.join("a.txt"), "existing").unwrap();
        let plan = build_plan(&from, &to).unwrap();
        assert_eq!(plan.file_count, 2);
        assert_eq!(plan.total_bytes, 11);
        assert_eq!(plan.conflict_count, 1);
        assert!(plan.target_exists);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn merges_target_keeping_existing_files_then_removes_source() {
        let root = unique_dir("merge");
        let from = root.join("from");
        let to = root.join("to");
        fs::create_dir_all(from.join("sub")).unwrap();
        fs::create_dir_all(to.join("sub")).unwrap();
        fs::write(from.join("a.txt"), "new").unwrap();
        fs::write(to.join("a.txt"), "old").unwrap();
        fs::write(from.join("sub/b.txt"), "added").unwrap();
        let result = migrate_dir(&from, &to, None, &never_cancel);
        assert!(result.is_ok(), "{:?}", result);
        assert_eq!(result.unwrap().skipped_conflicts, 1);
        assert!(!from.exists());
        assert_eq!(fs::read_to_string(to.join("a.txt")).unwrap(), "old");
        assert_eq!(fs::read_to_string(to.join("sub/b.txt")).unwrap(), "added");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn cancel_rolls_back_target_and_keeps_source() {
        let root = unique_dir("cancel");
        let from = root.join("from");
        let to = root.join("to");
        fs::create_dir_all(&from).unwrap();
        fs::create_dir_all(&to).unwrap();
        fs::write(from.join("a.txt"), "hello").unwrap();
        fs::write(from.join("b.txt"), "world").unwrap();
        let flag = AtomicBool::new(false);
        let mut cancel_after_first = |_: &MigrationProgress| {
            flag.store(true, Ordering::SeqCst);
        };
        let result = migrate_dir(
            &from,
            &to,
            Some(&mut cancel_after_first),
            &|| flag.load(Ordering::SeqCst),
        );
        assert!(result.is_err());
        assert!(from.exists());
        assert_eq!(fs::read_to_string(from.join("a.txt")).unwrap(), "hello");
        assert_eq!(fs::read_to_string(from.join("b.txt")).unwrap(), "world");
        assert!(!to.join("a.txt").exists());
        assert!(!to.join("b.txt").exists());
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(windows)]
    #[test]
    fn refuses_same_directory_with_different_case() {
        let root = unique_dir("case");
        let from = root.join("From");
        fs::create_dir_all(&from).unwrap();
        fs::write(from.join("a.txt"), "keep").unwrap();
        let to = root.join("from");
        let result = migrate_dir(&from, &to, None, &never_cancel);
        assert!(result.is_err());
        assert_eq!(fs::read_to_string(from.join("a.txt")).unwrap(), "keep");
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn refuses_target_inside_source() {
        let root = unique_dir("nested");
        let from = root.join("from");
        fs::create_dir_all(&from).unwrap();
        fs::write(from.join("a.txt"), "keep").unwrap();
        let to = from.join("child");
        let result = migrate_dir(&from, &to, None, &never_cancel);
        assert!(result.is_err());
        assert_eq!(fs::read_to_string(from.join("a.txt")).unwrap(), "keep");
        fs::remove_dir_all(&root).unwrap();
    }

    #[cfg(unix)]
    #[test]
    fn refuses_symlink_in_source() {
        let root = unique_dir("symlink");
        let from = root.join("from");
        let to = root.join("to");
        fs::create_dir_all(&from).unwrap();
        std::os::unix::fs::symlink("a.txt", from.join("link.txt")).unwrap();
        let result = migrate_dir(&from, &to, None, &never_cancel);
        assert!(result.is_err());
        assert!(!to.exists());
        fs::remove_dir_all(&root).unwrap();
    }
}
