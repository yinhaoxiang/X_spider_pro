export const DEFAULT_FOLDER_ID = 'default';
export const DEFAULT_FOLDER_NAME = '默认收藏夹';

export interface FavoriteFolder {
  id: string;
  name: string;
  dir?: string;
  createdAt: number;
}
