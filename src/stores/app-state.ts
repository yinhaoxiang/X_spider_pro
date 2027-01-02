import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createTauriFileStorage } from './persist/tauri-file-storage';

export interface AppStateStore {
  cookieString: string;
  setCookieString: (cookieString: string) => void;

  searchHistory: string[];
  addSearchHistory: (keyword: string) => void;
  clearSearchHistory: () => void;

  systemProxyUrl: string;
  setSystemProxyUrl: (url: string) => void;
}

export const useAppStateStore = create(
  persist<AppStateStore>(
    (set, get) => ({
      cookieString: '',
      setCookieString: (cookieString) => set({ cookieString }),
      searchHistory: [],
      addSearchHistory: (keyword) => {
        const history = get().searchHistory;
        const existsIndex = history.findIndex(
          (v) => v === keyword.toLowerCase(),
        );

        if (existsIndex >= 0) {
          history.splice(existsIndex, 1);
        }

        history.unshift(keyword.toLowerCase());
        set({ searchHistory: history });
      },
      clearSearchHistory: () => set({ searchHistory: [] }),
      systemProxyUrl: '',
      setSystemProxyUrl: (url) => {
        set({ systemProxyUrl: url });
      },
    }),
    {
      name: 'app-state',
      storage: createTauriFileStorage(),
      version: 2,
      skipHydration: true,
      migrate: (persistedState) => {
        // 移除已废弃的更新检查字段，避免旧配置浅合并回来
        const state = { ...((persistedState ?? {}) as any) };
        delete state.latestVersion;
        delete state.latestUrl;
        delete state.lastCheckUpdateTime;
        delete state.setLastCheckUpdateTime;
        delete state.setLatestVersion;
        delete state.setLatestUrl;
        return state as AppStateStore;
      },
    },
  ),
);
