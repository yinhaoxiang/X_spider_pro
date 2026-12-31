import { Button, Modal, Progress } from 'antd';
import React from 'react';

export interface MigrationProgressState {
  accountIndex: number;
  accountTotal: number;
  screenName: string;
  copied: number;
  total: number;
  bytes: number;
  totalBytes: number;
  currentFile: string;
}

interface MigrationProgressModalProps {
  open: boolean;
  progress: MigrationProgressState;
  cancelling: boolean;
  onCancel: () => void;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export const MigrationProgressModal: React.FC<MigrationProgressModalProps> = ({
  open,
  progress,
  cancelling,
  onCancel,
}) => {
  const percent =
    progress.total > 0
      ? Math.min(100, Math.round((progress.copied / progress.total) * 100))
      : 100;

  return (
    <Modal
      open={open}
      title="正在迁移本地媒体文件夹"
      closable={false}
      maskClosable={false}
      keyboard={false}
      footer={
        <div className="flex justify-end">
          <Button danger loading={cancelling} onClick={onCancel}>
            取消迁移
          </Button>
        </div>
      }
    >
      <div className="space-y-3 py-2">
        <p className="text-ant-color-text-secondary">
          账号 {progress.accountIndex} / {progress.accountTotal}：@
          {progress.screenName}
        </p>
        <Progress
          percent={percent}
          status={cancelling ? 'exception' : 'active'}
        />
        <p className="text-sm text-ant-color-text-secondary">
          文件 {progress.copied} / {progress.total} · 已复制{' '}
          {formatBytes(progress.bytes)} / {formatBytes(progress.totalBytes)}
        </p>
        {progress.currentFile && (
          <p
            className="text-xs text-ant-color-text-secondary truncate"
            title={progress.currentFile}
          >
            当前文件：{progress.currentFile}
          </p>
        )}
        <p className="text-xs text-ant-color-text-secondary">
          取消将回滚本次新复制的文件，保留原目录，收藏夹归属不变。
        </p>
      </div>
    </Modal>
  );
};
