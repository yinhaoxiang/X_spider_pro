import React from 'react';

/** 收藏卡片与批量工具栏共用的紧凑下载设置面板容器 */
export const DownloadSettingsBox: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => <div className="mt-4 pt-4 border-t border-sp-border">{children}</div>;
