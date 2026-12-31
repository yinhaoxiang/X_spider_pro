/* eslint-disable react/prop-types */
import { fs } from '@tauri-apps/api';
import { FolderAddOutlined } from '@ant-design/icons';
import { App, Button, Modal, Space } from 'antd';
import React, { useEffect, useState } from 'react';
import { FavoriteAccount } from '../../interfaces/FavoriteAccount';
import { useFavoritesStore } from '../../stores/favorites';
import { useSettingsStore } from '../../stores/settings';
import {
  buildFavoriteFolderPath,
  isExistingDirectory,
  resolveEffectiveDir,
} from '../../utils/preset-dir';
import { normalizeFolderId } from '../../stores/favorites';
import { SavePathSelector } from '../settings/SavePathSelector';

export interface FavoritePresetModalProps {
  favorite: FavoriteAccount | null;
  open: boolean;
  onClose: () => void;
}

export const FavoritePresetModal: React.FC<FavoritePresetModalProps> = ({
  favorite,
  open,
  onClose,
}) => {
  const { message } = App.useApp();
  const { folders, setPresetDir, clearPresetDir } = useFavoritesStore();
  const saveDirBase = useSettingsStore((state) => state.download.saveDirBase);
  const [dir, setDir] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open || !favorite) return;
    let cancelled = false;
    resolveEffectiveDir(favorite, folders, saveDirBase).then((info) => {
      if (!cancelled) setDir(info.dir || '');
    });
    return () => {
      cancelled = true;
    };
  }, [open, favorite, folders, saveDirBase]);

  if (!favorite) return null;

  const currentFolderDir = folders.find(
    (item) => item.id === normalizeFolderId(favorite.folderId),
  )?.dir;

  const handleOk = async () => {
    const nextDir = dir.trim();
    if (nextDir && !(await isExistingDirectory(nextDir))) {
      message.error('所选文件夹不存在或不是有效目录');
      return;
    }

    if (nextDir) {
      setPresetDir(favorite.id, nextDir);
      message.success('已保存预设目录');
    } else {
      clearPresetDir(favorite.id);
      message.success('已清除预设，跟随全局保存路径');
    }
    onClose();
  };

  const handleCreateFolder = async () => {
    const folder = folders.find(
      (item) => item.id === normalizeFolderId(favorite.folderId),
    );
    const folderDir = folder?.dir;
    const useFolderDir = !!(
      folderDir && (await isExistingDirectory(folderDir))
    );
    const parentDir = useFolderDir ? folderDir : saveDirBase;
    if (!parentDir) {
      message.error('请先在设置中指定全局保存路径，或为收藏夹设置下载目录');
      return;
    }

    const targetDir = await buildFavoriteFolderPath(parentDir, favorite);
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
      setDir(targetDir);
      message.success(
        `${existed ? '账号文件夹已存在' : '已创建文件夹'}：${targetDir}。请点击「保存」设为预设目录`,
      );
    } catch (err: any) {
      log.error(err);
      message.error('创建文件夹失败，请检查目标目录是否有效');
    } finally {
      setCreating(false);
    }
  };

  return (
    <Modal
      title={`为 @${favorite.screenName} 设置下载文件夹`}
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
            disabled={!saveDirBase && !currentFolderDir}
            onClick={handleCreateFolder}
          >
            一键创建文件夹
          </Button>
          <Button
            disabled={!favorite.presetDir}
            onClick={() => {
              setDir('');
              message.info('已清空目录，点击「保存」后生效');
            }}
          >
            清除预设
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
