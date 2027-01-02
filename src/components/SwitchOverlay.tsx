import React from 'react';
import { XAccount } from '../interfaces/Account';
import { accountLabel, SwitchStage } from '../utils/account-switch';

const STEPS: { stage: SwitchStage; label: string; pct: string }[] = [
  { stage: 'drain', label: '排空写入队列 / FLUSH STORAGE', pct: '18%' },
  { stage: 'credential', label: '载入凭证 / BIND CREDENTIAL', pct: '46%' },
  { stage: 'mount', label: '挂载收藏与关注缓存 / MOUNT DATA', pct: '72%' },
  { stage: 'ready', label: '会话就绪 / SESSION READY', pct: '100%' },
];

interface Props {
  from: XAccount | null;
  to: XAccount;
  stage: SwitchStage | null;
}

function Avatar({ account }: { account: XAccount | null }) {
  return (
    <div className="sw-node-av">
      {account?.avatar ? (
        <img className="sw-avatar-img" src={account.avatar} alt="头像" />
      ) : account?.screenName ? (
        account.screenName[0].toUpperCase()
      ) : (
        '@'
      )}
    </div>
  );
}

export const SwitchOverlay: React.FC<Props> = ({ from, to, stage }) => {
  const current = Math.max(
    0,
    STEPS.findIndex((s) => s.stage === stage),
  );
  const done = stage === 'ready';

  return (
    <div className="sw-overlay">
      <div className="sw-dim" />
      <div className="sw-grid" />
      <div className="sw-scan" />
      <div className="sw-hud sw-switch-hud">
        <div className="sw-hud-title">▣ IDENTITY SWITCH</div>
        <div className="sw-hud-sub">SECURE SESSION HANDOVER · PROTOCOL V2</div>
        <div className="sw-flow">
          <div className="sw-node dim">
            <Avatar account={from} />
            <div className="sw-node-nm">
              {from ? accountLabel(from) : 'NO SESSION'}
            </div>
            <div className="sw-node-st">OFFLINE →</div>
          </div>
          <div className="sw-track">
            <i />
          </div>
          <div className="sw-node">
            <Avatar account={to} />
            <div className="sw-node-nm">{accountLabel(to)}</div>
            <div className="sw-node-st">← ONLINE</div>
          </div>
        </div>
        <div className="sw-logs">
          {STEPS.map((step, i) => {
            const isDone = i < current || (done && i === current);
            const isCurrent = i === current && !done;
            return (
              <div
                key={step.stage}
                className={isCurrent ? 'pend cur' : isDone ? 'ok' : 'pend'}
                style={!isDone && !isCurrent ? { opacity: 0.4 } : undefined}
              >
                [ {isDone ? 'OK' : '··'} ] {step.label}
              </div>
            );
          })}
        </div>
        <div className="sw-progress">
          <i style={{ width: STEPS[current].pct }} />
        </div>
        <div className="sw-foot">
          <span>HANDSHAKE · LOCAL STORE</span>
          <span className="pct">{STEPS[current].pct} · SESSION HANDOVER</span>
        </div>
      </div>
    </div>
  );
};
