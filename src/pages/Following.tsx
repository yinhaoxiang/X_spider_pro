import {
  HistoryOutlined,
  ReloadOutlined,
  SaveOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import {
  App,
  Avatar,
  Button,
  Checkbox,
  Input,
  List,
  Modal,
  Progress,
  Segmented,
  Space,
  Tag,
  Tooltip,
} from 'antd';
import dayjs from 'dayjs';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FollowingAddModal } from '../components/following/FollowingAddModal';
import { PageHeader } from '../components/PageHeader';
import { ROUTES } from '../constants/routes';
import { useRememberedState } from '../hooks/usePageMemory';
import { FollowingUser } from '../interfaces/FollowingUser';
import { useFavoritesStore, matchFavorite } from '../stores/favorites';
import { useFollowingStore } from '../stores/following';
import { useHomepageStore } from '../stores/homepage';
import { useRouteStore } from '../stores/route';
import { exportFollowingToFile } from '../utils/following-export';
import { matchesKeyword, normalizeKeyword } from '../utils/keyword-search';
import {
  FollowingSyncMode,
  FollowingSyncProgress,
  syncFollowing,
} from '../utils/following-sync';

type FavoriteFilter = 'all' | 'favorited' | 'unfavorited';

const CACHE_STALE_MS = 24 * 60 * 60 * 1000;
const LOCAL_PAGE_SIZE = 50;

