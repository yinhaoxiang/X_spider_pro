/* eslint-disable react/prop-types */
import { App, Button, Space } from 'antd';
import React, { useState } from 'react';
import { DownloadFilter } from '../../interfaces/DownloadFilter';
import { FavoriteAccount } from '../../interfaces/FavoriteAccount';
import { useFavoritesStore } from '../../stores/favorites';
import { deserializeDownloadFilter } from '../../utils/download-filter';
import { DownloadFilterForm } from '../DownloadFilterForm';
import { DownloadSettingsBox } from './DownloadSettingsBox';

export interface FavoriteDownloadSettingsProps {
  favorite: FavoriteAccount;
  defaultFilter: DownloadFilter;
  onDone: () => void;
}

export const FavoriteDownloadSettings: React.FC<
  FavoriteDownloadSettingsProps
> = ({ favorite, defaultFilter, onDone }) => {
  const { message } = App.useApp();
  const { setDownloadFilter } = useFavoritesStore();
  const [draft, setDraft] = useState<DownloadFilter>(
    () => deserializeDownloadFilter(favorite.downloadFilter) ?? defaultFilter,
  );

  const handleSave = () => {
    if (!draft.mediaTypes || draft.mediaTypes.length === 0) {
      message.error('请至少选择一个媒体类型');
      return;
    }
    setDownloadFilter(favorite.id, draft);
    message.success(`已保存 @${favorite.screenName} 的下载设置`);
    onDone();
  };

  const handleReset = () => {
    setDownloadFilter(favorite.id, undefined);
    message.success('已恢复默认下载设置');
    onDone();
  };

  return (
    <DownloadSettingsBox>
      <DownloadFilterForm value={draft} onChange={setDraft} />
      <div className="mt-4 flex justify-end">
        <Space size="small">
          <Button type="primary" size="small" onClick={handleSave}>
            保存设置
          </Button>
          <Button size="small" onClick={handleReset}>
            恢复默认
          </Button>
        </Space>
      </div>
    </DownloadSettingsBox>
  );
};
