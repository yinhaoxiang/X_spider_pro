import { DownloadFilter } from './DownloadFilter';
import { DownloadUser } from './TwitterUser';

export interface CreationTask {
  id: string;
  user: DownloadUser;
  filter: DownloadFilter;
  status: 'waiting' | 'active';
  completeCount: number;
  skipCount: number;
}
