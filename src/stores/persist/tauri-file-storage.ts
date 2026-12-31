import { fs, path } from '@tauri-apps/api';
import { PersistStorage } from 'zustand/middleware';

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

async function resolveFilePath(name: string): Promise<string> {
  return await path
    .appDataDir()
    .then(async (configDir) => await path.join(configDir, `${name}.json`));
}

export function createTauriFileStorage<T>(): PersistStorage<T> | undefined {
  return {
    async getItem(name) {
      const filePath = await resolveFilePath(name);
      if (!(await fs.exists(filePath))) {
        return null;
      }

      return await getJsonFile(filePath);
    },
    async removeItem(name) {
      await enqueueStorageTask(async () => {
        const filePath = await resolveFilePath(name);
        if (!(await fs.exists(filePath))) {
          return;
        }

        await fs.removeFile(filePath);
      });
    },
    async setItem(name, value) {
      await enqueueStorageTask(async () => {
        const filePath = await resolveFilePath(name);
        await writeJsonFile(filePath, value);
      });
    },
  };
}
