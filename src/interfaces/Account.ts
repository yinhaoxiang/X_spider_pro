export interface XAccount {
  /** X 账号数字 ID，作为账号唯一键与数据目录名 */
  id: string;
  screenName: string;
  avatar?: string;
  cookieString: string;
  addedAt: number;
}
