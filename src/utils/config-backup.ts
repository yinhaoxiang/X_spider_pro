import { dialog, fs, path } from '@tauri-apps/api';
import dayjs from 'dayjs';
import { useAppStateStore } from '../stores/app-state';
import { useFavoritesStore } from '../stores/favorites';
import { useFollowingStore } from '../stores/following';
import { enqueueStorageTask } from '../stores/persist/tauri-file-storage';
import { useSettingsStore } from '../stores/settings';

const BACKUP_FORMAT = 'x-spider-config-backup';
const BACKUP_VERSION = 1;
const CONFIG_FILES = [
  'settings',
  'favorites',
  'following',
  'app-state',
] as const;

type ConfigFileName = (typeof CONFIG_FILES)[number];

interface PersistedStoreLike {
  getState: () => any;
  persist: { getOptions: () => { version?: number } };
}

const STORE_SOURCES: Record<ConfigFileName, PersistedStoreLike> = {
  settings: useSettingsStore as unknown as PersistedStoreLike,
  favorites: useFavoritesStore as unknown as PersistedStoreLike,
  following: useFollowingStore as unknown as PersistedStoreLike,
  'app-state': useAppStateStore as unknown as PersistedStoreLike,
};

export interface ConfigBackup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  includeCookie: boolean;
  files: Partial<Record<ConfigFileName, any>>;
}

export interface RestoreResult {
  restored: string[];
  missingDirs: string[];
}

async function resolveConfigPath(name: string): Promise<string> {
  return path.join(await path.appDataDir(), `${name}.json`);
}

async function readConfigFile(name: string): Promise<any | null> {
  const filePath = await resolveConfigPath(name);
  if (!(await fs.exists(filePath))) return null;
  try {
    return JSON.parse(await fs.readTextFile(filePath));
  } catch {
    return null;
  }
}

function makePersistedContent(
  name: ConfigFileName,
  includeCookie: boolean,
): any {
  const store = STORE_SOURCES[name];
  const state = store.getState();
  return {
    state:
      name === 'app-state' && !includeCookie
        ? { ...state, cookieString: '' }
        : { ...state },
    version: store.persist.getOptions().version ?? 1,
  };
}

export async function exportConfigBackup(options: {
  includeCookie: boolean;
}): Promise<{ path: string; count: number } | null> {
  const savePath = await dialog.save({
    title: '备份配置',
    defaultPath: `X-Spider-Y-配置备份-${dayjs().format('YYYYMMDD-HHmm')}.json`,
    filters: [{ name: 'JSON 文件', extensions: ['json'] }],
  });
  if (!savePath) return null;

  return enqueueStorageTask(async () => {
    // 从内存 store 直接快照，避免读到尚未落盘的旧配置文件
    const files: Partial<Record<ConfigFileName, any>> = {};
    for (const name of CONFIG_FILES) {
      files[name] = makePersistedContent(name, options.includeCookie);
    }

    const backup: ConfigBackup = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      includeCookie: options.includeCookie,
      files,
    };
    await fs.writeTextFile(savePath, JSON.stringify(backup, null, 2));
    return { path: savePath, count: Object.keys(files).length };
  });
}

function validateBackup(parsed: any): {
  files: Record<string, any>;
  includeCookie: boolean;
} {
  if (
    !parsed ||
    parsed.format !== BACKUP_FORMAT ||
    typeof parsed.version !== 'number' ||
    !parsed.files ||
    typeof parsed.files !== 'object' ||
    Array.isArray(parsed.files)
  ) {
    throw new Error('不是有效的 X-Spider-Y 配置备份文件');
  }
  return {
    files: parsed.files as Record<string, any>,
    includeCookie: parsed.includeCookie === true,
  };
}

export async function importConfigBackup(): Promise<RestoreResult | null> {
  const selected = await dialog.open({
    title: '选择配置备份文件',
    multiple: false,
    filters: [{ name: 'JSON 文件', extensions: ['json'] }],
  });
  if (typeof selected !== 'string') return null;

  return enqueueStorageTask(async () => {
    const { files, includeCookie } = validateBackup(
      JSON.parse(await fs.readTextFile(selected)),
    );

    // 先完整预校验所有待写入内容，再动本机文件
    const contents: { name: ConfigFileName; content: any }[] = [];
    for (const name of CONFIG_FILES) {
      const content = files[name];
      if (content === undefined) continue;
      if (
        !content ||
        typeof content !== 'object' ||
        Array.isArray(content) ||
        !content.state ||
        typeof content.state !== 'object' ||
        Array.isArray(content.state) ||
        typeof content.version !== 'number'
      ) {
        throw new Error(`备份中「${name}」的数据格式无效`);
      }

      let finalContent = content;
      if (name === 'app-state' && !includeCookie) {
        // 不含 Cookie 的备份不覆盖当前登录态
        const current = await readConfigFile('app-state');
        finalContent = {
          ...content,
          state: {
            ...content.state,
            cookieString: current?.state?.cookieString ?? '',
          },
        };
      }
      contents.push({ name, content: finalContent });
    }
    if (contents.length === 0) {
      throw new Error('备份文件中没有可恢复的配置');
    }

    for (const { name, content } of contents) {
      await fs.writeTextFile(
        await resolveConfigPath(name),
        JSON.stringify(content, null, 2),
      );
    }

    // 在写队列内完成 rehydrate，避免恢复结果与并发写入交错
    await Promise.all([
      useSettingsStore.persist.rehydrate(),
      useFavoritesStore.persist.rehydrate(),
      useFollowingStore.persist.rehydrate(),
      useAppStateStore.persist.rehydrate(),
    ]);

    // 校验备份中引用的本机目录是否存在
    const missingDirs: string[] = [];
    const saveDirBase = files['settings']?.state?.download?.saveDirBase;
    if (
      typeof saveDirBase === 'string' &&
      saveDirBase &&
      !(await fs.exists(saveDirBase))
    ) {
      missingDirs.push(saveDirBase);
    }
    const favorites = files['favorites']?.state;
    if (Array.isArray(favorites?.folders)) {
      for (const folder of favorites.folders) {
        if (
          typeof folder?.dir === 'string' &&
          folder.dir &&
          !(await fs.exists(folder.dir))
        ) {
          missingDirs.push(folder.dir);
        }
      }
    }
    if (Array.isArray(favorites?.favorites)) {
      for (const favorite of favorites.favorites) {
        if (
          typeof favorite?.presetDir === 'string' &&
          favorite.presetDir &&
          !(await fs.exists(favorite.presetDir))
        ) {
          missingDirs.push(favorite.presetDir);
        }
      }
    }

    return {
      restored: contents.map((item) => item.name),
      missingDirs: Array.from(new Set(missingDirs)),
    };
  });
}
