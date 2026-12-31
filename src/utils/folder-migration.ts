import { invoke } from '@tauri-apps/api';
import { listen } from '@tauri-apps/api/event';
import { FavoriteAccount } from '../interfaces/FavoriteAccount';
import { FavoriteFolder } from '../interfaces/FavoriteFolder';
import { useDownloadStore } from '../stores/download';
import { normalizeFolderId } from '../stores/favorites';
import { AriaStatus } from './aria2';
import {
  buildFavoriteFolderPath,
  findAccountDirUnder,
  isExistingDirectory,
} from './preset-dir';

export interface MigrationPlan {
  accountId: string;
  screenName: string;
  from: string;
  to: string;
  /** 源目录来自账号预设目录，迁移成功后需要把预设指向新目录 */
  presetDir?: string;
}

export interface DirectoryPlanInfo {
  same_disk: boolean;
  target_exists: boolean;
  file_count: number;
  total_bytes: number;
  conflict_count: number;
  free_space: number | null;
}

export interface MigrationProgressInfo {
  copied: number;
  total: number;
  bytes: number;
  total_bytes: number;
  current_file: string;
}

export interface MigrationResultInfo {
  moved_files: number;
  skipped_conflicts: number;
}

export interface MigrationCheck {
  plans: MigrationPlan[];
}

const ACTIVE_STATUSES = [
  AriaStatus.Waiting,
  AriaStatus.Active,
  AriaStatus.Paused,
];

/** 是否存在进行中或等待中的下载/爬虫任务 */
export function hasActiveDownloads(): boolean {
  const state = useDownloadStore.getState();
  return (
    state.creationTasks.length > 0 ||
    state.downloadTasks.some((task) => ACTIVE_STATUSES.includes(task.status))
  );
}

/** 计算换收藏夹时可选迁移的本地账号目录 */
export async function checkFolderMigration(
  accounts: FavoriteAccount[],
  folders: FavoriteFolder[],
  targetFolderId: string,
): Promise<MigrationCheck> {
  const targetFolder = folders.find((folder) => folder.id === targetFolderId);
  if (!targetFolder?.dir || !(await isExistingDirectory(targetFolder.dir))) {
    return { plans: [] };
  }

  const plans: MigrationPlan[] = [];
  const usedSources = new Set<string>();
  const usedTargets = new Set<string>();
  for (const account of accounts) {
    const to = await buildFavoriteFolderPath(targetFolder.dir, account);
    if (!to) continue;

    let from: string | undefined;
    let presetDir: string | undefined;
    if (account.presetDir && (await isExistingDirectory(account.presetDir))) {
      // 预设目录优先级最高，迁移时直接以它为源，成功后改写预设指向新目录
      from = account.presetDir;
      presetDir = account.presetDir;
    } else {
      const oldFolder = folders.find(
        (folder) => folder.id === normalizeFolderId(account.folderId),
      );
      if (!oldFolder?.dir || !(await isExistingDirectory(oldFolder.dir)))
        continue;
      from = await findAccountDirUnder(oldFolder.dir, account);
    }

    if (!from || from.toLowerCase() === to.toLowerCase()) continue;
    // 同一目录被多个账号复用时只迁一次，否则后一个计划必然失败并触发回滚
    const fromKey = from.toLowerCase();
    const toKey = to.toLowerCase();
    if (usedSources.has(fromKey) || usedTargets.has(toKey)) continue;
    usedSources.add(fromKey);
    usedTargets.add(toKey);
    plans.push({
      accountId: account.id,
      screenName: account.screenName,
      from,
      to,
      presetDir,
    });
  }

  return { plans };
}

export function planDirectoryMigration(
  from: string,
  to: string,
): Promise<DirectoryPlanInfo> {
  return invoke<DirectoryPlanInfo>('plan_directory_migration', { from, to });
}

export async function executeDirectoryMigration(
  from: string,
  to: string,
  onProgress?: (info: MigrationProgressInfo) => void,
): Promise<MigrationResultInfo> {
  const unlisten = onProgress
    ? await listen<MigrationProgressInfo>('migration://progress', (event) =>
        onProgress(event.payload),
      )
    : undefined;
  try {
    return await invoke<MigrationResultInfo>('execute_directory_migration', {
      from,
      to,
    });
  } finally {
    unlisten?.();
  }
}

export function cancelDirectoryMigration(): Promise<void> {
  return invoke<void>('cancel_directory_migration');
}
