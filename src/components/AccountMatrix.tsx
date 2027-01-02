import React, {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { XAccount } from '../interfaces/Account';
import {
  hasAccountBoundOperation,
  subscribeAccountGuard,
} from '../utils/account-guard';
import { accountLabel } from '../utils/account-switch';

interface Props {
  open: boolean;
  accounts: XAccount[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onClose: () => void;
  onAdd: () => void;
  onManage: () => void;
}

export const AccountMatrix: React.FC<Props> = ({
  open,
  accounts,
  activeId,
  onSelect,
  onClose,
  onAdd,
  onManage,
}) => {
  const [lockingId, setLockingId] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const blocked = useSyncExternalStore(
    subscribeAccountGuard,
    hasAccountBoundOperation,
  );

  const clearTimer = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  useEffect(() => clearTimer, []);
  useEffect(() => {
    if (!open) {
      clearTimer();
      setLockingId(null);
    }
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !lockingId) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, lockingId, onClose]);

  if (!open) return null;

  const handleSelect = (id: string) => {
    if (lockingId || blocked || id === activeId) return;
    setLockingId(id);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onSelect(id);
    }, 420);
  };

  return (
    <div
      className="sw-overlay"
      onClick={() => {
        if (!lockingId) onClose();
      }}
    >
      <div className="sw-dim" />
      <div className="sw-grid" />
      <div className="sw-scan" />
      <div className="sw-hud" onClick={(e) => e.stopPropagation()}>
        <div className="sw-hud-title">▣ ACCOUNT MATRIX</div>
        <div className="sw-hud-sub">
          CREDENTIAL SLOTS · SELECT TARGET IDENTITY ·{' '}
          {String(accounts.length).padStart(2, '0')} SLOTS
        </div>
        <div className="sw-mgrid">
          {accounts.map((account, i) => (
            <div
              key={account.id}
              className={`sw-card ${account.id === activeId ? 'active' : ''} ${
                lockingId === account.id ? 'locking' : ''
              } ${blocked || lockingId ? 'disabled' : ''}`}
              onClick={() => handleSelect(account.id)}
              title={`${accountLabel(account)} · ID: ${account.id}`}
            >
              <div className="sw-card-scan" />
              <div className="sw-card-id">
                SLOT {String(i + 1).padStart(2, '0')}
              </div>
              <div className="sw-av">
                {account.avatar ? (
                  <img
                    className="sw-avatar-img"
                    src={account.avatar}
                    alt="头像"
                  />
                ) : account.screenName ? (
                  account.screenName[0].toUpperCase()
                ) : (
                  '@'
                )}
              </div>
              <div className="sw-nm">{accountLabel(account)}</div>
              <div className="sw-uid">ID · {account.id}</div>
              <div className="sw-state">
                <i />
                {account.id === activeId
                  ? 'ACTIVE · MOUNTED'
                  : 'STANDBY · READY'}
              </div>
              <div className="sw-locked">▣ LOCKED</div>
            </div>
          ))}
        </div>
        {blocked && (
          <div className="sw-warn">
            ⚠ 关注同步或批量下载进行中，停止后才能切换账号
          </div>
        )}
        <div className="sw-mfoot">
          <span>点击卡片切换身份 · ESC 关闭</span>
          <div className="sw-mfoot-actions">
            <button type="button" className="sw-btn" onClick={onManage}>
              ⚙ MANAGE
            </button>
            <button type="button" className="sw-btn" onClick={onAdd}>
              + ADD NEW CREDENTIAL
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
