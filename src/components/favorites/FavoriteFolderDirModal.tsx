import { fs } from '@tauri-apps/api';
import { FolderAddOutlined } from '@ant-design/icons';
import { App, Button, Modal, Space } from 'antd';
import React, { useEffect, useState } from 'react';
import { FavoriteFolder } from '../../interfaces/FavoriteFolder';
import { useFavoritesStore } from '../../stores/favorites';
import { useSettingsStore } from '../../stores/settings';
import {
  buildFolderDirPath,
  isExistingDirectory,
} from '../../utils/preset-dir';
import { SavePathSelector } from '../settings/SavePathSelector';

export interface FavoriteFolderDirModalProps {
  folder: FavoriteFolder | null;
  open: boolean;
  onClose: () => void;
}

export const FavoriteFolderDirModal: React.FC<FavoriteFolderDirModalProps> = ({
  folder,
  open,
  onClose,
}) => {
  const { message } = App.useApp();
  const { setFolderDir } = useFavoritesStore();
  const saveDirBase = useSettingsStore((state) => state.download.saveDirBase);
  const [dir, setDir] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (open) setDir(folder?.dir || '');
  }, [open, folder]);

  if (!folder) return null;

  const handleOk = async () => {
    const nextDir = dir.trim();
    if (nextDir && !(await isExistingDirectory(nextDir))) {
      message.error('所选文件夹不存在或不是有效目录');
      return;
    }
    setFolderDir(folder.id, nextDir);
    message.success(nextDir ? '已保存收藏夹目录' : '已清除收藏夹目录');
    onClose();
  };

  const handleCreateFolder = async () => {
    if (!saveDirBase) {
      message.error('请先在设置中指定全局保存路径');
      return;
    }

    const targetDir = await buildFolderDirPath(saveDirBase, folder.name);
    if (!targetDir) {
      message.error('无法生成文件夹名称');
      return;
    }

    setCreating(true);
    try {
      const existed = await fs.exists(targetDir);
      if (!existed) {
        await fs.createDir(targetDir, { recursive: true });
      }
      setFolderDir(folder.id, targetDir);
      message.success(
        existed
          ? `文件夹已存在，已设为收藏夹目录：${targetDir}`
          : `已创建文件夹并设为收藏夹目录：${targetDir}`,
      );
      onClose();
    } catch (err: any) {
      log.error(err);
      message.error('创建文件夹失败，请检查全局保存路径是否有效');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      title={`为收藏夹「${folder.name}」设置下载目录`}
      open={open}
      onCancel={onClose}
      footer={null}
    >
      <Space direction="vertical" size="middle" className="w-full mt-2">
        <SavePathSelector
          value={dir}
          onChange={(e) => setDir(e.target.value)}
          placeholder="未设置（跟随全局保存路径）"
        />
        <div className="flex items-center gap-2">
          <Button
            icon={<FolderAddOutlined />}
            loading={creating}
            disabled={!saveDirBase}
            onClick={handleCreateFolder}
          >
            一键创建文件夹
          </Button>
          <Button
            disabled={!folder.dir}
            onClick={() => {
              setFolderDir(folder.id, undefined);
              setDir('');
              message.success('已清除收藏夹目录，跟随全局保存路径');
              onClose();
            }}
          >
            清除目录
          </Button>
          <div className="ml-auto flex items-center gap-2">
            <Button onClick={onClose}>取消</Button>
            <Button type="primary" onClick={handleOk}>
              保存
            </Button>
          </div>
        </div>
      </Space>
    </Modal>
  );
};
