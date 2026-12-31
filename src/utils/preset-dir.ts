import { fs, path } from '@tauri-apps/api';
import { notification as antNotification } from 'antd';
import { FavoriteAccount } from '../interfaces/FavoriteAccount';
import { FavoriteFolder } from '../interfaces/FavoriteFolder';
import { TwitterUser } from '../interfaces/TwitterUser';
import {
  matchFavorite,
  normalizeFolderId,
  useFavoritesStore,
} from '../stores/favorites';

const INVALID_FOLDER_CHARS = /[\\/:*?"<>|]/g;

export function sanitizeFolderPart(value: string): string {
  return value.trim().replace(INVALID_FOLDER_CHARS, '_').replace(/\s+/g, ' ');
}

function buildFavoriteFolderName(
  favorite: Pick<FavoriteAccount, 'name' | 'screenName'>,
): string | undefined {
  const nickname = sanitizeFolderPart(
    favorite.name || favorite.screenName || '',
  );
  const screenName = sanitizeFolderPart(
    (favorite.screenName || '').replace(/^@/, ''),
  );
  if (!nickname || !screenName) return undefined;
  return `${nickname}（${screenName}）`;
}

/** 生成「昵称（X号）」格式的收藏账号专属文件夹路径（位于指定父目录下） */
export async function buildFavoriteFolderPath(
  saveDirBase: string,
  favorite: Pick<FavoriteAccount, 'name' | 'screenName'>,
): Promise<string | undefined> {
  const folderName = buildFavoriteFolderName(favorite);
  if (!saveDirBase || !folderName) return undefined;
  return await path.join(saveDirBase, folderName);
}

/** 生成收藏夹专属文件夹路径（位于全局保存路径下） */
export async function buildFolderDirPath(
  saveDirBase: string,
  folderName: string,
): Promise<string | undefined> {
  const safeName = sanitizeFolderPart(folderName);
  if (!saveDirBase || !safeName) return undefined;
  return await path.join(saveDirBase, safeName);
}

const warnedInvalidDirs = new Set<string>();

function warnInvalidDir(dir: string, message: string) {
  if (warnedInvalidDirs.has(dir)) return;
  warnedInvalidDirs.add(dir);
  antNotification.warning({ message, description: dir });
}

export async function isExistingDirectory(dir?: string): Promise<boolean> {
  if (!dir) return false;
  try {
    if (!(await fs.exists(dir))) return false;
    await fs.readDir(dir);
    return true;
  } catch {
    return false;
  }
}

/** 在指定父目录下查找属于该账号的「昵称（X号）」目录：优先当前昵称精确匹配，其次按 X号 后缀匹配 */
export async function findAccountDirUnder(
  baseDir: string,
  favorite: Pick<FavoriteAccount, 'name' | 'screenName'>,
): Promise<string | undefined> {
  if (!baseDir || !(await isExistingDirectory(baseDir))) return undefined;
  const screenName = sanitizeFolderPart(
    (favorite.screenName || '').replace(/^@/, ''),
  );
  if (!screenName) return undefined;
  const suffix = `（${screenName}）`.toLowerCase();
  const exactName = buildFavoriteFolderName(favorite);

  const entries = await fs.readDir(baseDir);
  const candidates: string[] = [];
  for (const entry of entries) {
    const name = entry.name ?? (await path.basename(entry.path));
    if (!name.toLowerCase().endsWith(suffix)) continue;
    const dir = await path.join(baseDir, name);
    if (!(await isExistingDirectory(dir))) continue;
    if (exactName && name === exactName) return dir;
    candidates.push(dir);
  }
  candidates.sort();
  return candidates[0];
}

/** 查找已存在的「收藏夹目录/昵称（X号）」账号文件夹，优先当前收藏夹，再其它收藏夹 */
async function findExistingAccountDir(
  favorite: Pick<FavoriteAccount, 'name' | 'screenName'>,
  folderId: string,
  folders: FavoriteFolder[],
): Promise<{ dir: string; folder: FavoriteFolder } | undefined> {
  const currentFolderId = normalizeFolderId(folderId);
  const ordered = [
    ...folders.filter((item) => item.id === currentFolderId),
    ...folders.filter((item) => item.id !== currentFolderId),
  ];
  for (const item of ordered) {
    if (!item.dir) continue;
    const dir = await findAccountDirUnder(item.dir, favorite);
    if (dir) return { dir, folder: item };
  }
  return undefined;
}

export interface EffectiveDirInfo {
  dir: string;
  source: 'preset' | 'folder' | 'global';
  folderName?: string;
  /** 实际文件夹仍在旧收藏夹目录（选择了「仅更改归属」未迁移文件） */
  unmigrated?: boolean;
}

/** 计算收藏账号实际生效的下载根目录及其来源（供界面展示） */
export async function resolveEffectiveDir(
  favorite: FavoriteAccount,
  folders: FavoriteFolder[],
  fallback: string,
): Promise<EffectiveDirInfo> {
  if (favorite.presetDir && (await isExistingDirectory(favorite.presetDir))) {
    return { dir: favorite.presetDir, source: 'preset' };
  }

  const existing = await findExistingAccountDir(
    favorite,
    favorite.folderId || '',
    folders,
  );
  if (existing) {
    return {
      dir: existing.dir,
      source: 'folder',
      folderName: existing.folder.name,
      unmigrated: existing.folder.id !== normalizeFolderId(favorite.folderId),
    };
  }

  return { dir: fallback, source: 'global' };
}

export async function resolveSaveDirBase(
  user: Pick<TwitterUser, 'id' | 'screenName'> | undefined,
  fallback: string,
): Promise<string> {
  const state = useFavoritesStore.getState();
  const favorite = matchFavorite(state.favorites, user);
  if (!favorite) return fallback;

  const presetDir = favorite.presetDir;
  if (presetDir) {
    if (await isExistingDirectory(presetDir)) return presetDir;
    warnInvalidDir(presetDir, '预设目录不可用，已改用收藏夹/全局保存路径');
  }

  // 优先复用已存在的账号文件夹：换收藏夹时选「仅更改归属」未迁移文件，
  // 后续下载仍应继续写入原目录，而不是在新收藏夹下另建文件夹。
  const existing = await findExistingAccountDir(
    favorite,
    favorite.folderId || '',
    state.folders,
  );
  if (existing) return existing.dir;

  const folder = state.folders.find(
    (item) => item.id === normalizeFolderId(favorite.folderId),
  );
  const folderDir = folder?.dir;
  const folderName = buildFavoriteFolderName(favorite);
  if (folderName && folderDir && (await isExistingDirectory(folderDir))) {
    const accountDir = await path.join(folderDir, folderName);
    try {
      await fs.createDir(accountDir, { recursive: true });
      return accountDir;
    } catch (err) {
      log.error(err);
      warnInvalidDir(accountDir, '收藏夹账号目录创建失败，已改用全局保存路径');
    }
  } else if (folderDir) {
    warnInvalidDir(folderDir, '收藏夹目录不可用，已改用全局保存路径');
  }

  return fallback;
}
