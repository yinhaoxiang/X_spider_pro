/* eslint-disable react/prop-types */
import {
  DeleteOutlined,
  DownOutlined,
  PlusOutlined,
  UpOutlined,
} from '@ant-design/icons';
import { App, Avatar, Button, Checkbox, Input, Modal, Space } from 'antd';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import {
  beginAccountBoundOperation,
  endAccountBoundOperation,
} from '../utils/account-guard';
import {
  FavoriteBatchBar,
  BatchProgress,
} from '../components/favorites/FavoriteBatchBar';
import { FavoriteAddModal } from '../components/favorites/FavoriteAddModal';
import { FavoriteDownloadSettings } from '../components/favorites/FavoriteDownloadSettings';
import {
  FavoriteFolderCard,
  FolderSelectionState,
} from '../components/favorites/FavoriteFolderCard';
import {
  confirmDeleteFolder,
  FolderEditModal,
} from '../components/favorites/FavoriteFolderModal';
import { FavoriteFolderDirModal } from '../components/favorites/FavoriteFolderDirModal';
import { FavoritePresetModal } from '../components/favorites/FavoritePresetModal';
import {
  formatBytes,
  MigrationProgressModal,
  MigrationProgressState,
} from '../components/favorites/MigrationProgressModal';
import { ROUTES } from '../constants/routes';
import {
  useRememberedState,
  useScrollRestoration,
} from '../hooks/usePageMemory';
import { DownloadFilter } from '../interfaces/DownloadFilter';
import { FavoriteAccount } from '../interfaces/FavoriteAccount';
import {
  DEFAULT_FOLDER_ID,
  FavoriteFolder,
} from '../interfaces/FavoriteFolder';
import { TwitterUser } from '../interfaces/TwitterUser';
import { useDownloadStore } from '../stores/download';
import {
  DEFAULT_BATCH_INTERVAL_SEC,
  matchFavorite,
  normalizeFolderId,
  useFavoritesStore,
} from '../stores/favorites';
import { useHomepageStore } from '../stores/homepage';
import { useFollowingStore } from '../stores/following';
import { useRouteStore } from '../stores/route';
import { useSettingsStore } from '../stores/settings';
import { getUser } from '../twitter/api';
import {
  describeDownloadFilter,
  resolveDownloadFilter,
} from '../utils/download-filter';
import { matchesKeyword, normalizeKeyword } from '../utils/keyword-search';
import { EffectiveDirInfo, resolveEffectiveDir } from '../utils/preset-dir';
import {
  cancelDirectoryMigration,
  checkFolderMigration,
  DirectoryPlanInfo,
  executeDirectoryMigration,
  hasActiveDownloads,
  MigrationPlan,
  planDirectoryMigration,
} from '../utils/folder-migration';
import { showInFolder } from '../utils/shell';

type FolderModalState =
  | { mode: 'create' }
  | { mode: 'rename'; folder: FavoriteFolder }
  | null;

function normalizeScreenName(screenName?: string): string {
  return (screenName || '').trim().replace(/^@/, '').toLowerCase();
}

function resolveFavoriteDescription(
  favorite: FavoriteAccount,
  descriptionByUser: Map<string, string>,
): string | undefined {
  return (
    favorite.description ??
    descriptionByUser.get(favorite.id) ??
    descriptionByUser.get(`@${normalizeScreenName(favorite.screenName)}`)
  );
}

