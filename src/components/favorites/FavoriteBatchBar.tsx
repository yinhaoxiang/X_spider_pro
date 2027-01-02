/* eslint-disable react/prop-types */
import { Button, Checkbox, Dropdown, InputNumber, Space } from 'antd';
import {
  DeleteOutlined,
  DownOutlined,
  FolderOutlined,
  StopOutlined,
  UpOutlined,
} from '@ant-design/icons';
import React, { useState } from 'react';
import { DownloadFilter } from '../../interfaces/DownloadFilter';
import { FavoriteFolder } from '../../interfaces/FavoriteFolder';
import { describeDownloadFilter } from '../../utils/download-filter';
import { DownloadFilterForm } from '../DownloadFilterForm';
import { DownloadSettingsBox } from './DownloadSettingsBox';

export interface BatchProgress {
  total: number;
  current: number;
  nextSecondsLeft?: number;
}

export interface FavoriteBatchBarProps {
  total: number;
  selectedCount: number;
  allSelected: boolean;
  onToggleAll: (checked: boolean) => void;
  batchFilter: DownloadFilter;
  intervalSec: number;
  onSaveSettings: (filter: DownloadFilter, intervalSec: number) => void;
  onResetSettings: () => void;
  onStart: () => void;
  onStop: () => void;
  onBatchRemove: () => void;
  folders: FavoriteFolder[];
  onBatchMove: (folderId: string) => void;
  running: boolean;
  progress?: BatchProgress;
}

const BatchSettingsContent: React.FC<{
  filter: DownloadFilter;
  intervalSec: number;
  onSave: (filter: DownloadFilter, intervalSec: number) => void;
  onReset: () => void;
  onDone: () => void;
}> = ({ filter, intervalSec, onSave, onReset, onDone }) => {
  const [draftFilter, setDraftFilter] = useState<DownloadFilter>(filter);
  const [draftInterval, setDraftInterval] = useState<number>(intervalSec);

  return (
    <DownloadSettingsBox>
      <DownloadFilterForm value={draftFilter} onChange={setDraftFilter} />
      <div className="mt-4 flex items-center justify-between gap-2">
        <Space size="small">
          <span className="text-sm">账号间隔（秒）</span>
          <InputNumber
            size="small"
            min={0}
            max={60}
            value={draftInterval}
            onChange={(v) => setDraftInterval(v ?? 0)}
          />
        </Space>
        <Space size="small">
          <Button
            type="primary"
            size="small"
            onClick={() => {
              onSave(draftFilter, draftInterval);
              onDone();
            }}
          >
            保存设置
          </Button>
          <Button
            size="small"
            onClick={() => {
              onReset();
              onDone();
            }}
          >
            恢复默认
          </Button>
        </Space>
      </div>
    </DownloadSettingsBox>
  );
};

export const FavoriteBatchBar: React.FC<FavoriteBatchBarProps> = ({
  total,
  selectedCount,
  allSelected,
  onToggleAll,
  batchFilter,
  intervalSec,
  onSaveSettings,
  onResetSettings,
  onStart,
  onStop,
  onBatchRemove,
  folders,
  onBatchMove,
  running,
  progress,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <div className="sp-panel shrink-0 mt-3 p-4 bg-sp-primary-soft border-sp-border-strong">
      <div className="flex flex-wrap items-center gap-3">
        <Space size={12}>
          <Checkbox
            checked={allSelected}
            indeterminate={selectedCount > 0 && !allSelected}
            onChange={(e) => onToggleAll(e.target.checked)}
            disabled={total === 0}
          />
          <span className="text-sm">
            已选 {selectedCount} / 共 {total} 个账号
          </span>
          <Button
            type="primary"
            loading={running}
            disabled={total === 0}
            onClick={onStart}
            title={describeDownloadFilter(batchFilter)}
          >
            {selectedCount > 0
              ? `下载已选 (${selectedCount})`
              : `下载全部 (${total})`}
          </Button>
        </Space>
        <Space wrap className="ml-auto" size={12}>
          {running && progress && (
            <span className="text-xs text-ant-color-text-secondary">
              批量下载中 {progress.current}/{progress.total}
              {progress.nextSecondsLeft !== undefined
                ? ` · ${progress.nextSecondsLeft} 秒后开始下一个`
                : ''}
            </span>
          )}
          {running && (
            <Button
              danger
              size="small"
              icon={<StopOutlined />}
              onClick={onStop}
            >
              停止批量
            </Button>
          )}
          <Dropdown
            menu={{
              items: folders.map((folder) => ({
                key: folder.id,
                label: folder.name,
              })),
              onClick: ({ key }) => onBatchMove(key),
            }}
            trigger={['click']}
          >
            <Button disabled={selectedCount === 0} icon={<FolderOutlined />}>
              移动到收藏夹
            </Button>
          </Dropdown>
          <Button
            danger
            disabled={selectedCount === 0}
            icon={<DeleteOutlined />}
            onClick={onBatchRemove}
          >
            取消收藏
          </Button>
          <Button
            type="text"
            icon={settingsOpen ? <UpOutlined /> : <DownOutlined />}
            title="批量下载设置"
            onClick={() => setSettingsOpen(!settingsOpen)}
          />
        </Space>
      </div>
      {settingsOpen && (
        <BatchSettingsContent
          filter={batchFilter}
          intervalSec={intervalSec}
          onSave={onSaveSettings}
          onReset={onResetSettings}
          onDone={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
};
