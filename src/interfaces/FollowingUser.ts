export interface FollowingUser {
  id: string; // rest_id，主键
  screenName: string; // X 号（不带 @）
  name: string; // 昵称
  description?: string; // 简介
  avatar?: string; // 头像 URL
}
