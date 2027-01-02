import { fs, path } from '@tauri-apps/api';
import { PersistStorage } from 'zustand/middleware';

/** 账号数据目录作用域，例如 `accounts/12345`；null 表示全局根目录 */
export type StorageScope = string | null;

/** 目录名只保留安全字符，避免 Cookie 里的 twid 含 `..`/`/`/非法字符时越界或写盘失败 */
export function accountScope(ownerId: string): StorageScope {
  const safe = ownerId.replace(/[^A-Za-z0-9_-]/g, '_');
  return `accounts/${safe || 'unknown'}`;
}

// 所有配置写操作串行执行，避免备份/恢复与未完成的异步 persist 写互相覆盖
let storageQueue: Promise<void> = Promise.resolve();

export function enqueueStorageTask<T>(task: () => Promise<T>): Promise<T> {
  const previous = storageQueue;
  let release!: () => void;
  storageQueue = new Promise<void>((resolve) => {
    release = resolve;
  });
  return previous.then(async () => {
    try {
      return await task();
    } finally {
      release();
    }
  });
}

/** 等待此前所有已排队的读写任务完成 */
export function waitForStorageQueue(): Promise<void> {
  return enqueueStorageTask(() => Promise.resolve());
}

async function writeJsonFile<T = any>(filePath: string, value: T) {
  const dir = await path.dirname(filePath);
  if (!(await fs.exists(dir))) {
    await fs.createDir(dir, {
      recursive: true,
    });
  }
  await fs.writeTextFile(filePath, JSON.stringify(value, undefined, 2));
}

async function getJsonFile(filePath: string): Promise<any | null> {
  if (!(await fs.exists(filePath))) {
    return null;
  }

  const text = await fs.readTextFile(filePath);
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function resolveConfigPath(
  name: string,
  scope?: StorageScope,
): Promise<string> {
  const configDir = await path.appDataDir();
  return scope
    ? path.join(configDir, scope, `${name}.json`)
    : path.join(configDir, `${name}.json`);
}

export function readConfigJson(
  name: string,
  scope?: StorageScope,
): Promise<any | null> {
  return enqueueStorageTask(async () => {
    const filePath = await resolveConfigPath(name, scope);
    return getJsonFile(filePath);
  });
}

export function writeConfigJson(
  name: string,
  value: any,
  scope?: StorageScope,
): Promise<void> {
  return enqueueStorageTask(async () => {
    const filePath = await resolveConfigPath(name, scope);
    await writeJsonFile(filePath, value);
  });
}

export function moveConfigFile(
  name: string,
  fromScope: StorageScope,
  toScope: StorageScope,
): Promise<void> {
  return enqueueStorageTask(async () => {
    const source = await resolveConfigPath(name, fromScope);
    if (!(await fs.exists(source))) return;
    const target = await resolveConfigPath(name, toScope);
    const dir = await path.dirname(target);
    if (!(await fs.exists(dir))) {
      await fs.createDir(dir, { recursive: true });
    }
    await fs.renameFile(source, target);
  });
}

export function removeConfigDir(scope: StorageScope): Promise<void> {
  if (!scope) return Promise.resolve();
  return enqueueStorageTask(async () => {
    const dir = await path.join(await path.appDataDir(), scope);
    if (await fs.exists(dir)) {
      await fs.removeDir(dir, { recursive: true });
    }
  });
}

export function createTauriFileStorage<T>(
  getScope?: () => StorageScope,
): PersistStorage<T> | undefined {
  return {
    async getItem(name) {
      return readConfigJson(name, getScope?.() ?? null);
    },
    async removeItem(name) {
      await enqueueStorageTask(async () => {
        const filePath = await resolveConfigPath(name, getScope?.() ?? null);
        if (!(await fs.exists(filePath))) {
          return;
        }

        await fs.removeFile(filePath);
      });
    },
    async setItem(name, value) {
      await enqueueStorageTask(async () => {
        const filePath = await resolveConfigPath(name, getScope?.() ?? null);
        await writeJsonFile(filePath, value);
      });
    },
  };
}
