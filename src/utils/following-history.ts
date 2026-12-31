import { FollowingChange } from '../interfaces/FollowingChange';
import { FollowingUser } from '../interfaces/FollowingUser';

/** 纯本地比对两次关注列表快照，返回新增/取关记录（新在前） */
export function computeFollowingChanges(
  before: FollowingUser[],
  after: FollowingUser[],
  at = Date.now(),
): FollowingChange[] {
  const beforeMap = new Map(before.map((user) => [user.id, user]));
  const afterMap = new Map(after.map((user) => [user.id, user]));
  const changes: FollowingChange[] = [];

  for (const [id, user] of afterMap) {
    if (beforeMap.has(id)) continue;
    changes.push({
      at,
      type: 'follow',
      id,
      screenName: user.screenName,
      name: user.name,
      avatar: user.avatar,
    });
  }
  for (const [id, user] of beforeMap) {
    if (afterMap.has(id)) continue;
    changes.push({
      at,
      type: 'unfollow',
      id,
      screenName: user.screenName,
      name: user.name,
      avatar: user.avatar,
    });
  }
  return changes;
}
