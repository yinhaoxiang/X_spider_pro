import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DownloadFilter } from '../interfaces/DownloadFilter';
import { FavoriteAccount } from '../interfaces/FavoriteAccount';
import {
  DEFAULT_FOLDER_ID,
  DEFAULT_FOLDER_NAME,
  FavoriteFolder,
} from '../interfaces/FavoriteFolder';
import { DownloadUser, TwitterUser } from '../interfaces/TwitterUser';
import {
  SerializedDownloadFilter,
  serializeDownloadFilter,
} from '../utils/download-filter';
import { getActiveAccountScope } from './accounts';
import { createTauriFileStorage } from './persist/tauri-file-storage';

type UserIdentity = Pick<TwitterUser, 'id' | 'screenName'>;
type FavoriteUserInput = DownloadUser & { description?: string };

const createDefaultFolders = (): FavoriteFolder[] => [
  { id: DEFAULT_FOLDER_ID, name: DEFAULT_FOLDER_NAME, createdAt: 0 },
];

function createFolderId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function hasFolderName(
  folders: FavoriteFolder[],
  name: string,
  excludeId?: string,
): boolean {
  const target = name.trim().toLowerCase();
  return folders.some(
    (folder) =>
      folder.id !== excludeId && folder.name.trim().toLowerCase() === target,
  );
}

export function normalizeFolderId(folderId?: string): string {
  return folderId || DEFAULT_FOLDER_ID;
}

function normalizeScreenName(screenName?: string): string {
  return (screenName || '').trim().replace(/^@/, '').toLowerCase();
}

export function matchFavorite(
  favorites: FavoriteAccount[],
  user?: UserIdentity | null,
): FavoriteAccount | undefined {
  if (!user) return undefined;

  const id = user.id?.trim();
  if (id) {
    const byId = favorites.find((favorite) => favorite.id === id);
    if (byId) return byId;
  }

  const screenName = normalizeScreenName(user.screenName);
  if (!screenName) return undefined;

  return favorites.find(
    (favorite) => normalizeScreenName(favorite.screenName) === screenName,
  );
}

function mergeUserIntoFavorite(
  favorite: FavoriteAccount,
  user: FavoriteUserInput,
): FavoriteAccount {
  return {
    ...favorite,
    screenName: user.screenName || favorite.screenName,
    name: user.name || favorite.name,
    avatar: user.avatar || favorite.avatar,
    ...(user.description !== undefined
      ? { description: user.description }
      : {}),
  };
}

export interface FavoritesStore {
  folders: FavoriteFolder[];
  favorites: FavoriteAccount[];
  batchFilter?: SerializedDownloadFilter;
  batchIntervalSec: number;
  addFolder: (name: string) => string | undefined;
  renameFolder: (id: string, name: string) => boolean;
  deleteFolder: (id: string) => void;
  setFolderDir: (id: string, dir?: string) => void;
  moveAccountsToFolder: (
    ids: string[],
    folderId: string,
    presetDirs?: Record<string, string>,
  ) => void;
  addFavorite: (
    user: TwitterUser,
    folderId?: string,
    presetDir?: string,
  ) => void;
  addFavorites: (
    users: FavoriteUserInput[],
    folderId?: string,
    overwrite?: boolean,
  ) => { added: number; skipped: number };
  removeFavorite: (id: string) => void;
  removeFavorites: (ids: string[]) => void;
  setPresetDir: (id: string, dir: string) => void;
  clearPresetDir: (id: string) => void;
  setDownloadFilter: (id: string, filter?: DownloadFilter) => void;
  setBatchFilter: (filter?: DownloadFilter) => void;
  setBatchIntervalSec: (sec: number) => void;
  syncFavoriteUser: (user: TwitterUser) => void;
}

export const DEFAULT_BATCH_INTERVAL_SEC = 5;

