/* eslint-disable react/prop-types */
import { App, Button, Space } from 'antd';
import React from 'react';
import { DownloadFilterForm } from '../DownloadFilterForm';
import { useDownloadStore } from '../../stores/download';
import { useHomepageStore } from '../../stores/homepage';

export const DownloadController: React.FC = () => {
  const { message } = App.useApp();
  const { filter, setFilter, user } = useHomepageStore((s) => ({
    filter: s.filter,
    setFilter: s.setFilter,
    user: s.userInfo.data,
  }));
  const { createCreationTask } = useDownloadStore((s) => ({
    createCreationTask: s.createCreationTask,
  }));

  const onStartDownload = async () => {
    if (!user) {
      message.error('请先加载用户');
      return;
    }

    if (!filter.mediaTypes || filter.mediaTypes.length === 0) {
      message.error('请至少选择一个媒体类型');
      return;
    }

    try {
      createCreationTask(user, filter);
      message.success('已成功创建下载任务，请到下载管理页查看');
    } catch (err: any) {
      log.error(err);
      message.error('创建下载任务失败');
    }
  };

  return (
    <section className="p-4 bg-white rounded-md mt-3 border-[1px]">
      <h2 className="font-bold mb-4">下载配置</h2>
      <DownloadFilterForm value={filter} onChange={setFilter} />
      <hr className="my-4" />
      <section className="flex space-x-2">
        <Button type="primary" onClick={onStartDownload}>
          <Space>
            <span>开始下载</span>
          </Space>
        </Button>
      </section>
    </section>
  );
};
