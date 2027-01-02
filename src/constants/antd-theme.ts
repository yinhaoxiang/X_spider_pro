import { ThemeConfig, theme } from 'antd';

export const ANTD_THEME: ThemeConfig = {
  algorithm: theme.darkAlgorithm,
  token: {
    colorPrimary: '#22d3ee',
    colorInfo: '#22d3ee',
    colorLink: '#38bdf8',
    colorBgBase: '#060b14',
    colorBgLayout: '#060b14',
    colorBgContainer: '#0d1626',
    colorBgElevated: '#111e33',
    colorBorder: '#1c3550',
    colorBorderSecondary: '#152a42',
    colorText: '#e2e8f0',
    colorTextSecondary: '#9fb3c8',
    colorSuccess: '#22c55e',
    colorWarning: '#f59e0b',
    colorError: '#f87171',
    borderRadius: 10,
  },
  cssVar: true,
  hashed: false,
};
