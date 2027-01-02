import { clearPageMemory } from '../hooks/usePageMemory';
import { XAccount } from '../interfaces/Account';
import {
  DEFAULT_FOLDER_ID,
  DEFAULT_FOLDER_NAME,
} from '../interfaces/FavoriteFolder';
import {
  ACCOUNTS_STORE_VERSION,
  getActiveAccount,
  useAccountsStore,
} from '../stores/accounts';
import { useAppStateStore } from '../stores/app-state';
import {
  DEFAULT_BATCH_INTERVAL_SEC,
  useFavoritesStore,
} from '../stores/favorites';
import { useFollowingStore } from '../stores/following';
import {
  accountScope,
  moveConfigFile,
  readConfigJson,
  removeConfigDir,
  waitForStorageQueue,
  writeConfigJson,
} from '../stores/persist/tauri-file-storage';
import { getAccountInfo } from '../twitter/api';
import { hasAccountBoundOperation } from './account-guard';
import { deriveLocalAccountId } from './cookie';

const FAVORITES_DEFAULTS = {
  folders: [{ id: DEFAULT_FOLDER_ID, name: DEFAULT_FOLDER_NAME, createdAt: 0 }],
  favorites: [],
  batchFilter: undefined,
  batchIntervalSec: DEFAULT_BATCH_INTERVAL_SEC,
};

const FOLLOWING_DEFAULTS = {
  users: [],
  history: [],
  ownerId: undefined,
  queryId: undefined,
  resumeCursor: undefined,
  fetchedAt: undefined,
  lastCheckAt: undefined,
};

/** 根据 Cookie 校验登录态并解析出稳定的账号身份与展示信息 */
export async function resolveAccountFromCookie(
  cookieString: string,
): Promise<XAccount> {
  const info = await getAccountInfo(cookieString);
  return {
    id: deriveLocalAccountId(cookieString),
    screenName: info.screenName,
    avatar: info.avatar,
    cookieString,
    addedAt: Date.now(),
  };
}

/** 把根目录的单账号收藏/关注数据移入指定账号目录 */
async function moveLegacyDataToAccount(ownerId: string): Promise<void> {
  const scope = accountScope(ownerId);
  await Promise.all([
    moveConfigFile('favorites', null, scope),
    moveConfigFile('following', null, scope),
  ]);
}

/** 加载指定账号的收藏与关注状态；文件不存在时重置为初始值 */
async function loadAccountStores(ownerId: string | null): Promise<void> {
  const scope = ownerId ? accountScope(ownerId) : null;
  const [favoritesRaw, followingRaw] = await Promise.all([
    readConfigJson('favorites', scope),
    readConfigJson('following', scope),
  ]);

  if (favoritesRaw) {
    await useFavoritesStore.persist.rehydrate();
  } else {
    useFavoritesStore.setState(FAVORITES_DEFAULTS);
  }

  if (followingRaw) {
    await useFollowingStore.persist.rehydrate();
  } else {
    useFollowingStore.setState(FOLLOWING_DEFAULTS);
  }

  await waitForStorageQueue();
}

/** 首次启动时把 v3.1.3 单账号配置迁移为账号注册表 + 分账号目录 */
export async function migrateLegacySingleAccountIfNeeded(): Promise<void> {
  await useAppStateStore.persist.rehydrate();
  const existing = await readConfigJson('accounts');
  if (existing) return;

  const cookieString = useAppStateStore.getState().cookieString;
  if (!cookieString) {
    await writeConfigJson('accounts', {
      state: { accounts: [], activeId: null },
      version: ACCOUNTS_STORE_VERSION,
    });
    return;
  }

  // 迁移完全离线完成：不请求 X，避免启动被网络重试阻塞
  const account: XAccount = {
    id: deriveLocalAccountId(cookieString),
    screenName: '',
    avatar: undefined,
    cookieString,
    addedAt: Date.now(),
  };
  await moveLegacyDataToAccount(account.id);
  await writeConfigJson('accounts', {
    state: { accounts: [account], activeId: account.id },
    version: ACCOUNTS_STORE_VERSION,
  });
}

/** 启动阶段：加载账号注册表并同步当前账号 Cookie */
export async function bootstrapAccounts(): Promise<void> {
  await migrateLegacySingleAccountIfNeeded();
  await useAccountsStore.persist.rehydrate();
  const active = getActiveAccount();
  useAppStateStore.getState().setCookieString(active?.cookieString ?? '');
  await waitForStorageQueue();
}

/** 切换过场可展示的阶段，由 switchAccount 按真实进度回调 */
export type SwitchStage = 'drain' | 'credential' | 'mount' | 'ready';

