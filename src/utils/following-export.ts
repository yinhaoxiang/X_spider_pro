import { dialog, fs } from '@tauri-apps/api';
import dayjs from 'dayjs';
import { FollowingChange } from '../interfaces/FollowingChange';
import { FollowingUser } from '../interfaces/FollowingUser';

function escapeCsvField(value: string | undefined): string {
  const raw = value ?? '';
  // 防止 Excel 把昵称/简介等外部文本当成公式执行
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildCsv(users: FollowingUser[]): string {
  const header = ['昵称', 'X号', '简介', '头像', 'ID'];
  const rows = users.map((user) =>
    [user.name, user.screenName, user.description, user.avatar, user.id]
      .map(escapeCsvField)
      .join(','),
  );
  return `\uFEFF${[header.join(','), ...rows].join('\r\n')}\r\n`;
}

export async function exportFollowingToFile(params: {
  users: FollowingUser[];
  ownerId?: string;
  history?: FollowingChange[];
}): Promise<{ path: string; format: 'csv' | 'json' } | null> {
  const { users, ownerId, history = [] } = params;
  const defaultPath = `关注列表-${dayjs().format('YYYYMMDD')}.csv`;
  const savePath = await dialog.save({
    title: '保存关注列表',
    defaultPath,
    filters: [
      { name: 'CSV 文件', extensions: ['csv'] },
      { name: 'JSON 文件', extensions: ['json'] },
    ],
  });
  if (!savePath) return null;

  const format = savePath.toLowerCase().endsWith('.json') ? 'json' : 'csv';
  const content =
    format === 'json'
      ? JSON.stringify(
          {
            ownerId,
            exportedAt: new Date().toISOString(),
            count: users.length,
            users,
            history,
          },
          null,
          2,
        )
      : buildCsv(users);

  await fs.writeTextFile(savePath, content);
  return { path: savePath, format };
}
