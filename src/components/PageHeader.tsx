/* eslint-disable react/prop-types */
import React from 'react';
import { useRouteStore } from '../stores/route';

const ROUTE_CODES: Record<string, string> = {
  home: '01 / USER MEDIA SCAN',
  favorites: '02 / COLLECTION VAULT',
  following: '03 / FOLLOWING SYNC',
  'download-management': '04 / TRANSFER QUEUE',
  settings: '05 / SYSTEM CONFIG',
  about: '06 / BUILD INFO',
};

export const PageHeader: React.FC = () => {
  const currentRoute = useRouteStore((state) => state.route);

  if (!currentRoute) return null;

  return (
    <div className="pt-8 pb-4">
      <h1 className="font-bold flex items-center leading-none pb-4 border-sp-border-strong border-b-[1px]">
        <span
          aria-hidden
          className="text-xl text-sp-primary border-sp-primary items-center flex justify-center border-2 w-10 h-10 rounded-lg bg-sp-primary-soft sp-glow"
        >
          {currentRoute.icon}
        </span>
        <span className="ml-3 text-3xl -translate-y-[0.1rem] text-sp-text">
          {currentRoute.name}
        </span>
        <span className="sp-code ml-auto">
          {ROUTE_CODES[currentRoute.id] || ''}
        </span>
      </h1>
    </div>
  );
};
