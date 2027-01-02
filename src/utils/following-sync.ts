import {
  beginAccountBoundOperation,
  endAccountBoundOperation,
} from './account-guard';
import { FollowingUser } from '../interfaces/FollowingUser';
import { useFollowingStore } from '../stores/following';
import { computeFollowingChanges } from './following-history';
import {
  FollowingApiError,
  getFollowing,
  getFollowingOwnerId,
  resetFollowingQueryIdState,
} from '../twitter/following';

export type FollowingSyncMode = 'update' | 'full';

export interface FollowingSyncProgress {
  pages: number;
  added: number;
  total: number;
  done: boolean;
  message?: string;
}

export interface FollowingSyncResult {
  added: number;
  pages: number;
  done: boolean;
  message?: string;
}

const PAGE_SIZE = 50;
const MIN_PAGE_INTERVAL_MS = 2500;
const MAX_PAGES_PER_SESSION = 100; // 约 5000 人，足够覆盖完整关注列表，仍可通过「停止」随时中断

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function formatRateLimitMessage(reset?: number): string {
  if (!reset) return '触发 X 阅读限流，请稍后再试';
  const minutes = Math.max(1, Math.ceil((reset * 1000 - Date.now()) / 60000));
  return `触发 X 阅读限流，约 ${minutes} 分钟后恢复`;
}

export async function syncFollowing(params: {
  mode: FollowingSyncMode;
  signal?: AbortSignal;
  onProgress?: (progress: FollowingSyncProgress) => void;
}): Promise<FollowingSyncResult> {
  beginAccountBoundOperation();
  try {
    return await syncFollowingInternal(params);
  } finally {
    endAccountBoundOperation();
  }
}

async function syncFollowingInternal(params: {
  mode: FollowingSyncMode;
  signal?: AbortSignal;
  onProgress?: (progress: FollowingSyncProgress) => void;
}): Promise<FollowingSyncResult> {
  const { mode, signal, onProgress } = params;
  resetFollowingQueryIdState();
  const ownerId = await getFollowingOwnerId();
  const store = useFollowingStore.getState();
  store.setOwner(ownerId);

  const current = useFollowingStore.getState();
  const cachedUsers = current.users;
  const isFirstLoad = cachedUsers.length === 0;
  const isFreshStart = mode === 'full' && !current.resumeCursor;
  // 已有缓存的「检查更新」采用原子提交：中途失败/停止不改动缓存，
  // 避免半截新增让下次检查误判「无变化」而永久漏掉剩余新增
  const atomicUpdate = mode === 'update' && !isFirstLoad;

  let merged: FollowingUser[] = isFreshStart ? [] : [...cachedUsers];
  const knownIds = new Set(merged.map((user) => user.id));
  const pendingNewUsers: FollowingUser[] = [];
  let cursor: string | undefined =
    mode === 'full' ? current.resumeCursor ?? undefined : undefined;
  let queryId = current.queryId;
  let added = 0;
  let pages = 0;
  let done = false;
  let failed = false;
  let message: string | undefined;

  while (pages < MAX_PAGES_PER_SESSION) {
    if (signal?.aborted) break;
    if (pages > 0) await sleepWithAbort(MIN_PAGE_INTERVAL_MS, signal);
    if (signal?.aborted) break;

    let page;
    try {
      page = await getFollowing({
        ownerId,
        queryId,
        cursor,
        count: PAGE_SIZE,
      });
    } catch (err: any) {
      failed = true;
      if (err instanceof FollowingApiError) {
        message =
          err.kind === 'rate-limit'
            ? formatRateLimitMessage(err.rateLimitReset)
            : err.message;
      } else {
        message = `读取关注列表失败：${err?.message ?? String(err)}`;
      }
      log.error('Sync following failed', err);
      break;
    }

    pages += 1;
    queryId = page.queryId;
    useFollowingStore.getState().setQueryId(queryId);

    const knownBeforePage = new Set(knownIds);
    const newInPage: FollowingUser[] = [];
    for (const user of page.users) {
      if (knownIds.has(user.id)) continue;
      knownIds.add(user.id);
      newInPage.push(user);
    }
    added += newInPage.length;

    if (atomicUpdate) {
      pendingNewUsers.push(...newInPage);
      merged = [...pendingNewUsers, ...cachedUsers];
    } else if (mode === 'full') {
      merged = [...merged, ...newInPage];
    } else {
      merged = [...newInPage, ...merged];
    }

    onProgress?.({ pages, added, total: merged.length, done: false });

    cursor = page.cursor ?? undefined;
    if (!cursor) {
      done = true;
      break;
    }

    if (mode === 'update') {
      // 首条未变说明没有新增关注；遇到本地已缓存用户说明已追上上次位置
      if (
        pages === 1 &&
        cachedUsers.length > 0 &&
        page.users[0]?.id === cachedUsers[0].id
      ) {
        done = true;
        break;
      }
      if (page.users.some((user) => knownBeforePage.has(user.id))) {
        done = true;
        break;
      }
    }

    if (merged.length >= MAX_PAGES_PER_SESSION * PAGE_SIZE) {
      done = false;
      break;
    }
  }

  const aborted = !!signal?.aborted;
  const completed = done && !failed && !aborted;

  if (atomicUpdate) {
    if (completed) {
      useFollowingStore.getState().saveUsers(merged);
    } else if (!message) {
      message = '本次检查更新未完成，已保留原缓存，请重新检查或执行完整校验';
    }
  } else if (pages > 0) {
    // 全量校验/首次加载：保留已成功拉取的页与断点，但仅在完整完成时刷新缓存时间
    useFollowingStore.getState().saveUsers(merged, {
      markFetched: completed,
    });
    if (!completed && cursor) {
      useFollowingStore.getState().setResumeCursor(cursor);
    }
  }

  onProgress?.({
    pages,
    added,
    total: merged.length,
    done: completed,
    message,
  });
  if (completed && cachedUsers.length > 0) {
    // 仅在已有旧快照且完整成功提交后比对，避免首次加载把存量关注全记成「新增关注」
    const changes = computeFollowingChanges(
      cachedUsers,
      useFollowingStore.getState().users,
    );
    useFollowingStore.getState().recordChanges(changes);
  }
  return { added, pages, done: completed, message };
}
