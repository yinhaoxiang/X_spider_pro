import { App, Avatar, Button, Input, Modal, Radio, Space } from 'antd';
import React, { useEffect, useState } from 'react';
import {
  DEFAULT_FOLDER_ID,
  FavoriteFolder,
} from '../../interfaces/FavoriteFolder';
import { TwitterUser } from '../../interfaces/TwitterUser';

export interface FavoriteAddModalProps {
  open: boolean;
  user: TwitterUser | null;
  folders: FavoriteFolder[];
  onCancel: () => void;
  onConfirm: (folderId: string) => void;
  onCreateFolder: (name: string) => string | undefined;
}

export const FavoriteAddModal: React.FC<FavoriteAddModalProps> = ({
  open,
  user,
  folders,
  onCancel,
  onConfirm,
  onCreateFolder,
}) => {
  const { message } = App.useApp();
  const [selectedFolderId, setSelectedFolderId] = useState(DEFAULT_FOLDER_ID);
  const [newName, setNewName] = useState('');

  useEffect(() => {
    if (open) {
      setSelectedFolderId(DEFAULT_FOLDER_ID);
      setNewName('');
    }
  }, [open, user]);

  if (!user) return null;

  const handleCreate = () => {
    const trimmed = newName.trim();
    const id = onCreateFolder(trimmed);
    if (!id) {
      message.error('收藏夹名称不能为空或已存在');
      return;
    }
    setSelectedFolderId(id);
    setNewName('');
    message.success(`已新建收藏夹「${trimmed}」`);
  };

  return (
    <Modal
      title="添加收藏"
      open={open}
      onCancel={onCancel}
      onOk={() => onConfirm(selectedFolderId)}
      okText="确认添加"
      cancelText="取消"
      destroyOnClose
    >
      <Space direction="vertical" size="middle" className="w-full mt-2">
        <div className="flex items-center gap-3">
          <Avatar src={user.avatar} size={40} alt="头像" />
          <div className="min-w-0">
            <p className="font-bold truncate">
              {user.name || '未知用户'}{' '}
              <span className="text-sp-muted font-normal">
                @{user.screenName}
              </span>
            </p>
          </div>
        </div>
        <div>
          <p className="text-sm mb-2">加入收藏夹：</p>
          <Radio.Group
            value={selectedFolderId}
            onChange={(e) => setSelectedFolderId(e.target.value)}
            className="flex flex-col gap-2"
          >
            {folders.map((folder) => (
              <Radio key={folder.id} value={folder.id}>
                {folder.name}
              </Radio>
            ))}
          </Radio.Group>
        </div>
        <div className="flex items-center gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onPressEnter={handleCreate}
            placeholder="输入新收藏夹名称"
            maxLength={40}
          />
          <Button disabled={!newName.trim()} onClick={handleCreate}>
            新建并加入
          </Button>
        </div>
      </Space>
    </Modal>
  );
};
