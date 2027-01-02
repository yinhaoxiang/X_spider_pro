import {
  CheckOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  FolderFilled,
  FolderOutlined,
  RightOutlined,
} from '@ant-design/icons';
import { Avatar, Button, Tooltip } from 'antd';
import React from 'react';
import { FavoriteAccount } from '../../interfaces/FavoriteAccount';
import {
  DEFAULT_FOLDER_ID,
  FavoriteFolder,
} from '../../interfaces/FavoriteFolder';

export type FolderSelectionState = 'none' | 'partial' | 'all';

export interface FavoriteFolderCardProps {
  folder: FavoriteFolder;
  favorites: FavoriteAccount[];
  dir?: string;
  expanded: boolean;
  expandDisabled?: boolean;
  selectionState: FolderSelectionState;
  onToggleExpand: () => void;
  onToggleSelectAll: () => void;
  onSetDir: () => void;
  onRename: () => void;
  onDelete: () => void;
}

const PREVIEW_LIMIT = 3;

export const FavoriteFolderCard: React.FC<FavoriteFolderCardProps> = ({
  folder,
  favorites,
  dir,
  expanded,
  expandDisabled = false,
  selectionState,
  onToggleExpand,
  onToggleSelectAll,
  onSetDir,
  onRename,
  onDelete,
}) => {
  const isDefault = folder.id === DEFAULT_FOLDER_ID;
  const isEmpty = favorites.length === 0;
  const selected = selectionState !== 'none';

  return (
    <div
      className={`sp-panel flex items-center gap-3 p-4 ${
        expandDisabled ? 'cursor-default' : 'cursor-pointer'
      } transition-colors ${
        selected
          ? 'bg-sp-primary-soft border-sp-border-strong'
          : 'hover:bg-sp-surface-hover'
      }`}
      onClick={() => {
        if (!expandDisabled) onToggleExpand();
      }}
    >
      <button
        type="button"
        aria-label={`整体选中收藏夹「${folder.name}」`}
        aria-disabled={isEmpty}
        title={isEmpty ? '该收藏夹暂无收藏' : '整体选中/取消该收藏夹'}
        className={`shrink-0 w-[18px] h-[18px] rounded-full flex items-center justify-center border-2 ${
          isEmpty ? 'opacity-40 cursor-not-allowed' : ''
        }         ${
          selectionState === 'all'
            ? 'bg-sp-primary border-sp-primary text-sp-bg'
            : selectionState === 'partial'
              ? 'bg-sp-surface border-sp-primary'
              : 'bg-sp-surface border-sp-muted'
        }`}
        onClick={(e) => {
          e.stopPropagation();
          if (!isEmpty) onToggleSelectAll();
        }}
      >
        {selectionState === 'all' ? (
          <CheckOutlined className="text-[10px]" />
        ) : selectionState === 'partial' ? (
          <span className="w-2 h-2 rounded-full bg-sp-primary" />
        ) : null}
      </button>
      <Button
        type="text"
        size="small"
        icon={expanded ? <DownOutlined /> : <RightOutlined />}
        title={
          expandDisabled
            ? '搜索中始终展开'
            : expanded
              ? '收起收藏夹'
              : '展开收藏夹'
        }
        disabled={expandDisabled}
        onClick={(e) => {
          e.stopPropagation();
          onToggleExpand();
        }}
      />
      <FolderFilled className="text-sp-primary shrink-0" />
      <div className="shrink-0">
        <div>
          <span className="font-bold">{folder.name}</span>
          <span className="text-sp-muted font-normal ml-1">
            ({favorites.length})
          </span>
        </div>
        <p
          className="text-xs text-ant-color-text-secondary mt-1 truncate max-w-[300px]"
          title={dir || undefined}
        >
          {dir ? `目录：${dir}` : '跟随全局保存路径'}
        </p>
      </div>
      <div className="flex items-center gap-2 flex-wrap min-w-0 ml-2">
        {favorites.length === 0 ? (
          <span className="text-sm text-ant-color-text-secondary">
            暂无收藏
          </span>
        ) : (
          favorites.slice(0, PREVIEW_LIMIT).map((favorite) => (
            <div
              key={favorite.id}
              className="flex items-center gap-1 min-w-0"
              title={`${favorite.name || ''} @${favorite.screenName}`}
            >
              <Avatar src={favorite.avatar} size={24} alt="头像" />
              <span className="text-xs text-ant-color-text-secondary max-w-[80px] truncate">
                {favorite.name || favorite.screenName}
              </span>
            </div>
          ))
        )}
        {favorites.length > PREVIEW_LIMIT && (
          <span className="text-xs text-ant-color-text-secondary">
            +{favorites.length - PREVIEW_LIMIT}
          </span>
        )}
      </div>
      <div
        className="ml-auto flex items-center gap-1 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <Tooltip title="设置收藏夹下载目录">
          <Button
            type="text"
            size="small"
            icon={<FolderOutlined />}
            onClick={onSetDir}
          />
        </Tooltip>
        <Tooltip title={isDefault ? '默认收藏夹不可重命名' : '重命名收藏夹'}>
          <Button
            type="text"
            size="small"
            icon={<EditOutlined />}
            disabled={isDefault}
            onClick={onRename}
          />
        </Tooltip>
        {!isDefault && (
          <Tooltip title="删除收藏夹">
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined />}
              onClick={onDelete}
            />
          </Tooltip>
        )}
      </div>
    </div>
  );
};
