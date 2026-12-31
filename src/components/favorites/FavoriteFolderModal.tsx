import { App, Input, Modal, Space } from 'antd';
import React, { useEffect, useState } from 'react';
import { FavoriteFolder } from '../../interfaces/FavoriteFolder';

export interface FolderEditModalProps {
  open: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  onCancel: () => void;
  onConfirm: (name: string) => boolean;
}

export const FolderEditModal: React.FC<FolderEditModalProps> = ({
  open,
  mode,
  initialName = '',
  onCancel,
  onConfirm,
}) => {
  const { message } = App.useApp();
  const [name, setName] = useState(initialName);

  useEffect(() => {
    if (open) setName(initialName);
  }, [open, initialName]);

  const handleOk = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      message.error('请输入收藏夹名称');
      return;
    }
    if (onConfirm(trimmed)) {
      message.success(mode === 'create' ? '已创建收藏夹' : '已重命名收藏夹');
    } else {
      message.error('收藏夹名称已存在');
    }
  };

  return (
    <Modal
      title={mode === 'create' ? '新建收藏夹' : '重命名收藏夹'}
      open={open}
      onCancel={onCancel}
      onOk={handleOk}
      okText="保存"
      cancelText="取消"
      destroyOnClose
    >
      <Space direction="vertical" size="middle" className="w-full mt-2">
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onPressEnter={handleOk}
          placeholder="输入收藏夹名称"
          maxLength={40}
          autoFocus
        />
      </Space>
    </Modal>
  );
};

export function confirmDeleteFolder(
  folder: FavoriteFolder,
  count: number,
  onOk: () => void,
) {
  Modal.confirm({
    title: `删除收藏夹「${folder.name}」？`,
    content: count
      ? `该收藏夹下的 ${count} 个收藏账号将移入「默认收藏夹」，账号本身、预设目录与下载设置不会丢失。`
      : '该收藏夹为空，删除后不影响任何收藏账号。',
    okText: '删除收藏夹',
    okButtonProps: { danger: true },
    cancelText: '取消',
    onOk,
  });
}
