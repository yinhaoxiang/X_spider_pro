import { dialog, fs, path } from '@tauri-apps/api';
import dayjs from 'dayjs';
import { useAccountsStore } from '../stores/accounts';
import { useAppStateStore } from '../stores/app-state';
import { useFavoritesStore } from '../stores/favorites';
import { useFollowingStore } from '../stores/following';
import {
  StorageScope,
  accountScope,
  enqueueStorageTask,
  resolveConfigPath,
  waitForStorageQueue,
} from '../stores/persist/tauri-file-storage';
import { useSettingsStore } from '../stores/settings';
import { clearPageMemory } from '../hooks/usePageMemory';
import { XAccount } from '../interfaces/Account';
import { bootstrapAccounts } from './account-switch';

const BACKUP_FORMAT = 'x-spider-config-backup';
const BACKUP_VERSION = 2;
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
  accounts?: any;
  accountData?: Record<string, { favorites?: any; following?: any }>;
}

export interface RestoreResult {
  restored: string[];
  missingDirs: string[];
}

async function resolveConfigPathOf(
  name: string,
  scope?: StorageScope,
): Promise<string> {
  return resolveConfigPath(name, scope ?? null);
}

async function readRawConfig(
  name: string,
  scope?: StorageScope,
): Promise<any | null> {
  const filePath = await resolveConfigPathOf(name, scope);
  if (!(await fs.exists(filePath))) return null;
  try {
    return JSON.parse(await fs.readTextFile(filePath));
  } catch {
    return null;
  }
}

async function writeRawConfig(
  name: string,
  content: any,
  scope?: StorageScope,
): Promise<void> {
  const filePath = await resolveConfigPathOf(name, scope);
  const dir = await path.dirname(filePath);
  if (!(await fs.exists(dir))) {
    await fs.createDir(dir, { recursive: true });
  }
  await fs.writeTextFile(filePath, JSON.stringify(content, null, 2));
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

    const { accounts, activeId } = useAccountsStore.getState();
    const accountData: Record<string, { favorites?: any; following?: any }> =
      {};
    for (const account of accounts) {
      const scope = accountScope(account.id);
      accountData[account.id] = {
        favorites: await readRawConfig('favorites', scope),
        following: await readRawConfig('following', scope),
      };
    }

    const backup: ConfigBackup = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      includeCookie: options.includeCookie,
      files,
      accounts: {
        state: {
          accounts: options.includeCookie
            ? accounts
            : accounts.map((a) => ({ ...a, cookieString: '' })),
          activeId,
        },
        version: 1,
      },
      accountData,
    };
    await fs.writeTextFile(savePath, JSON.stringify(backup, null, 2));
    return {
      path: savePath,
      count: CONFIG_FILES.length + Object.keys(accountData).length,
    };
  });
}

function validateBackup(parsed: any): {
  files: Record<string, any>;
  includeCookie: boolean;
  isMultiAccount: boolean;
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
    isMultiAccount: parsed.version >= 2 && !!parsed.accounts,
  };
}

export async function importConfigBackup(): Promise<RestoreResult | null> {
  const selected = await dialog.open({
    title: '选择配置备份文件',
    multiple: false,
    filters: [{ name: 'JSON 文件', extensions: ['json'] }],
  });
  if (typeof selected !== 'string') return null;

  const resultPromise = enqueueStorageTask(async () => {
    const parsed = JSON.parse(await fs.readTextFile(selected));
    const validated = validateBackup(parsed);
    const { files, includeCookie, isMultiAccount } = validated;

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
        const current = await readRawConfig('app-state');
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
    if (contents.length === 0 && !isMultiAccount) {
      throw new Error('备份文件中没有可恢复的配置');
    }

    let currentAccounts: XAccount[] = [];
    if (!includeCookie) {
      const currentAccountFile = await readRawConfig('accounts');
      if (Array.isArray(currentAccountFile?.state?.accounts)) {
        currentAccounts = currentAccountFile.state.accounts;
      }
    }

    for (const { name, content } of contents) {
      await writeRawConfig(name, content);
    }

    let restored: string[] = contents.map((item) => item.name);
    if (isMultiAccount) {
      const accountsContent = parsed.accounts;
      if (
        !accountsContent ||
        !accountsContent.state ||
        !Array.isArray(accountsContent.state.accounts)
      ) {
        throw new Error('备份中「accounts」的数据格式无效');
      }
      const importedAccounts: XAccount[] = accountsContent.state.accounts.map(
        (account: XAccount) =>
          !includeCookie
            ? {
                ...account,
                cookieString:
                  currentAccounts.find((a) => a.id === account.id)
                    ?.cookieString ?? '',
              }
            : account,
      );
      await writeRawConfig('accounts', {
        state: {
          accounts: importedAccounts,
          activeId: accountsContent.state.activeId ?? null,
        },
        version: accountsContent.version ?? 1,
      });

      const accountData = parsed.accountData ?? {};
      for (const account of importedAccounts) {
        const entry = accountData[account.id];
        if (!entry) continue;
        const scope = accountScope(account.id);
        if (entry.favorites)
          await writeRawConfig('favorites', entry.favorites, scope);
        if (entry.following)
          await writeRawConfig('following', entry.following, scope);
      }
      restored = [...restored, 'accounts'];
    } else {
      // v1 单账号备份：清掉账号注册表后走常规迁移，生成默认账号
      const accountsPath = await resolveConfigPathOf('accounts');
      if (await fs.exists(accountsPath)) {
        await fs.removeFile(accountsPath);
      }
      restored = [...restored, 'accounts'];
    }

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
      restored: Array.from(new Set(restored)),
      missingDirs: Array.from(new Set(missingDirs)),
      isMultiAccount,
    };
  });

  return resultPromise.then(
    async ({ restored, missingDirs, isMultiAccount }) => {
      // 重载内存状态必须在写队列外：rehydrate / setItem 都会再次排队，队列内调用会死锁
      await waitForStorageQueue();
      if (!isMultiAccount) {
        // v1 单账号备份：清掉注册表后走常规迁移，生成默认账号
        await bootstrapAccounts();
      }
      await Promise.all([
        useSettingsStore.persist.rehydrate(),
        useAppStateStore.persist.rehydrate(),
        ...(isMultiAccount ? [useAccountsStore.persist.rehydrate()] : []),
      ]);
      if (isMultiAccount) {
        const { accounts, activeId } = useAccountsStore.getState();
        const active = accounts.find((a) => a.id === activeId);
        useAppStateStore.getState().setCookieString(active?.cookieString ?? '');
      }
      await Promise.all([
        useFavoritesStore.persist.rehydrate(),
        useFollowingStore.persist.rehydrate(),
      ]);
      await waitForStorageQueue();
      clearPageMemory();
      return { restored, missingDirs };
    },
  );
}
