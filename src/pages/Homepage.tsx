/* eslint-disable react/prop-types */
import { Avatar, Button, Input, Space, App } from 'antd';
import { FolderOutlined, StarFilled, StarOutlined } from '@ant-design/icons';
import React, { useEffect, useRef, useState } from 'react';
import { PageHeader } from '../components/PageHeader';
import { PostListGridView } from '../components/homepage/PostListGridView';
import { DownloadController } from '../components/homepage/DownloadController';
import { FavoriteAddModal } from '../components/favorites/FavoriteAddModal';
import { FavoritePresetModal } from '../components/favorites/FavoritePresetModal';
import { FavoriteAccount } from '../interfaces/FavoriteAccount';
import { TwitterUser } from '../interfaces/TwitterUser';
import { useAppStateStore } from '../stores/app-state';
import { matchFavorite, useFavoritesStore } from '../stores/favorites';
import { useHomepageStore } from '../stores/homepage';
import { buildUserUrl } from '../twitter/url';

export const Homepage: React.FC = () => {
  const { message } = App.useApp();
  const {
    keyword,
    setKeyword,
    userInfo,
    clearUser,
    loadUser,
    clearPostList: clearMediaList,
    pendingScreenName,
    setPendingScreenName,
  } = useHomepageStore();
  const {
    folders,
    favorites,
    addFolder,
    addFavorite,
    removeFavorite,
    syncFavoriteUser,
  } = useFavoritesStore();
  const [modalFavorite, setModalFavorite] = useState<FavoriteAccount | null>(
    null,
  );
  const [addModalUser, setAddModalUser] = useState<TwitterUser | null>(null);
  const { searchHistory, addSearchHistory, clearSearchHistory, cookieString } =
    useAppStateStore((s) => ({
      searchHistory: s.searchHistory,
      addSearchHistory: s.addSearchHistory,
      clearSearchHistory: s.clearSearchHistory,
      cookieString: s.cookieString,
    }));
  const searchAbortControllerRef = useRef<AbortController>();

  const startSearch = async (sn: string) => {
    if (!sn) return;
    sn = sn.trim();
    setKeyword(sn);

    if (searchAbortControllerRef.current) {
      searchAbortControllerRef.current.abort('Another search');
    }

    clearUser();
    clearMediaList();

    try {
      await loadUser(sn);
      const loadedUser = useHomepageStore.getState().userInfo.data;
      if (loadedUser) syncFavoriteUser(loadedUser);
      addSearchHistory(sn);
    } catch (err: any) {
      log.error(err);
      message.error('加载失败，请检查用户 ID 是否正确');
    }
  };

  useEffect(() => {
    if (!pendingScreenName) return;
    setPendingScreenName(undefined);
    startSearch(pendingScreenName);
  }, [pendingScreenName]);

  const currentFavorite = matchFavorite(favorites, userInfo.data);

  const toggleFavorite = () => {
    if (!userInfo.data) return;
    if (currentFavorite) {
      removeFavorite(currentFavorite.id);
      message.success('已取消收藏');
    } else {
      setAddModalUser(userInfo.data);
    }
  };

  const handleConfirmAdd = (folderId: string) => {
    const user = addModalUser;
    setAddModalUser(null);
    if (!user) return;
    addFavorite(user, folderId);
    const folderName = folders.find((folder) => folder.id === folderId)?.name;
    message.success(
      `已收藏 @${user.screenName} 到「${folderName || '默认收藏夹'}」`,
    );
  };

  return (
    <div className="flex flex-col h-screen">
      <div>
        <PageHeader />
        <div className="shrink-0">
          <section aria-label="搜索用户">
            <Space.Compact block>
              <Input
                type="search"
                autoComplete="search"
                disabled={userInfo.loading || !cookieString}
                onPressEnter={() => startSearch(keyword)}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder={
                  cookieString
                    ? '请输入用户 ID，如：shiratamacaron'
                    : '请先登录后再搜索'
                }
                className="text-center"
              />
              <Button
                disabled={!keyword || !cookieString}
                loading={userInfo.loading}
                onClick={() => startSearch(keyword)}
                type="primary"
              >
                加载
              </Button>
              {userInfo.loading && (
                <span className="sr-only" role="status">
                  加载用户信息中
                </span>
              )}
            </Space.Compact>
            {searchHistory.length > 0 && (
              <section
                aria-label="搜索历史"
                className="text-sm mt-2"
                tabIndex={0}
              >
                <span>
                  搜索历史（
                  <Button
                    type="link"
                    size="small"
                    onClick={clearSearchHistory}
                    className="!p-0"
                  >
                    清空
                    <span className="sr-only">历史记录</span>
                  </Button>
                  ） ：
                </span>
                <ul className="inline">
                  {searchHistory.map((sn) => (
                    <li key={sn} className="inline">
                      <Button
                        disabled={userInfo.loading}
                        type="link"
                        size="small"
                        onClick={() => {
                          setKeyword(sn);
                          startSearch(sn);
                        }}
                      >
                        <span className="sr-only">搜索</span>
                        {sn}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {favorites.length > 0 && (
              <section
                aria-label="收藏账号"
                className="text-sm mt-2 flex flex-wrap items-center gap-1"
              >
                <span>收藏账号：</span>
                <ul className="flex flex-wrap items-center gap-1">
                  {favorites.map((favorite) => (
                    <li key={favorite.id}>
                      <Button
                        disabled={userInfo.loading || !cookieString}
                        type="link"
                        size="small"
                        className="!px-1"
                        onClick={() => {
                          setKeyword(favorite.screenName);
                          startSearch(favorite.screenName);
                        }}
                      >
                        <Avatar
                          src={favorite.avatar}
                          size={16}
                          alt=""
                          className="mr-1 inline-block align-text-bottom"
                        />
                        <span className="sr-only">加载收藏账号 </span>@
                        {favorite.screenName}
                        {favorite.presetDir && (
                          <span
                            className="text-ant-color-primary ml-1"
                            title={`预设目录：${favorite.presetDir}`}
                          >
                            ●
                          </span>
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </section>
          {userInfo.data && (
            <>
              <DownloadController />
              <section
                aria-label="用户信息"
                className="bg-white border-[1px] border-gray-300 rounded-md mt-4 p-4 flex items-center gap-4 flex-wrap"
              >
                <span className="sr-only" role="status">
                  用户信息加载完成，当前搜索用户：
                  {userInfo.data.name || '未知用户'}
                </span>
                <a
                  title="跳转到主页"
                  className="flex items-center focus:outline !outline-4 !outline-cyan-200"
                  href={
                    userInfo.data.screenName
                      ? buildUserUrl(userInfo.data.screenName)
                      : 'javascript:void(0);'
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  <div>
                    <Avatar src={userInfo.data.avatar} size={50} alt="头像" />
                  </div>
                  <div className="ml-2">
                    <p>
                      {userInfo.data.name || '未知用户'}
                      <span className="text-gray-400">
                        （共 {userInfo.data.mediaCount || 0} 个媒体）
                      </span>
                    </p>
                    {userInfo.data.screenName ? (
                      <p className="text-ant-color-text-secondary text-sm mt-1">
                        @{userInfo.data.screenName}
                      </p>
                    ) : undefined}
                  </div>
                </a>
                <div className="ml-auto flex flex-col items-end gap-1">
                  <Space>
                    <Button
                      icon={currentFavorite ? <StarFilled /> : <StarOutlined />}
                      onClick={toggleFavorite}
                    >
                      {currentFavorite ? '已收藏' : '收藏'}
                    </Button>
                    {currentFavorite && (
                      <Button
                        icon={<FolderOutlined />}
                        title={
                          currentFavorite.presetDir
                            ? `预设目录：${currentFavorite.presetDir}`
                            : '跟随全局保存路径'
                        }
                        onClick={() => setModalFavorite(currentFavorite)}
                      >
                        预设目录
                      </Button>
                    )}
                  </Space>
                  {currentFavorite?.presetDir && (
                    <p
                      className="text-xs text-ant-color-text-secondary max-w-xs truncate"
                      title={currentFavorite.presetDir}
                    >
                      下载到：{currentFavorite.presetDir}
                    </p>
                  )}
                </div>
              </section>
            </>
          )}
        </div>
      </div>
      {userInfo.data && (
        <section
          className="relative grow mt-4 pb-4 overflow-hidden h-full min-h-[50vh]"
          aria-label="内容预览"
        >
          <PostListGridView />
        </section>
      )}
      <FavoriteAddModal
        open={!!addModalUser}
        user={addModalUser}
        folders={folders}
        onCancel={() => setAddModalUser(null)}
        onConfirm={handleConfirmAdd}
        onCreateFolder={(name) => addFolder(name)}
      />
      <FavoritePresetModal
        favorite={modalFavorite}
        open={!!modalFavorite}
        onClose={() => setModalFavorite(null)}
      />
    </div>
  );
};