export const useFavoritesStore = create(
  persist<FavoritesStore>(
    (set) => ({
      folders: createDefaultFolders(),
      favorites: [],
      batchFilter: undefined,
      batchIntervalSec: DEFAULT_BATCH_INTERVAL_SEC,
      addFolder: (name) => {
        const trimmed = name.trim();
        if (!trimmed) return undefined;
        let createdId: string | undefined;
        set((state) => {
          if (hasFolderName(state.folders, trimmed)) return state;
          createdId = createFolderId();
          return {
            folders: state.folders.concat({
              id: createdId,
              name: trimmed,
              createdAt: Date.now(),
            }),
          };
        });
        return createdId;
      },
      renameFolder: (id, name) => {
        if (id === DEFAULT_FOLDER_ID) return false;
        const trimmed = name.trim();
        if (!trimmed) return false;
        let renamed = false;
        set((state) => {
          if (hasFolderName(state.folders, trimmed, id)) return state;
          renamed = true;
          return {
            folders: state.folders.map((folder) =>
              folder.id === id ? { ...folder, name: trimmed } : folder,
            ),
          };
        });
        return renamed;
      },
      deleteFolder: (id) => {
        if (id === DEFAULT_FOLDER_ID) return;
        set((state) => ({
          folders: state.folders.filter((folder) => folder.id !== id),
          favorites: state.favorites.map((favorite) =>
            normalizeFolderId(favorite.folderId) === id
              ? { ...favorite, folderId: DEFAULT_FOLDER_ID }
              : favorite,
          ),
        }));
      },
      setFolderDir: (id, dir) =>
        set((state) => ({
          folders: state.folders.map((folder) =>
            folder.id === id
              ? { ...folder, dir: dir?.trim() || undefined }
              : folder,
          ),
        })),
      moveAccountsToFolder: (ids, folderId, presetDirs) => {
        const target = ids.length ? ids : [];
        set((state) => {
          const idSet = new Set(target);
          const nextFolderId = state.folders.some(
            (folder) => folder.id === folderId,
          )
            ? folderId
            : DEFAULT_FOLDER_ID;
          return {
            favorites: state.favorites.map((favorite) =>
              idSet.has(favorite.id)
                ? {
                    ...favorite,
                    folderId: nextFolderId,
                    ...(presetDirs?.[favorite.id]
                      ? { presetDir: presetDirs[favorite.id] }
                      : {}),
                  }
                : favorite,
            ),
          };
        });
      },
      addFavorite: (user, folderId, presetDir) => {
        if (!user?.id?.trim()) return;
        set((state) => {
          const existing = matchFavorite(state.favorites, user);
          if (existing) {
            return {
              favorites: state.favorites.map((favorite) =>
                favorite === existing
                  ? {
                      ...mergeUserIntoFavorite(favorite, user),
                      ...(folderId
                        ? { folderId: normalizeFolderId(folderId) }
                        : {}),
                      ...(presetDir ? { presetDir } : {}),
                    }
                  : favorite,
              ),
            };
          }

          return {
            favorites: state.favorites.concat({
              id: user.id,
              screenName: user.screenName,
              name: user.name,
              avatar: user.avatar,
              description: user.description,
              folderId: normalizeFolderId(folderId),
              addedAt: Date.now(),
            }),
          };
        });
      },
      addFavorites: (users, folderId, overwrite = false) => {
        let added = 0;
        let skipped = 0;
        const targetFolderId = normalizeFolderId(folderId);
        set((state) => {
          const next = [...state.favorites];
          for (const user of users) {
            if (!user?.id?.trim()) continue;
            const existing = matchFavorite(next, user);
            if (existing) {
              if (overwrite) {
                const index = next.findIndex((item) => item === existing);
                next[index] = {
                  ...mergeUserIntoFavorite(existing, user),
                  folderId: targetFolderId,
                };
                added += 1;
              } else {
                skipped += 1;
              }
              continue;
            }
            next.push({
              id: user.id,
              screenName: user.screenName,
              name: user.name,
              avatar: user.avatar || '',
              description: user.description,
              folderId: targetFolderId,
              addedAt: Date.now(),
            });
            added += 1;
          }
          return { favorites: next };
        });
        return { added, skipped };
      },
      removeFavorite: (id) =>
        set((state) => ({
          favorites: state.favorites.filter((favorite) => favorite.id !== id),
        })),
      removeFavorites: (ids) =>
        set((state) => {
          const idSet = new Set(ids);
          return {
            favorites: state.favorites.filter(
              (favorite) => !idSet.has(favorite.id),
            ),
          };
        }),
      setPresetDir: (id, dir) =>
        set((state) => ({
          favorites: state.favorites.map((favorite) =>
            favorite.id === id ? { ...favorite, presetDir: dir } : favorite,
          ),
        })),
      clearPresetDir: (id) =>
        set((state) => ({
          favorites: state.favorites.map((favorite) =>
            favorite.id === id
              ? { ...favorite, presetDir: undefined }
              : favorite,
          ),
        })),
      setDownloadFilter: (id, filter) =>
        set((state) => ({
          favorites: state.favorites.map((favorite) =>
            favorite.id === id
              ? {
                  ...favorite,
                  downloadFilter: serializeDownloadFilter(filter),
                }
              : favorite,
          ),
        })),
      setBatchFilter: (filter) =>
        set({ batchFilter: serializeDownloadFilter(filter) }),
      setBatchIntervalSec: (sec) =>
        set({ batchIntervalSec: Math.max(0, Math.min(60, Math.round(sec))) }),
      syncFavoriteUser: (user) => {
        if (!user?.id?.trim()) return;
        set((state) => {
          const existing = matchFavorite(state.favorites, user);
          if (!existing) return state;
          return {
            favorites: state.favorites.map((favorite) =>
              favorite === existing
                ? mergeUserIntoFavorite(favorite, user)
                : favorite,
            ),
          };
        });
      },
    }),
    {
      name: 'favorites',
      storage: createTauriFileStorage(getActiveAccountScope),
      version: 4,
      skipHydration: true,
      migrate: (persistedState) => {
        const state = (persistedState ?? {}) as Partial<FavoritesStore>;
        const folders = (
          Array.isArray(state.folders) ? state.folders : []
        ).filter(
          (folder): folder is FavoriteFolder =>
            !!folder &&
            typeof folder === 'object' &&
            typeof folder.id === 'string' &&
            typeof folder.name === 'string',
        );
        const safeFolders = folders.some(
          (folder) => folder.id === DEFAULT_FOLDER_ID,
        )
          ? folders
          : createDefaultFolders().concat(folders);
        const validFolderIds = new Set(safeFolders.map((folder) => folder.id));
        const safeFavorites = (
          Array.isArray(state.favorites) ? state.favorites : []
        ).map((favorite) =>
          favorite &&
          favorite.folderId &&
          !validFolderIds.has(favorite.folderId)
            ? { ...favorite, folderId: DEFAULT_FOLDER_ID }
            : favorite,
        );
        return {
          ...state,
          folders: safeFolders,
          favorites: safeFavorites,
        } as FavoritesStore;
      },
    },
  ),
);