export const Following: React.FC = () => {
  const { message } = App.useApp();
  const {
    users,
    fetchedAt,
    resumeCursor,
    ownerId,
    history = [],
    clearHistory,
  } = useFollowingStore();
  const { folders, favorites, addFolder, addFavorites } = useFavoritesStore();

  const [keyword, setKeyword] = useRememberedState('following.keyword', '');
  const [favoriteFilter, setFavoriteFilter] =
    useRememberedState<FavoriteFilter>('following.filter', 'all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [visibleCount, setVisibleCount] = useRememberedState(
    'following.visibleCount',
    LOCAL_PAGE_SIZE,
  );
  const [syncing, setSyncing] = useState(false);
  const [syncMode, setSyncMode] = useState<FollowingSyncMode>('update');
  const [progress, setProgress] = useState<FollowingSyncProgress | null>(null);
  const [addModalUsers, setAddModalUsers] = useState<FollowingUser[] | null>(
    null,
  );
  const [historyOpen, setHistoryOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const syncingRef = useRef(false);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const normalized = normalizeKeyword(keyword);
    return users.filter((user) => {
      const isFavorite = !!matchFavorite(favorites, user);
      if (favoriteFilter === 'favorited' && !isFavorite) {
        return false;
      }
      if (favoriteFilter === 'unfavorited' && isFavorite) {
        return false;
      }
      return matchesKeyword(
        [user.name, user.screenName, user.description],
        user.name,
        normalized,
      );
    });
  }, [users, keyword, favoriteFilter, favorites]);

  useEffect(() => {
    const allowed = new Set(filteredUsers.map((user) => user.id));
    setSelectedIds((prev) => {
      const next = new Set([...prev].filter((id) => allowed.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filteredUsers]);

  const visibleUsers = filteredUsers.slice(0, visibleCount);
  const selectedUsers = useMemo(
    () => users.filter((user) => selectedIds.has(user.id)),
    [users, selectedIds],
  );

  const handleSync = async (mode: FollowingSyncMode) => {
    if (syncingRef.current) return;
    syncingRef.current = true;
    const controller = new AbortController();
    abortRef.current = controller;
    setSyncing(true);
    setSyncMode(mode);
    setProgress({ pages: 0, added: 0, total: users.length, done: false });

    try {
      const result = await syncFollowing({
        mode,
        signal: controller.signal,
        onProgress: setProgress,
      });
      if (controller.signal.aborted) {
        message.info('已停止更新');
      } else if (result.message) {
        message.warning(result.message);
      } else if (result.added > 0) {
        message.success(`更新完成，新增 ${result.added} 个关注`);
      } else {
        message.success('关注列表无变化');
      }
    } catch (err: any) {
      message.error(`更新失败：${err?.message ?? String(err)}`);
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      setProgress(null);
      abortRef.current = null;
    }
  };

  const handleStopSync = () => {
    abortRef.current?.abort();
  };

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      visibleUsers.forEach((user) => next.add(user.id));
      return next;
    });
  };

  const handleAddToFavorites = (folderId: string) => {
    const targets = addModalUsers ?? [];
    const isSingle = targets.length === 1;
    const overwrite = isSingle && !!matchFavorite(favorites, targets[0]);
    const downloadUsers = targets.map((user) => ({
      id: user.id,
      screenName: user.screenName,
      name: user.name,
      avatar: user.avatar || '',
      description: user.description,
    }));
    const { added, skipped } = addFavorites(downloadUsers, folderId, overwrite);
    setAddModalUsers(null);
    if (!isSingle) {
      setSelectedIds(new Set());
    }
    if (overwrite) {
      const folderName = folders.find((folder) => folder.id === folderId)?.name;
      message.success(`已将 @${targets[0].screenName} 移至「${folderName}」`);
    } else if (added > 0 && skipped > 0) {
      message.success(`已加入 ${added} 个，跳过已收藏 ${skipped} 个`);
    } else if (added > 0) {
      message.success(`已加入 ${added} 个账号到收藏夹`);
    } else {
      message.info('所选账号均已收藏，未做改动');
    }
  };

  const handleLoadHomepage = (screenName: string) => {
    useHomepageStore.getState().setPendingScreenName(screenName);
    useRouteStore.getState().setRoute(ROUTES[0]);
  };

  const handleExport = async () => {
    if (users.length === 0) {
      message.info('暂无可保存的关注列表');
      return;
    }
    try {
      const result = await exportFollowingToFile({ users, ownerId, history });
      if (result) {
        message.success(
          `已保存 ${users.length} 个关注到 ${result.format.toUpperCase()} 文件`,
        );
      }
    } catch (err: any) {
      message.error(`保存失败：${err?.message ?? String(err)}`);
    }
  };

  const isStale = fetchedAt ? Date.now() - fetchedAt > CACHE_STALE_MS : false;
  const timeLabel = fetchedAt
    ? dayjs(fetchedAt).format('YYYY-MM-DD HH:mm')
    : '尚未加载';

  return (
    <div className="px-6 pb-8">
      <PageHeader />
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div className="flex items-center gap-2 text-sm text-ant-color-text-secondary">
          <span>
            本地缓存：{users.length} 人 · 更新于 {timeLabel}
          </span>
          {isStale && <Tag color="orange">可检查更新</Tag>}
          {resumeCursor && !syncing && (
            <Tag color="blue">上次校验未完成，可继续</Tag>
          )}
        </div>
        <Space>
          <Button
            icon={<SyncOutlined spin={syncing && syncMode === 'update'} />}
            disabled={syncing}
            onClick={() => handleSync('update')}
          >
            检查更新
          </Button>
          <Button
            icon={<ReloadOutlined spin={syncing && syncMode === 'full'} />}
            disabled={syncing}
            onClick={() => handleSync('full')}
          >
            {resumeCursor ? '继续校验' : '完整校验'}
          </Button>
          <Button
            icon={<SaveOutlined />}
            disabled={users.length === 0}
            onClick={handleExport}
          >
            保存到文件
          </Button>
          <Button
            icon={<HistoryOutlined />}
            onClick={() => setHistoryOpen(true)}
          >
            变更记录
          </Button>
          {syncing && (
            <Button danger onClick={handleStopSync}>
              停止
            </Button>
          )}
        </Space>
      </div>

      {progress && (
        <div className="bg-white border-[1px] border-gray-300 rounded-md p-3 mb-4">
          <div className="flex items-center justify-between text-sm mb-2">
            <span>
              {syncMode === 'update' ? '检查更新中' : '完整校验中'}：已检查{' '}
              {progress.pages} 页 · 新增 {progress.added} 人 · 当前缓存{' '}
              {progress.total} 人
            </span>
            <span className="text-ant-color-text-secondary">慢速请求中</span>
          </div>
          <Progress
            percent={Math.min(95, progress.pages)}
            showInfo={false}
            size="small"
          />
        </div>
      )}

      <div className="mb-3">
        <Input.Search
          allowClear
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value);
            setVisibleCount(LOCAL_PAGE_SIZE);
          }}
          placeholder="搜索昵称(支持拼音) / X号 / 简介"
          className="w-full"
        />
      </div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <Segmented
          value={favoriteFilter}
          onChange={(value) => {
            setFavoriteFilter(value as FavoriteFilter);
            setVisibleCount(LOCAL_PAGE_SIZE);
          }}
          options={[
            { label: '全部', value: 'all' },
            { label: '已收藏', value: 'favorited' },
            { label: '未收藏', value: 'unfavorited' },
          ]}
        />
        <Space>
          <span className="text-sm">
            ○ 已选 {selectedIds.size} / 共 {filteredUsers.length} 人
          </span>
          <Button
            size="small"
            onClick={handleSelectAllVisible}
            disabled={visibleUsers.length === 0}
          >
            全选当前
          </Button>
          <Button
            size="small"
            onClick={() => setSelectedIds(new Set())}
            disabled={selectedIds.size === 0}
          >
            清空选择
          </Button>
          <Button
            type="primary"
            size="small"
            disabled={selectedIds.size === 0}
            onClick={() => setAddModalUsers(selectedUsers)}
          >
            加入收藏夹
          </Button>
        </Space>
      </div>

      {users.length === 0 && !syncing ? (
        <div className="bg-white border-[1px] border-gray-300 rounded-md p-8 text-center text-ant-color-text-secondary">
          <p className="mb-3">暂无本地关注列表，点击「检查更新」首次加载。</p>
          <Button type="primary" onClick={() => handleSync('update')}>
            首次加载
          </Button>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {visibleUsers.map((user) => {
              const checked = selectedIds.has(user.id);
              const isFavorite = !!matchFavorite(favorites, user);
              return (
                <li
                  key={user.id}
                  className={`bg-white border-[1px] rounded-md p-4 ${
                    checked
                      ? 'border-blue-400 bg-blue-50/30'
                      : 'border-gray-300'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Checkbox
                      checked={checked}
                      onChange={(e) => toggleSelect(user.id, e.target.checked)}
                    />
                    <Avatar src={user.avatar} size={50} alt="头像" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold truncate">
                        {user.name || '未知用户'}
                        <span className="text-gray-400 font-normal">
                          {' '}
                          @{user.screenName}
                        </span>
                        {isFavorite && (
                          <Tag color="blue" className="ml-2">
                            已收藏
                          </Tag>
                        )}
                      </p>
                      {user.description ? (
                        <Tooltip title={user.description}>
                          <p className="text-sm text-ant-color-text-secondary mt-1 truncate">
                            {user.description}
                          </p>
                        </Tooltip>
                      ) : (
                        <p className="text-sm text-ant-color-text-secondary mt-1">
                          暂无简介
                        </p>
                      )}
                    </div>
                    <Space className="shrink-0">
                      <Button
                        onClick={() => handleLoadHomepage(user.screenName)}
                      >
                        加载主页
                      </Button>
                      <Button
                        type="primary"
                        onClick={() => setAddModalUsers([user])}
                      >
                        加入收藏
                      </Button>
                    </Space>
                  </div>
                </li>
              );
            })}
          </ul>
          {visibleCount < filteredUsers.length && (
            <div className="flex justify-center mt-4">
              <Button
                onClick={() =>
                  setVisibleCount((count) => count + LOCAL_PAGE_SIZE)
                }
              >
                加载更多（本地）
              </Button>
            </div>
          )}
        </>
      )}

      <FollowingAddModal
        open={addModalUsers !== null}
        users={addModalUsers ?? []}
        folders={folders}
        onCancel={() => setAddModalUsers(null)}
        onConfirm={handleAddToFavorites}
        onCreateFolder={(name) => addFolder(name)}
      />

      <Modal
        title="关注变更记录"
        open={historyOpen}
        onCancel={() => setHistoryOpen(false)}
        width={600}
        footer={[
          <Button
            key="clear"
            danger
            disabled={history.length === 0}
            onClick={() => {
              clearHistory();
              message.success('已清空变更记录');
            }}
          >
            清空记录
          </Button>,
          <Button
            key="close"
            type="primary"
            onClick={() => setHistoryOpen(false)}
          >
            关闭
          </Button>,
        ]}
      >
        {history.length === 0 ? (
          <p className="text-sm text-ant-color-text-secondary py-4 text-center">
            暂无变更记录，完成一次「检查更新」或「完整校验」后会自动记录。
          </p>
        ) : (
          <List
            size="small"
            dataSource={history}
            pagination={{ pageSize: 20, size: 'small' }}
            renderItem={(item) => (
              <List.Item>
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Tag color={item.type === 'follow' ? 'green' : 'red'}>
                    {item.type === 'follow' ? '新增关注' : '取关'}
                  </Tag>
                  <Avatar src={item.avatar} size={28} alt="头像" />
                  <span className="truncate">
                    {item.name || '未知用户'}{' '}
                    <span className="text-gray-400">@{item.screenName}</span>
                  </span>
                  <span className="ml-auto text-xs text-ant-color-text-secondary shrink-0">
                    {dayjs(item.at).format('MM-DD HH:mm')}
                  </span>
                </div>
              </List.Item>
            )}
          />
        )}
      </Modal>
    </div>
  );
};