export const Favorites: React.FC = () => {
  const { message } = App.useApp();
  const {
    folders,
    favorites,
    batchFilter: batchFilterSerialized,
    batchIntervalSec,
    addFolder,
    renameFolder,
    deleteFolder,
    moveAccountsToFolder,
    addFavorite,
    removeFavorite,
    removeFavorites,
    setBatchFilter,
    setBatchIntervalSec,
  } = useFavoritesStore();
  const saveDirBase = useSettingsStore((state) => state.download.saveDirBase);
  const followingUsers = useFollowingStore((state) => state.users);
  const defaultFilter = useHomepageStore((state) => state.filter);
  const { createCreationTask, waitCreationTask } = useDownloadStore((s) => ({
    createCreationTask: s.createCreationTask,
    waitCreationTask: s.waitCreationTask,
  }));

  const [newAccount, setNewAccount] = useState('');
  const [searchKeyword, setSearchKeyword] = useRememberedState(
    'favorites.searchKeyword',
    '',
  );
  const [adding, setAdding] = useState(false);
  const [pendingUser, setPendingUser] = useState<TwitterUser | null>(null);
  const [folderModal, setFolderModal] = useState<FolderModalState>(null);
  const [folderDirModal, setFolderDirModal] = useState<FavoriteFolder | null>(
    null,
  );
  const [modalFavorite, setModalFavorite] = useState<FavoriteAccount | null>(
    null,
  );
  const [expandedId, setExpandedId] = useRememberedState<string | null>(
    'favorites.expandedId',
    null,
  );
  // 只记住被折叠的收藏夹，新建的收藏夹默认展开
  const [collapsedFolderIds, setCollapsedFolderIds] = useRememberedState<
    Set<string>
  >('favorites.collapsedFolderIds', () => new Set<string>());
  const expandedFolderIds = useMemo(
    () =>
      new Set(
        folders
          .filter((folder) => !collapsedFolderIds.has(folder.id))
          .map((folder) => folder.id),
      ),
    [folders, collapsedFolderIds],
  );
  const setExpandedFolderIds = (
    updater: (prev: Set<string>) => Set<string>,
  ) => {
    // 从最新的 state 与收藏夹列表派生，避免异步流程或批量更新时用到过期值
    const currentFolders = useFavoritesStore.getState().folders;
    setCollapsedFolderIds((prevCollapsed) => {
      const expanded = new Set(
        currentFolders
          .filter((folder) => !prevCollapsed.has(folder.id))
          .map((folder) => folder.id),
      );
      const next = updater(expanded);
      return new Set(
        currentFolders
          .filter((folder) => !next.has(folder.id))
          .map((folder) => folder.id),
      );
    });
  };
  const { ref: listRef, onScroll: onListScroll } =
    useScrollRestoration<HTMLElement>('favorites-list');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [effectiveDirs, setEffectiveDirs] = useState<
    Record<string, EffectiveDirInfo>
  >({});
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState<BatchProgress>();
  const [migrationOpen, setMigrationOpen] = useState(false);
  const [migrationProgress, setMigrationProgress] =
    useState<MigrationProgressState>();
  const [migrationCancelling, setMigrationCancelling] = useState(false);

  const batchStopRef = useRef(false);
  const batchTimerRef = useRef<number | null>(null);
  const migrationRunningRef = useRef(false);
  const migrationCancelRef = useRef(false);

  const batchFilter = useMemo(
    () => resolveDownloadFilter(batchFilterSerialized, defaultFilter),
    [batchFilterSerialized, defaultFilter],
  );

  const normalizedKeyword = normalizeKeyword(searchKeyword);
  const searching = normalizedKeyword.length > 0;

  // 简介优先取收藏时落库的值，旧收藏可用本地关注缓存补全
  const descriptionByUser = useMemo(() => {
    const map = new Map<string, string>();
    for (const user of followingUsers) {
      if (!user.description) continue;
      if (user.id) map.set(user.id, user.description);
      const screenName = normalizeScreenName(user.screenName);
      if (screenName) map.set(`@${screenName}`, user.description);
    }
    return map;
  }, [followingUsers]);

  const filteredFavorites = useMemo(() => {
    if (!normalizedKeyword) return favorites;
    return favorites.filter((favorite) =>
      matchesKeyword(
        [
          favorite.name,
          favorite.screenName,
          resolveFavoriteDescription(favorite, descriptionByUser),
        ],
        favorite.name,
        normalizedKeyword,
      ),
    );
  }, [favorites, normalizedKeyword, descriptionByUser]);

  const favoritesByFolder = useMemo(() => {
    const map = new Map<string, FavoriteAccount[]>();
    folders.forEach((folder) => map.set(folder.id, []));
    filteredFavorites.forEach((favorite) => {
      const folderId = normalizeFolderId(favorite.folderId);
      const key = map.has(folderId) ? folderId : DEFAULT_FOLDER_ID;
      map.get(key)?.push(favorite);
    });
    return map;
  }, [folders, filteredFavorites]);

  useEffect(() => {
    const allowed = new Set(filteredFavorites.map((favorite) => favorite.id));
    setSelectedIds((prev) => {
      const next = new Set([...prev].filter((id) => allowed.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filteredFavorites]);

  const selectedTargets = filteredFavorites.filter((favorite) =>
    selectedIds.has(favorite.id),
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      favorites.map(
        async (favorite) =>
          [
            favorite.id,
            await resolveEffectiveDir(favorite, folders, saveDirBase),
          ] as const,
      ),
    ).then((entries) => {
      if (!cancelled) setEffectiveDirs(Object.fromEntries(entries));
    });
    return () => {
      cancelled = true;
    };
  }, [favorites, folders, saveDirBase]);

  useEffect(() => {
    return () => {
      batchStopRef.current = true;
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
      }
    };
  }, []);

  const handleAdd = async () => {
    const screenName = newAccount.trim().replace(/^@/, '');
    if (!screenName) return;

    setAdding(true);
    try {
      const user = await getUser(screenName);
      setPendingUser(user);
    } catch (err: any) {
      log.error(err);
      message.error('添加失败，请检查用户 ID 是否正确');
    } finally {
      setAdding(false);
    }
  };

  const handleMigrationCancel = async () => {
    if (migrationCancelling) return;
    migrationCancelRef.current = true;
    setMigrationCancelling(true);
    try {
      await cancelDirectoryMigration();
    } catch (err) {
      log.error(err);
      message.error('取消请求发送失败，请稍候');
      setMigrationCancelling(false);
    }
  };

  const applyFolderChange = async (
    accounts: FavoriteAccount[],
    targetFolderId: string,
    commit: (presetDirs?: Record<string, string>) => void,
    successMessage: string,
  ): Promise<boolean> => {
    if (migrationRunningRef.current) return false;
    migrationRunningRef.current = true;
    try {
      const target = folders.find((folder) => folder.id === targetFolderId);
      const targetName = target?.name || '默认收藏夹';
      const hasActive = hasActiveDownloads();

      const { plans } = await checkFolderMigration(
        accounts,
        folders,
        targetFolderId,
      );

      let planInfos: { plan: MigrationPlan; info: DirectoryPlanInfo }[] = [];
      let planError = '';
      try {
        planInfos = await Promise.all(
          plans.map(async (plan) => ({
            plan,
            info: await planDirectoryMigration(plan.from, plan.to),
          })),
        );
      } catch (err) {
        log.error(err);
        planError = String(err);
      }

      const summary = planInfos.reduce(
        (acc, { info }) => ({
          files: acc.files + Math.max(1, info.file_count),
          bytes: acc.bytes + info.total_bytes,
          conflicts: acc.conflicts + info.conflict_count,
          crossDisk: acc.crossDisk || !info.same_disk,
          insufficient:
            acc.insufficient ||
            (info.free_space !== null && info.free_space < info.total_bytes),
        }),
        {
          files: 0,
          bytes: 0,
          conflicts: 0,
          crossDisk: false,
          insufficient: false,
        },
      );

      const canMigrate = planInfos.length > 0 && !hasActive;
      type FolderChangeChoice = 'migrate' | 'ownership' | 'abort';
      const choice = await new Promise<FolderChangeChoice>((resolve) => {
        const instance = Modal.confirm({
          title: '同步移动本地媒体文件夹？',
          closable: false,
          keyboard: false,
          maskClosable: false,
          content: (
            <div className="space-y-1">
              <p>
                本次将更改 {accounts.length} 个收藏的归属到「{targetName}」， 有{' '}
                {plans.length} 个账号目录可以同步迁移。
              </p>
              {planInfos.length > 0 && (
                <p>
                  共 {summary.files} 个文件（{formatBytes(summary.bytes)}），
                  {summary.crossDisk ? '跨盘复制后删除源目录' : '同盘快速移动'}
                  {summary.conflicts > 0
                    ? `；${summary.conflicts} 个同名文件将保留目标文件、不覆盖`
                    : ''}
                  。
                </p>
              )}
              {plans.length === 0 && (
                <p className="text-ant-color-text-secondary">
                  没有需要迁移的本地目录，选择任一项都只更改收藏夹归属。
                </p>
              )}
              {summary.insufficient && (
                <p className="text-red-400">
                  目标磁盘剩余空间不足，迁移可能失败并自动回滚。
                </p>
              )}
              {planError && (
                <p className="text-red-400">
                  无法读取本地目录信息，暂不可迁移：{planError}
                </p>
              )}
              {hasActive && (
                <p className="text-orange-400">
                  有下载任务进行中，暂不可迁移本地目录。
                </p>
              )}
              <p className="text-ant-color-text-secondary">
                「仅更改归属」保留原目录；「取消」放弃本次操作。
              </p>
            </div>
          ),
          footer: () => (
            <div className="flex justify-end gap-2">
              <Button
                onClick={() => {
                  instance.destroy();
                  resolve('abort');
                }}
              >
                取消
              </Button>
              <Button
                onClick={() => {
                  instance.destroy();
                  resolve('ownership');
                }}
              >
                仅更改归属
              </Button>
              <Button
                type="primary"
                disabled={!canMigrate}
                onClick={() => {
                  // 弹窗停留期间可能新起下载任务，点击时再校验一次
                  if (hasActiveDownloads()) {
                    message.warning('有下载任务进行中，暂不可迁移本地目录');
                    return;
                  }
                  instance.destroy();
                  resolve('migrate');
                }}
              >
                移动并更改归属
              </Button>
            </div>
          ),
        });
      });
      if (choice === 'abort') return false;
      if (choice === 'ownership') {
        commit();
        message.success(successMessage);
        return true;
      }

      migrationCancelRef.current = false;
      setMigrationCancelling(false);
      setMigrationOpen(true);
      setMigrationProgress({
        accountIndex: 1,
        accountTotal: plans.length,
        screenName: plans[0].screenName,
        copied: 0,
        total: summary.files,
        bytes: 0,
        totalBytes: summary.bytes,
        currentFile: '',
      });

      const completed: MigrationPlan[] = [];
      let baseCopied = 0;
      let baseBytes = 0;
      try {
        for (let i = 0; i < planInfos.length; i++) {
          const { plan, info } = planInfos[i];
          const fastMove = info.same_disk && !info.target_exists;
          setMigrationProgress({
            accountIndex: i + 1,
            accountTotal: planInfos.length,
            screenName: plan.screenName,
            copied: baseCopied,
            total: summary.files,
            bytes: baseBytes,
            totalBytes: summary.bytes,
            currentFile: '',
          });
          await executeDirectoryMigration(
            plan.from,
            plan.to,
            fastMove
              ? undefined
              : (evt) =>
                  setMigrationProgress({
                    accountIndex: i + 1,
                    accountTotal: planInfos.length,
                    screenName: plan.screenName,
                    copied:
                      baseCopied +
                      Math.min(evt.copied, Math.max(1, info.file_count)),
                    total: summary.files,
                    bytes: baseBytes + Math.min(evt.bytes, info.total_bytes),
                    totalBytes: summary.bytes,
                    currentFile: evt.current_file,
                  }),
          );
          baseCopied += Math.max(1, info.file_count);
          baseBytes += info.total_bytes;
          completed.push(plan);
        }
      } catch (err) {
        // 回滚前停止接受取消请求，避免中断回滚
        setMigrationCancelling(true);
        // 回滚本次已成功迁移的前序账号目录，保证归属不变时目录也不变
        let rollbackFailed = false;
        for (const done of [...completed].reverse()) {
          try {
            await executeDirectoryMigration(done.to, done.from);
          } catch (rollbackErr) {
            log.error(rollbackErr);
            rollbackFailed = true;
          }
        }
        if (migrationCancelRef.current) {
          message.info(
            rollbackFailed
              ? '已取消迁移，部分目录回滚失败，请手动检查目录'
              : '已取消迁移，原目录保留，收藏夹归属未更改',
          );
        } else {
          message.error(
            `本地目录迁移失败（${String(err)}），已恢复，收藏夹归属未更改`,
          );
        }
        return false;
      } finally {
        setMigrationOpen(false);
        setMigrationCancelling(false);
        migrationCancelRef.current = false;
      }

      // 预设目录与归属在同一次 store 更新中写入，避免异步落盘竞态
      const presetUpdates: Record<string, string> = {};
      completed.forEach((plan) => {
        if (!plan.presetDir) return;
        // 多个账号共用同一预设目录时，源只迁一次，但预设要一起改写
        accounts.forEach((account) => {
          if (
            account.presetDir?.toLowerCase() === plan.presetDir?.toLowerCase()
          ) {
            presetUpdates[account.id] = plan.to;
          }
        });
      });
      commit(presetUpdates);
      message.success(successMessage);
      return true;
    } finally {
      migrationRunningRef.current = false;
    }
  };

  const handleConfirmAdd = async (folderId: string) => {
    if (!pendingUser) return;
    const user = pendingUser;
    const existing = matchFavorite(favorites, user);
    const target = folders.find((folder) => folder.id === folderId);
    setNewAccount('');
    setPendingUser(null);

    const commit = (presetDirs?: Record<string, string>) => {
      addFavorite(
        user,
        folderId,
        existing ? presetDirs?.[existing.id] : undefined,
      );
      setExpandedFolderIds((prev) => new Set(prev).add(folderId));
    };
    const successMessage = existing
      ? `@${user.screenName} 已移至「${target?.name || '默认收藏夹'}」`
      : `已收藏 @${user.screenName}`;

    if (!existing) {
      commit();
      message.success(successMessage);
      return;
    }
    const applied = await applyFolderChange(
      [existing],
      folderId,
      commit,
      successMessage,
    );
    // 取消或迁移失败时把添加收藏弹窗还给用户，避免丢失已解析的账号信息
    if (!applied) setPendingUser(user);
  };

  const handleFolderModalConfirm = (name: string): boolean => {
    if (!folderModal) return false;
    if (folderModal.mode === 'create') {
      const id = addFolder(name);
      if (!id) return false;
      setExpandedFolderIds((prev) => new Set(prev).add(id));
      return true;
    }
    return renameFolder(folderModal.folder.id, name);
  };

  const handleDeleteFolder = (folder: FavoriteFolder) => {
    const count = favorites.filter(
      (favorite) => normalizeFolderId(favorite.folderId) === folder.id,
    ).length;
    confirmDeleteFolder(folder, count, () => {
      deleteFolder(folder.id);
      message.success(
        `已删除收藏夹「${folder.name}」，其下收藏已移入默认收藏夹`,
      );
    });
  };

  const selectionStateOf = (folderId: string): FolderSelectionState => {
    const group = favoritesByFolder.get(folderId) || [];
    const count = group.filter((favorite) =>
      selectedIds.has(favorite.id),
    ).length;
    if (count === 0) return 'none';
    if (count === group.length) return 'all';
    return 'partial';
  };

  const toggleFolderSelectAll = (folderId: string) => {
    const group = favoritesByFolder.get(folderId) || [];
    const allSelected =
      group.length > 0 &&
      group.every((favorite) => selectedIds.has(favorite.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      group.forEach((favorite) => {
        if (allSelected) next.delete(favorite.id);
        else next.add(favorite.id);
      });
      return next;
    });
  };

  const handleLoadHomepage = (screenName: string) => {
    useHomepageStore.getState().setPendingScreenName(screenName);
    useRouteStore.getState().setRoute(ROUTES[0]);
  };

  const handleRemove = (favorite: FavoriteAccount) => {
    Modal.confirm({
      title: '取消收藏',
      content: `确定要取消收藏 @${favorite.screenName} 吗？绑定的预设目录与下载设置也会一并移除。`,
      okText: '取消收藏',
      okButtonProps: { danger: true },
      cancelText: '保留',
      onOk: () => {
        removeFavorite(favorite.id);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(favorite.id);
          return next;
        });
        if (expandedId === favorite.id) setExpandedId(null);
        message.success('已取消收藏');
      },
    });
  };

  const handleBatchRemove = () => {
    const targets = selectedTargets;
    if (targets.length === 0) return;
    const count = targets.length;
    Modal.confirm({
      title: '取消收藏',
      content: `确定要取消选中的 ${count} 个收藏账号吗？绑定的预设目录与下载设置也会一并移除。`,
      okText: '取消收藏',
      okButtonProps: { danger: true },
      cancelText: '保留',
      onOk: () => {
        removeFavorites(targets.map((favorite) => favorite.id));
        if (expandedId && selectedIds.has(expandedId)) setExpandedId(null);
        setSelectedIds(new Set());
        message.success(`已取消收藏 ${count} 个账号`);
      },
    });
  };

  const handleBatchMove = async (folderId: string) => {
    const selected = selectedTargets;
    if (selected.length === 0) return;
    const count = selected.length;
    const target = folders.find((folder) => folder.id === folderId);
    await applyFolderChange(
      selected,
      folderId,
      (presetDirs) => {
        moveAccountsToFolder(
          selected.map((favorite) => favorite.id),
          folderId,
          presetDirs,
        );
        setExpandedFolderIds((prev) => new Set(prev).add(folderId));
        setSelectedIds(new Set());
      },
      `已将 ${count} 个收藏移动到「${target?.name || '默认收藏夹'}」`,
    );
  };

  const startDownloadOne = (
    favorite: FavoriteAccount,
    filter: DownloadFilter,
  ) => {
    if (!filter.mediaTypes || filter.mediaTypes.length === 0) {
      message.error('请至少选择一个媒体类型');
      return;
    }
    createCreationTask(favorite, filter);
    message.success(
      `已创建 @${favorite.screenName} 的下载任务，请到下载管理页查看`,
    );
  };

  const handleDownloadOne = (favorite: FavoriteAccount) => {
    const filter = resolveDownloadFilter(
      favorite.downloadFilter,
      defaultFilter,
    );
    const run = () => startDownloadOne(favorite, filter);
    const effective = effectiveDirs[favorite.id];

    if (!effective || effective.source === 'global') {
      Modal.confirm({
        title: '未设置预设目录',
        content: `@${favorite.screenName} 未设置预设目录或收藏夹目录，将使用全局保存路径（${effective?.dir || saveDirBase || '默认下载目录'}）。是否继续？`,
        okText: '继续下载',
        cancelText: '取消',
        onOk: run,
      });
      return;
    }
    run();
  };

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const sleepWithCountdown = (seconds: number): Promise<boolean> =>
    new Promise((resolve) => {
      let left = seconds;
      setBatchProgress((prev) =>
        prev ? { ...prev, nextSecondsLeft: left } : prev,
      );
      const tick = () => {
        if (batchStopRef.current) {
          resolve(false);
          return;
        }
        if (left <= 0) {
          resolve(true);
          return;
        }
        left -= 1;
        setBatchProgress((prev) =>
          prev ? { ...prev, nextSecondsLeft: left } : prev,
        );
        batchTimerRef.current = window.setTimeout(tick, 1000);
      };
      batchTimerRef.current = window.setTimeout(tick, 1000);
    });

  const handleStartBatch = async () => {
    if (batchRunning) return;
    const targets =
      selectedTargets.length > 0 ? selectedTargets : filteredFavorites;
    if (targets.length === 0) return;
    if (!batchFilter.mediaTypes || batchFilter.mediaTypes.length === 0) {
      message.error('请至少选择一个媒体类型');
      return;
    }

    batchStopRef.current = false;
    setBatchRunning(true);
    setBatchProgress({ total: targets.length, current: 0 });
    beginAccountBoundOperation();

    try {
      for (let i = 0; i < targets.length; i++) {
        if (batchStopRef.current) break;
        const favorite = targets[i];
        const filter = resolveDownloadFilter(
          favorite.downloadFilter,
          batchFilter,
        );
        const taskId = createCreationTask(favorite, filter);
        setBatchProgress({
          total: targets.length,
          current: i + 1,
          nextSecondsLeft: undefined,
        });
        await waitCreationTask(taskId);
        if (batchStopRef.current) break;
        if (i < targets.length - 1 && batchIntervalSec > 0) {
          const shouldContinue = await sleepWithCountdown(batchIntervalSec);
          if (!shouldContinue) break;
        }
      }
    } finally {
      if (batchTimerRef.current !== null) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      setBatchRunning(false);
      setBatchProgress(undefined);
      batchStopRef.current = false;
      endAccountBoundOperation();
    }
  };

  const handleStopBatch = () => {
    batchStopRef.current = true;
    if (batchTimerRef.current !== null) {
      window.clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    message.info('已停止批量下载，当前账号任务可在下载管理页取消');
  };

  const renderFavoriteCard = (favorite: FavoriteAccount) => {
    const effective = effectiveDirs[favorite.id];
    const description = resolveFavoriteDescription(favorite, descriptionByUser);
    const effectiveDir = effective?.dir || saveDirBase;
    const dirLabel =
      effective?.source === 'preset' || effective?.source === 'folder'
        ? effective.dir
        : `跟随全局：${effectiveDir || '默认下载目录'}`;
    const expanded = expandedId === favorite.id;
    return (
      <li
        key={favorite.id}
        className={`sp-panel p-4 ${
          selectedIds.has(favorite.id)
            ? 'border-sp-border-strong bg-sp-primary-soft'
            : ''
        }`}
      >
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <Checkbox
            checked={selectedIds.has(favorite.id)}
            onChange={(e) => toggleSelect(favorite.id, e.target.checked)}
          />
          <Avatar src={favorite.avatar} size={50} alt="头像" />
          <div className="min-w-0 flex-1">
            <p className="font-bold truncate">
              {favorite.name || '未知用户'}
              <span className="text-sp-muted font-normal">
                {' '}
                @{favorite.screenName}
              </span>
            </p>
            {description && (
              <p
                className="text-sm text-ant-color-text-secondary mt-1 truncate"
                title={description}
              >
                {description}
              </p>
            )}
            <p
              className="text-sm text-ant-color-text-secondary mt-1 truncate"
              title={effectiveDir || undefined}
            >
              下载目录：{dirLabel}
              {effective?.source === 'folder' && effective.folderName && (
                <span
                  className={`ml-1 ${
                    effective.unmigrated ? 'text-orange-400' : 'text-sp-primary'
                  }`}
                >
                  {effective.unmigrated
                    ? `（原「${effective.folderName}」目录未迁移）`
                    : `（来自「${effective.folderName}」）`}
                </span>
              )}
            </p>
            {favorite.downloadFilter && (
              <p className="text-xs text-ant-color-text-secondary mt-1">
                下载设置：
                {describeDownloadFilter(
                  resolveDownloadFilter(favorite.downloadFilter, defaultFilter),
                )}
              </p>
            )}
          </div>
          <Space wrap>
            <Button type="primary" onClick={() => handleDownloadOne(favorite)}>
              一键下载
            </Button>
            <Button onClick={() => handleLoadHomepage(favorite.screenName)}>
              加载主页
            </Button>
            <Button onClick={() => setModalFavorite(favorite)}>选择目录</Button>
            <Button
              disabled={!effectiveDir}
              onClick={() => showInFolder(effectiveDir)}
            >
              打开文件夹
            </Button>
            <Button
              danger
              icon={<DeleteOutlined />}
              onClick={() => handleRemove(favorite)}
            >
              取消收藏
            </Button>
            <Button
              type="text"
              icon={expanded ? <UpOutlined /> : <DownOutlined />}
              title="下载设置"
              onClick={() => setExpandedId(expanded ? null : favorite.id)}
            />
          </Space>
        </div>
        {expanded && (
          <FavoriteDownloadSettings
            favorite={favorite}
            defaultFilter={defaultFilter}
            onDone={() => setExpandedId(null)}
          />
        )}
      </li>
    );
  };

  return (
    <div className="flex flex-col h-screen">
      <div className="shrink-0">
        <PageHeader />
        <section aria-label="添加收藏账号">
          <div className="flex items-center gap-3">
            <Space.Compact className="flex-1">
              <Input
                value={newAccount}
                onChange={(e) => setNewAccount(e.target.value)}
                onPressEnter={handleAdd}
                disabled={adding}
                placeholder="输入推特用户 ID，如：shiratamacaron"
              />
              <Button
                type="primary"
                loading={adding}
                disabled={!newAccount.trim()}
                onClick={handleAdd}
              >
                添加收藏
              </Button>
            </Space.Compact>
            <Button
              icon={<PlusOutlined />}
              onClick={() => setFolderModal({ mode: 'create' })}
            >
              新建收藏夹
            </Button>
          </div>
        </section>
        <Input.Search
          allowClear
          value={searchKeyword}
          onChange={(e) => setSearchKeyword(e.target.value)}
          placeholder="搜索昵称(支持拼音) / X号 / 简介"
          className="mt-3 w-full"
        />
      </div>
      <FavoriteBatchBar
        total={filteredFavorites.length}
        selectedCount={selectedTargets.length}
        allSelected={
          filteredFavorites.length > 0 &&
          selectedTargets.length === filteredFavorites.length
        }
        onToggleAll={(checked) =>
          setSelectedIds(
            checked ? new Set(filteredFavorites.map((f) => f.id)) : new Set(),
          )
        }
        batchFilter={batchFilter}
        intervalSec={batchIntervalSec}
        onSaveSettings={(filter, sec) => {
          setBatchFilter(filter);
          setBatchIntervalSec(sec);
          message.success('已保存批量下载设置');
        }}
        onResetSettings={() => {
          setBatchFilter(undefined);
          setBatchIntervalSec(DEFAULT_BATCH_INTERVAL_SEC);
          message.success('已恢复默认批量下载设置');
        }}
        onStart={handleStartBatch}
        onStop={handleStopBatch}
        onBatchRemove={handleBatchRemove}
        folders={folders}
        onBatchMove={handleBatchMove}
        running={batchRunning}
        progress={batchProgress}
      />
      <section
        aria-label="收藏夹与收藏列表"
        className="mt-4 pb-10 overflow-y-auto grow"
        ref={listRef}
        onScroll={onListScroll}
      >
        {searching && filteredFavorites.length === 0 ? (
          <p className="text-ant-color-text-secondary">没有匹配的收藏账号</p>
        ) : favorites.length === 0 && folders.length <= 1 ? (
          <p className="text-ant-color-text-secondary">
            暂无收藏账号，可在主页收藏或在此输入用户名添加。
          </p>
        ) : (
          <div className="space-y-3">
            {folders
              .filter(
                (folder) =>
                  !searching ||
                  (favoritesByFolder.get(folder.id)?.length ?? 0) > 0,
              )
              .map((folder) => {
                const group = favoritesByFolder.get(folder.id) || [];
                const expanded = searching || expandedFolderIds.has(folder.id);
                return (
                  <div key={folder.id} className="space-y-3">
                    <FavoriteFolderCard
                      folder={folder}
                      favorites={group}
                      dir={folder.dir}
                      expanded={expanded}
                      expandDisabled={searching}
                      selectionState={selectionStateOf(folder.id)}
                      onToggleExpand={() =>
                        setExpandedFolderIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(folder.id)) next.delete(folder.id);
                          else next.add(folder.id);
                          return next;
                        })
                      }
                      onToggleSelectAll={() => toggleFolderSelectAll(folder.id)}
                      onSetDir={() => setFolderDirModal(folder)}
                      onRename={() =>
                        setFolderModal({ mode: 'rename', folder })
                      }
                      onDelete={() => handleDeleteFolder(folder)}
                    />
                    {expanded && group.length > 0 && (
                      <ul className="ml-6 pl-4 border-l-2 border-sp-border-strong space-y-3">
                        {group.map(renderFavoriteCard)}
                      </ul>
                    )}
                  </div>
                );
              })}
          </div>
        )}
      </section>
      <FavoritePresetModal
        favorite={modalFavorite}
        open={!!modalFavorite}
        onClose={() => setModalFavorite(null)}
      />
      <FavoriteFolderDirModal
        folder={folderDirModal}
        open={!!folderDirModal}
        onClose={() => setFolderDirModal(null)}
      />
      <FavoriteAddModal
        open={!!pendingUser}
        user={pendingUser}
        folders={folders}
        onCancel={() => setPendingUser(null)}
        onConfirm={handleConfirmAdd}
        onCreateFolder={(name) => {
          const id = addFolder(name);
          if (id) setExpandedFolderIds((prev) => new Set(prev).add(id));
          return id;
        }}
      />
      <FolderEditModal
        open={!!folderModal}
        mode={folderModal?.mode || 'create'}
        initialName={
          folderModal?.mode === 'rename' ? folderModal.folder.name : ''
        }
        onCancel={() => setFolderModal(null)}
        onConfirm={(name) => {
          const ok = handleFolderModalConfirm(name);
          if (ok) setFolderModal(null);
          return ok;
        }}
      />
      <MigrationProgressModal
        open={migrationOpen}
        progress={
          migrationProgress || {
            accountIndex: 0,
            accountTotal: 0,
            screenName: '',
            copied: 0,
            total: 0,
            bytes: 0,
            totalBytes: 0,
            currentFile: '',
          }
        }
        cancelling={migrationCancelling}
        onCancel={handleMigrationCancel}
      />
    </div>
  );
};
