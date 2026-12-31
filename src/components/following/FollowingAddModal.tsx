import { App, Avatar, Button, Input, Modal, Radio, Space } from 'antd';
import React, { useEffect, useState } from 'react';
import {
  DEFAULT_FOLDER_ID,
  FavoriteFolder,
} from '../../interfaces/FavoriteFolder';
import { FollowingUser } from '../../interfaces/FollowingUser';

export interface FollowingAddModalProps {
  open: boolean;
  users: FollowingUser[];
  folders: FavoriteFolder[];
  onCancel: () => void;
  onConfirm: (folderId: string) => void;
  onCreateFolder: (name: string) => string | undefined;
}

export const FollowingAddModal: React.FC<FollowingAddModalProps> = ({
  open,
  users,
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
  }, [open]);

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
      title={`加入收藏夹（${users.length} 个账号）`}
      open={open}
      onCancel={onCancel}
      onOk={() => onConfirm(selectedFolderId)}
      okText="确认加入"
      cancelText="取消"
      destroyOnClose
    >
      <Space direction="vertical" size="middle" className="w-full mt-2">
        <div className="flex items-center gap-2 flex-wrap">
          {users.slice(0, 5).map((user) => (
            <Avatar key={user.id} src={user.avatar} size={32} alt={user.name} />
          ))}
          <span className="text-sm text-ant-color-text-secondary">
            {users
              .slice(0, 3)
              .map((user) => user.name || user.screenName)
              .join('、')}
            {users.length > 3 ? ` 等 ${users.length} 人` : ''}
          </span>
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
