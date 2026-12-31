import { Dayjs } from 'dayjs';

export interface TwitterUser {
  screenName: string;
  avatar: string;
  name: string;
  id: string;
  description?: string;
  mediaCount?: number;
  registerTime: Dayjs;
}

/** 下载流程实际需要的用户字段，收藏账号可直接传入，无需伪造 registerTime */
export type DownloadUser = Pick<
  TwitterUser,
  'id' | 'screenName' | 'name' | 'avatar'
>;
