import { SaveOutlined } from '@ant-design/icons';
import { App, Button, Checkbox, Modal, Space } from 'antd';
import React, { useRef, useState } from 'react';
import {
  exportConfigBackup,
  importConfigBackup,
} from '../../utils/config-backup';
import { Section } from './Section';

export const BackupSection: React.FC = () => {
  const { message } = App.useApp();
  const [includeCookie, setIncludeCookie] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const handleExport = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await exportConfigBackup({ includeCookie });
      if (result) {
        message.success(`已备份 ${result.count} 项配置`);
      }
    } catch (err: any) {
      message.error(`备份失败：${err?.message ?? String(err)}`);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleRestore = () => {
    if (busyRef.current) return;
    Modal.confirm({
      title: '恢复配置备份？',
      content:
        '恢复会覆盖当前的下载设置、收藏夹、关注列表与本地缓存；若备份不含 Cookie，当前登录态会保留。建议先导出一份当前配置备份。',
      okText: '选择备份文件',
      cancelText: '取消',
      okButtonProps: { disabled: busy },
      onOk: async () => {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
          const result = await importConfigBackup();
          if (!result) return;
          message.success(`已恢复 ${result.restored.length} 项配置`);
          if (result.missingDirs.length > 0) {
            message.warning(
              `有 ${result.missingDirs.length} 个目录在本机不存在，请在设置或收藏夹中重新指定`,
            );
          }
        } catch (err: any) {
          message.error(`恢复失败：${err?.message ?? String(err)}`);
        } finally {
          busyRef.current = false;
          setBusy(false);
        }
      },
    });
  };

  return (
    <Section title="配置备份与恢复" name="backup" titleIcon={<SaveOutlined />}>
      <Space direction="vertical" size="middle" className="w-full">
        <p className="text-sm text-ant-color-text-secondary">
          备份包含下载设置、收藏夹与预设目录、关注列表及搜索历史。导出文件保存在本机，不包含已下载媒体。
        </p>
        <Checkbox
          checked={includeCookie}
          onChange={(e) => setIncludeCookie(e.target.checked)}
        >
          包含登录 Cookie（敏感信息，请勿分享备份文件）
        </Checkbox>
        <Space>
          <Button disabled={busy} onClick={handleExport}>
            导出备份
          </Button>
          <Button disabled={busy} onClick={handleRestore}>
            恢复备份
          </Button>
        </Space>
      </Space>
    </Section>
  );
};
