export interface FollowingChange {
  at: number; // 变更发生时间戳
  type: 'follow' | 'unfollow';
  id: string;
  screenName: string;
  name: string;
  avatar?: string;
}