export function accountLabel(account: XAccount): string {
  if (account.screenName) return `@${account.screenName}`;
  return account.id.startsWith('local-') ? '本地账号' : `@${account.id}`;
}

let switching = false;

/** 切换账号：排空写入、切换 Cookie、重载该账号收藏与关注 */
export async function switchAccount(
  id: string,
  onStage?: (stage: SwitchStage) => void,
): Promise<void> {
  if (switching) throw new Error('账号切换正在进行中');
  if (hasAccountBoundOperation()) {
    throw new Error('请先停止正在进行的关注同步或批量下载，再切换账号');
  }
  const target = useAccountsStore.getState().accounts.find((a) => a.id === id);
  if (!target) throw new Error('账号不存在');
  if (useAccountsStore.getState().activeId === id) return;

  const previousId = useAccountsStore.getState().activeId;
  const previousCookie = useAppStateStore.getState().cookieString;
  switching = true;
  try {
    onStage?.('drain');
    await waitForStorageQueue();
    onStage?.('credential');
    useAccountsStore.getState().setActiveId(id);
    useAppStateStore.getState().setCookieString(target.cookieString);
    onStage?.('mount');
    await loadAccountStores(id);
    clearPageMemory();
    onStage?.('ready');
  } catch (err) {
    // 数据加载失败时回滚身份，否则旧账号的内存数据会被写进新账号目录
    useAccountsStore.getState().setActiveId(previousId);
    useAppStateStore.getState().setCookieString(previousCookie);
    await waitForStorageQueue();
    throw err;
  } finally {
    switching = false;
  }
}

/** 添加新账号（或更新已有账号 Cookie）并切换过去 */
export async function addAccountWithCookie(
  cookieString: string,
): Promise<XAccount> {
  const account = await resolveAccountFromCookie(cookieString);
  const { accounts, activeId } = useAccountsStore.getState();
  const existing = accounts.find((a) => a.id === account.id);

  if (existing) {
    useAccountsStore.getState().upsertAccount({
      ...existing,
      ...account,
      addedAt: existing.addedAt,
    });
    await waitForStorageQueue();
    if (activeId !== account.id) await switchAccount(account.id);
    return account;
  }

  const firstAccount = accounts.length === 0;
  const previousCookie = useAppStateStore.getState().cookieString;
  if (firstAccount) {
    await moveLegacyDataToAccount(account.id);
  }
  useAccountsStore.getState().upsertAccount(account);
  useAccountsStore.getState().setActiveId(account.id);
  useAppStateStore.getState().setCookieString(account.cookieString);
  try {
    await waitForStorageQueue();
    await loadAccountStores(account.id);
  } catch (err) {
    // 回滚到「无账号」状态：把移走的旧数据移回根目录，避免旧内存数据被写进新账号目录
    try {
      const scope = accountScope(account.id);
      await Promise.all([
        moveConfigFile('favorites', scope, null),
        moveConfigFile('following', scope, null),
      ]);
      useAccountsStore.getState().setAccounts([], null);
      useAppStateStore.getState().setCookieString(previousCookie);
      await waitForStorageQueue();
      await loadAccountStores(null);
    } catch (rollbackErr) {
      log.error('首个账号添加失败后的回滚未完成', rollbackErr);
    }
    throw err;
  }
  clearPageMemory();
  return account;
}

/** 删除账号及其本地收藏/关注数据 */
export async function removeAccountById(id: string): Promise<void> {
  const wasActive = useAccountsStore.getState().activeId === id;
  if (wasActive && hasAccountBoundOperation()) {
    throw new Error('请先停止正在进行的关注同步或批量下载，再删除当前账号');
  }

  const removed = useAccountsStore.getState().accounts.find((a) => a.id === id);
  useAccountsStore.getState().removeAccountFromList(id);
  try {
    await waitForStorageQueue();
    await removeConfigDir(accountScope(id));

    if (wasActive) {
      const next = getActiveAccount();
      useAppStateStore.getState().setCookieString(next?.cookieString ?? '');
      await loadAccountStores(next?.id ?? null);
      await waitForStorageQueue();
      clearPageMemory();
    }
  } catch (err) {
    // 失败时把账号放回注册表并恢复身份，避免界面残留旧账号数据却写入下一个账号目录
    try {
      if (removed) {
        useAccountsStore.getState().upsertAccount(removed);
        if (wasActive) {
          useAccountsStore.getState().setActiveId(id);
          useAppStateStore.getState().setCookieString(removed.cookieString);
        }
        await waitForStorageQueue();
        if (wasActive) await loadAccountStores(id);
      }
    } catch (rollbackErr) {
      log.error('删除账号失败后的回滚未完成', rollbackErr);
    }
    throw err;
  }
}
