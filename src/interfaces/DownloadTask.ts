import { AriaStatus } from '../utils/aria2';
import { TwitterMedia } from './TwitterMedia';
import { TwitterPost } from './TwitterPost';
import { DownloadUser } from './TwitterUser';

export interface DownloadTask {
  gid: string;
  post: TwitterPost;
  media: TwitterMedia;
  user?: DownloadUser;
  fileName: string;
  dir: string;
  totalSize: number;
  completeSize: number;
  status: AriaStatus;
  error?: string;
  updatedAt: number;
  downloadUrl: string;
  ariaRetryCountRemains: number;
}
