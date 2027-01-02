/* eslint-disable react/prop-types */
import clsx from 'clsx';
import React, { useEffect, useState } from 'react';
import packageJson from '../../package.json';
import { ROUTES } from '../constants/routes';
import { Route } from '../interfaces/Route';
import { useRouteStore } from '../stores/route';
import { aria2 } from '../utils/aria2';
import { Account } from './Account';
import { BrandLogo } from './BrandLogo';

interface SideBarItemProps {
  route: Route;
  active: boolean;
}

const Item: React.FC<SideBarItemProps> = ({ route, active }) => {
  const setRoute = useRouteStore((state) => state.setRoute);
  return (
    <li className="text-sp-text pr-2">
      <button
        aria-label={`切换到${route.name}${active ? '（当前）' : ''}`}
        className={clsx(
          'relative flex items-center gap-3 w-full py-3 px-4 rounded-lg transition-all text-left',
          active
            ? 'bg-sp-primary-soft text-sp-primary sp-glow'
            : 'bg-transparent hover:bg-sp-surface-hover',
        )}
        onClick={() => {
          setRoute(route);
        }}
      >
        {active && (
          <span
            aria-hidden
            className="absolute left-0 top-[18%] h-[64%] w-[3px] rounded-full bg-sp-primary sp-glow"
          />
        )}
        <span className="shrink-0">{route.icon}</span>
        <span>{route.name}</span>
      </button>
    </li>
  );
};

export const SideBar: React.FC = () => {
  const current = useRouteStore((state) => state.route);
  const [ariaReady, setAriaReady] = useState(aria2.ready);

  useEffect(() => aria2.onReady.listen(() => setAriaReady(true)), []);

  if (!current) return null;

  return (
    <aside
      aria-label="侧边栏"
      className="fixed top-0 left-0 h-full w-52 bg-sp-side border-r border-sp-border z-40 transition-transform flex flex-col"
    >
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <BrandLogo size={28} className="brand-logo shrink-0" />
        <div className="min-w-0">
          <div className="text-sm font-bold text-sp-text leading-tight truncate">
            X-Spider-Y
          </div>
          <div className="sp-code text-sp-primary leading-tight truncate">
            MEDIA CONSOLE · v{packageJson.version}
          </div>
        </div>
      </div>
      <Account />
      <nav aria-label="页面导航">
        <ul className="pt-4 space-y-1">
          {ROUTES.map((route) => (
            <Item
              key={route.id}
              route={route}
              active={current.id === route.id}
            />
          ))}
        </ul>
      </nav>
      <div className="mt-auto px-4 py-3 border-t border-sp-border">
        <div className="flex items-center gap-2 text-xs text-sp-muted">
          <span
            aria-hidden
            className={clsx(
              'w-[7px] h-[7px] rounded-full shrink-0',
              ariaReady ? 'bg-green-400' : 'bg-yellow-400',
            )}
            style={
              ariaReady
                ? { boxShadow: '0 0 8px rgba(34,197,94,.7)' }
                : undefined
            }
          />
          <span>{ariaReady ? 'aria2c 引擎在线' : 'aria2c 启动中'}</span>
        </div>
        <div className="sp-code mt-1.5">
          {ariaReady ? 'DOWNLOAD ENGINE · READY' : 'DOWNLOAD ENGINE · BOOTING'}
        </div>
      </div>
    </aside>
  );
};
