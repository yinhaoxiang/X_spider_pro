/* eslint-disable react/prop-types */
import { useMount } from 'ahooks';
import { ConfigProvider, App as AntApp } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import React, { useCallback, useEffect, useState } from 'react';
import { BootScreen } from './components/BootScreen';
import { SideBar } from './components/SideBar';
import { ANTD_THEME } from './constants/antd-theme';
import { useBootstrap } from './hooks/useBootstrap';
import { useScrollRestoration } from './hooks/usePageMemory';
import { useRunBackgroundTasks } from './hooks/useRunBackgroundTasks';
import { useAppStateStore } from './stores/app-state';
import { useRouteStore } from './stores/route';
import { useSettingsStore } from './stores/settings';

const AppInternal: React.FC = () => {
  const currentRoute = useRouteStore((state) => state.route);
  const { ref: scrollRef, onScroll } = useScrollRestoration<HTMLDivElement>(
    currentRoute?.id ?? '',
  );

  useMount(() => {
    log.info('Settings', useSettingsStore.getState());
    const appState = useAppStateStore.getState();
    log.info('AppStates', {
      ...appState,
      cookieString: appState.cookieString ? '******' : '[empty]',
    });
  });

  useRunBackgroundTasks();

  return (
    <div
      className="sp-app-bg w-full h-full overflow-auto"
      ref={scrollRef}
      onScroll={onScroll}
    >
      <SideBar />
      <main
        className="w-full overflow-auto transition-all pl-52"
        key={currentRoute?.id}
        aria-label={currentRoute?.name}
      >
        <div className="px-10">{currentRoute?.element}</div>
      </main>
    </div>
  );
};

export const App: React.FC = () => {
  const { ready, error, stage } = useBootstrap();
  const [shownAt, setShownAt] = useState<number | null>(null);
  const [bootPhase, setBootPhase] = useState<'visible' | 'finishing' | 'gone'>(
    'visible',
  );
  const onBootShown = useCallback(
    () => setShownAt((value) => value ?? Date.now()),
    [],
  );

  // 窗口 show 回调异常时仍能结束启动画面
  useEffect(() => {
    const timer = setTimeout(() => onBootShown(), 1200);
    return () => clearTimeout(timer);
  }, [onBootShown]);

  // 从窗口显示开始计时：启动很快时仍展示完整引导序列，慢启动不额外等待
  useEffect(() => {
    if (!ready || shownAt === null) return;
    const elapsed = Date.now() - shownAt;
    const timer = setTimeout(
      () => setBootPhase('finishing'),
      Math.max(0, 1600 - elapsed),
    );
    return () => clearTimeout(timer);
  }, [ready, shownAt]);

  useEffect(() => {
    if (bootPhase !== 'finishing') return;
    const timer = setTimeout(() => setBootPhase('gone'), 560);
    return () => clearTimeout(timer);
  }, [bootPhase]);

  return (
    <ConfigProvider
      theme={ANTD_THEME}
      autoInsertSpaceInButton={false}
      locale={zhCN}
    >
      <AntApp>
        <div className="css-var-r0 sp-app-bg select-none text-sp-text relative w-screen h-screen flex flex-col overflow-hidden">
          {ready && <AppInternal />}
          {bootPhase !== 'gone' && (
            <BootScreen
              stage={stage}
              error={error}
              finishing={bootPhase === 'finishing'}
              active={shownAt !== null}
              onShown={onBootShown}
            />
          )}
        </div>
      </AntApp>
    </ConfigProvider>
  );
};
