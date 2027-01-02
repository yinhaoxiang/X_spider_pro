/* eslint-disable react/prop-types */
import { invoke } from '@tauri-apps/api/tauri';
import React, { useEffect, useState } from 'react';
import packageJson from '../../package.json';
import { BootStage } from '../hooks/useBootstrap';
import { BrandLogo } from './BrandLogo';

const ORDER: BootStage[] = [
  'runtime',
  'accounts',
  'account-data',
  'aria',
  'ready',
];

const STAGES: Record<BootStage, { label: string; pct: number }> = {
  runtime: { label: 'INITIALIZING RUNTIME', pct: 12 },
  accounts: { label: 'MOUNTING CREDENTIAL VAULT', pct: 36 },
  'account-data': { label: 'LOADING ACCOUNT DATA', pct: 62 },
  aria: { label: 'STARTING DOWNLOAD ENGINE', pct: 86 },
  ready: { label: 'SYSTEM READY', pct: 100 },
};

const CIRCUMFERENCE = 2 * Math.PI * 80;

interface Props {
  stage: BootStage;
  error: string;
  finishing: boolean;
  active: boolean;
  onShown: () => void;
}

export const BootScreen: React.FC<Props> = ({
  stage,
  error,
  finishing,
  active,
  onShown,
}) => {
  const [displayIdx, setDisplayIdx] = useState(0);

  // 首帧渲染后通知 Rust 显示窗口，避免 WebView 加载期间的白色闪屏
  useEffect(() => {
    invoke('show_main_window')
      .catch((err) => {
        log.warn('显示窗口失败，将由 Rust 兜底', err);
      })
      .finally(onShown);
  }, [onShown]);

  // 窗口显示后才推进阶段，且不超过真实启动进度
  useEffect(() => {
    if (error || !active) return;
    const timer = setInterval(() => {
      const realIdx = ORDER.indexOf(stage);
      setDisplayIdx((idx) => Math.min(idx + 1, realIdx));
    }, 320);
    return () => clearInterval(timer);
  }, [stage, error, active]);

  const realIdx = ORDER.indexOf(stage);
  const shown = ORDER[Math.min(displayIdx, realIdx)];
  const { label, pct } = STAGES[shown];
  const failed = Boolean(error);

  return (
    <div
      className={`boot-screen ${failed ? 'boot-failed' : ''} ${finishing ? 'done' : ''}`}
    >
      <div className="boot-bg" />
      <div className="boot-noise" />
      <div className="boot-scanline" />
      <div className="boot-fade" />

      <div className="boot-corner tl">
        SYS / X-SPIDER-Y
        <br />
        BOOT LOADER v{packageJson.version}
      </div>
      <div className="boot-corner tr">
        NODE 01 · LOCAL
        <br />
        SESSION ENCRYPTED
      </div>
      <div className="boot-corner bl">
        DISK / APPDATA
        <br />
        ACCOUNTS · FAVORITES · FOLLOWING
      </div>
      <div className="boot-corner br">
        ENGINE / ARIA2
        <br />
        RPC : LOCAL
      </div>

      <div className="boot-center">
        <div className="boot-ring">
          <svg viewBox="0 0 176 176">
            <circle className="boot-ring-bg" cx="88" cy="88" r="80" />
            <circle
              className="boot-ring-fg"
              cx="88"
              cy="88"
              r="80"
              style={{ strokeDashoffset: CIRCUMFERENCE * (1 - pct / 100) }}
            />
          </svg>
          <div className="boot-ring-inner">
            <BrandLogo size={72} className="boot-logo" />
          </div>
        </div>
        <div className="boot-title">X-SPIDER-Y</div>
        <div className="boot-ver">
          MEDIA CONSOLE · v{packageJson.version} · LOCAL BUILD
        </div>
        <div className="boot-stage">{failed ? 'BOOT FAILED' : label}</div>
        <div className="boot-track">
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="boot-pct">
          {failed
            ? `${pct}% · PROCESS HALTED`
            : `${pct}% · ${pct === 100 ? 'SYSTEM READY' : 'PLEASE STAND BY'}`}
        </div>
        {failed && (
          <div className="boot-error">
            <div>应用启动失败，请尝试重启应用</div>
            <div className="boot-error-detail">{error || '未知错误'}</div>
          </div>
        )}
      </div>
    </div>
  );
};
