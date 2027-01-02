import { useEffect, useState } from 'react';
import { aria2 } from '../utils/aria2';
import { bootstrapAccounts } from '../utils/account-switch';
import { useFavoritesStore } from '../stores/favorites';
import { useFollowingStore } from '../stores/following';

/** 启动阶段，BootScreen 按真实进度展示 */
export type BootStage =
  | 'runtime'
  | 'accounts'
  | 'account-data'
  | 'aria'
  | 'ready';

export function useBootstrap() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState<BootStage>('runtime');

  useEffect(() => {
    (async () => {
      interface BootConfig {
        name: BootStage;
        fn: () => Promise<void>;
      }
      const flows: BootConfig[] = [
        {
          name: 'accounts',
          async fn() {
            await bootstrapAccounts();
          },
        },
        {
          name: 'account-data',
          async fn() {
            await Promise.all([
              useFavoritesStore.persist.rehydrate(),
              useFollowingStore.persist.rehydrate(),
            ]);
          },
        },
        {
          name: 'aria',
          async fn() {
            try {
              await aria2.bootstrap();
            } catch (err) {
              log.error(err);
              throw new Error('启动 Aria 失败 ');
            }
          },
        },
      ];

      for (const item of flows) {
        try {
          log.info(`Boot ${item.name}`);
          setStage(item.name);
          await item.fn();
        } catch (err: any) {
          log.error(`UI Boot error name=${item.name}`, err);
          setError(typeof err === 'string' ? err : err?.message);
          return;
        }
      }

      setStage('ready');
      setReady(true);
    })();
  }, []);

  return { ready, error, stage };
}
