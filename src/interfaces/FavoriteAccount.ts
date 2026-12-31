import { SerializedDownloadFilter } from '../utils/download-filter';

export interface FavoriteAccount {
  id: string;
  screenName: string;
  name: string;
  avatar: string;
  description?: string;
  folderId?: string;
  presetDir?: string;
  downloadFilter?: SerializedDownloadFilter;
  addedAt: number;
}
