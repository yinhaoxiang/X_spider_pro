import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { XAccount } from '../interfaces/Account';
import {
  StorageScope,
  accountScope,
  createTauriFileStorage,
} from './persist/tauri-file-storage';

export interface AccountsStore {
  accounts: XAccount[];
  activeId: string | null;
  setAccounts: (accounts: XAccount[], activeId: string | null) => void;
  upsertAccount: (account: XAccount) => void;
  setActiveId: (activeId: string | null) => void;
  removeAccountFromList: (id: string) => void;
}

export const ACCOUNTS_STORE_VERSION = 1;

export const useAccountsStore = create(
  persist<AccountsStore>(
    (set) => ({
      accounts: [],
      activeId: null,
      setAccounts: (accounts, activeId) => set({ accounts, activeId }),
      upsertAccount: (account) =>
        set((state) => ({
          accounts: state.accounts.some((a) => a.id === account.id)
            ? state.accounts.map((a) => (a.id === account.id ? account : a))
            : [...state.accounts, account],
        })),
      setActiveId: (activeId) => set({ activeId }),
      removeAccountFromList: (id) =>
        set((state) => {
          const accounts = state.accounts.filter((a) => a.id !== id);
          return {
            accounts,
            activeId:
              state.activeId === id ? accounts[0]?.id ?? null : state.activeId,
          };
        }),
    }),
    {
      name: 'accounts',
      storage: createTauriFileStorage(),
      version: ACCOUNTS_STORE_VERSION,
      skipHydration: true,
    },
  ),
);

export function getActiveAccount(): XAccount | null {
  const { accounts, activeId } = useAccountsStore.getState();
  return accounts.find((a) => a.id === activeId) ?? null;
}

export function getActiveAccountScope(): StorageScope {
  const activeId = useAccountsStore.getState().activeId;
  return activeId ? accountScope(activeId) : null;
}
