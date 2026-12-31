/* eslint-disable react/prop-types */
import {
  BranchesOutlined,
  LinkOutlined,
  TagOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Tag } from 'antd';
import React from 'react';
import packageJson from '../../package.json';
import Logo from '../../src-tauri/icons/128x128.png';
import { PageHeader } from '../components/PageHeader';

const ORIGINAL_AUTHOR = 'MiningCattiva';
const ORIGINAL_REPO = 'https://github.com/MiningCattiva/x-spider';
const CURRENT_AUTHOR = 'Yinhaoxiang';
const CURRENT_REPO = 'https://github.com/yinhaoxiang/X_Spider';
const DISPLAY_VERSION = packageJson.version;

const InfoRow: React.FC<{
  icon: React.ReactNode;
  label: string;
  children: React.ReactNode;
}> = ({ icon, label, children }) => (
  <div className="flex items-start gap-3 py-3 border-b-[1px] border-gray-100 last:border-b-0">
    <span className="text-ant-color-primary mt-0.5">{icon}</span>
    <span className="text-ant-color-text-secondary w-28 shrink-0">{label}</span>
    <div className="min-w-0 flex-1 [&_a]:underline break-all">{children}</div>
  </div>
);

const ExternalLink: React.FC<{ href: string; children?: React.ReactNode }> = ({
  href,
  children,
}) => (
  <a
    href={href}
    target="_blank"
    rel="noreferrer"
    className="text-ant-color-link"
  >
    {children ?? href}
  </a>
);

export const About: React.FC = () => {
  return (
    <div className="px-6 pb-8">
      <PageHeader />

      <section className="bg-white border-[1px] border-gray-300 rounded-md p-6 mb-4 flex items-center gap-5">
        <img
          src={Logo}
          className="w-20 h-20 rounded-2xl shadow-sm shrink-0"
          alt="logo"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-3xl font-bold m-0 leading-none">X-Spider-Y</h2>
            <Tag color="blue" className="!text-sm !px-2 !py-0.5 !m-0">
              v{DISPLAY_VERSION}
            </Tag>
          </div>
          <p className="text-ant-color-text-secondary mt-2 mb-0">
            X 媒体下载与收藏管理工具
          </p>
        </div>
      </section>

      <section
        className="bg-white border-[1px] border-gray-300 rounded-md p-6 mb-4"
        aria-label="项目信息"
      >
        <h3 className="font-bold text-lg mb-2">项目信息</h3>
        <InfoRow icon={<TagOutlined />} label="版本号">
          <span>{DISPLAY_VERSION}</span>
        </InfoRow>
        <InfoRow icon={<BranchesOutlined />} label="开源协议">
          <ExternalLink href={`${CURRENT_REPO}/blob/master/LICENSE`}>
            {PACKAGE_JSON_LICENSE}
          </ExternalLink>
        </InfoRow>
      </section>

      <section
        className="bg-white border-[1px] border-gray-300 rounded-md p-6"
        aria-label="作者与仓库"
      >
        <h3 className="font-bold text-lg mb-2">作者与仓库</h3>
        <InfoRow icon={<UserOutlined />} label="原作者">
          <ExternalLink href="https://github.com/MiningCattiva">
            {ORIGINAL_AUTHOR}
          </ExternalLink>
        </InfoRow>
        <InfoRow icon={<LinkOutlined />} label="原仓库地址">
          <ExternalLink href={ORIGINAL_REPO} />
        </InfoRow>
        <InfoRow icon={<UserOutlined />} label="作者">
          <ExternalLink href="https://github.com/yinhaoxiang">
            {CURRENT_AUTHOR}
          </ExternalLink>
        </InfoRow>
        <InfoRow icon={<LinkOutlined />} label="仓库地址">
          <ExternalLink href={CURRENT_REPO} />
        </InfoRow>
      </section>
    </div>
  );
};
