import { FollowingChange } from './FollowingChange';
import { FollowingUser } from './FollowingUser';

export interface FollowingCache {
  ownerId?: string; // 当前登录账号数字 ID，用于换号时作废旧缓存
  queryId?: string; // 最近可用的 Following queryId
  users: FollowingUser[]; // 按接口返回顺序（通常是最新关注在前）
  fetchedAt?: number; // 最近一次成功读取时间戳
  lastCheckAt?: number; // 最近一次「检查更新」时间戳
  resumeCursor?: string | null; // 「完整校验」中断时的断点游标
  history?: FollowingChange[]; // 本地快照比对得到的关注变更记录
}
