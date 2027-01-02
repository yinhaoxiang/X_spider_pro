import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { FollowingCache } from '../interfaces/FollowingCache';
import { FollowingChange } from '../interfaces/FollowingChange';
import { FollowingUser } from '../interfaces/FollowingUser';
import { getActiveAccountScope } from './accounts';
import { createTauriFileStorage } from './persist/tauri-file-storage';

const MAX_HISTORY_ITEMS = 500;

export interface FollowingStore extends FollowingCache {
  setOwner: (ownerId: string) => void;
  setQueryId: (queryId: string) => void;
  setResumeCursor: (cursor: string | null | undefined) => void;
  updateCheckTime: () => void;
  saveUsers: (
    users: FollowingUser[],
    options?: { markFetched?: boolean },
  ) => void;
  recordChanges: (changes: FollowingChange[]) => void;
  clearHistory: () => void;
  clearCache: () => void;
}

export const useFollowingStore = create(
  persist<FollowingStore>(
    (set) => ({
      users: [],
      history: [],
      setOwner: (ownerId) =>
        set((state) =>
          state.ownerId === ownerId
            ? state
            : {
                ownerId,
                users: [],
                fetchedAt: undefined,
                lastCheckAt: undefined,
                resumeCursor: undefined,
                history: [],
              },
        ),
      setQueryId: (queryId) => set({ queryId }),
      setResumeCursor: (resumeCursor) => set({ resumeCursor }),
      updateCheckTime: () => set({ lastCheckAt: Date.now() }),
      saveUsers: (users, options = {}) =>
        set(() => ({
          users,
          ...(options.markFetched === false
            ? {}
            : {
                fetchedAt: Date.now(),
                lastCheckAt: Date.now(),
                resumeCursor: undefined,
              }),
        })),
      recordChanges: (changes) =>
        set((state) => {
          if (changes.length === 0) return state;
          return {
            history: [...changes, ...(state.history ?? [])].slice(
              0,
              MAX_HISTORY_ITEMS,
            ),
          };
        }),
      clearHistory: () => set({ history: [] }),
      clearCache: () =>
        set({
          users: [],
          fetchedAt: undefined,
          lastCheckAt: undefined,
          resumeCursor: undefined,
          history: [],
        }),
    }),
    {
      name: 'following',
      storage: createTauriFileStorage(getActiveAccountScope),
      version: 2,
      skipHydration: true,
      migrate: (persistedState) =>
        ({
          ...((persistedState ?? {}) as Partial<FollowingStore>),
          history: [],
        }) as FollowingStore,
    },
  ),
);
