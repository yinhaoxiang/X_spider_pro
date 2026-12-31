import { Child, Command } from '@tauri-apps/api/shell';
import { EventEmitter } from './event';
import * as R from 'ramda';

export enum AriaStatus {
  Waiting = 'waiting',
  Active = 'active',
  Paused = 'paused',
  Error = 'error',
  Complete = 'complete',
  Removed = 'removed',
}

export type AriaResult = any;
export interface AriaTask {
  gid: AriaGid;
  status: AriaStatus;
  [key: string]: any;
}

export type AriaGid = string;

class Aria2 {
  #ready = false;
  get ready() {
    return this.#ready;
  }
  #secret = crypto.randomUUID();
  #port = 6801;
  #ws?: WebSocket;
  #command?: Command;
  #child?: Child;
  #invokeId = 0;
  #globalOptions: Record<string, string> = {};
  #callbackMap = new Map<number, (data: any) => void>();

  get #tokenParam() {
    return `token:${this.#secret}`;
  }

  #onBeforeUnload = this.#_onBeforeUnload.bind(this);
  #onStderr = this.#_onStderr.bind(this);
  #onWsMessage = this.#_onWsMessage.bind(this);

  onReady = new EventEmitter();
  onDownloadStart = new EventEmitter<string>();
  onDownloadPause = new EventEmitter<string>();
  onDownloadStop = new EventEmitter<string>();
  onDownloadComplete = new EventEmitter<string>();
  onDownloadError = new EventEmitter<string>();
  #log?: ICategoriedLogger;

  async bootstrap() {
    if (this.#ready) throw new Error('Aria2 is already ready');

    this.#log = log.category('ARIA');

    // 残留的 aria2c 进程可能占用 RPC 端口，此时会连到别人的实例导致所有调用
    // 返回 Unauthorized；逐个端口尝试并用本实例的 secret 验证归属。
    for (let attempt = 0; attempt < 8; attempt++) {
      const port = 6801 + attempt;
      try {
        await this.#startInstance(port);
        await this.invoke('aria2.getVersion');
        return;
      } catch (err) {
        this.#log?.warn(`Aria2 port ${port} 不可用`, err);
        await this.#stopInstance();
      }
    }
    throw new Error('启动 Aria 失败：RPC 端口均被其它实例占用');
  }

  async #startInstance(port: number) {
    /**
     * 启动 Aria2c 子进程
     */
    this.#port = port;
    const args = [
      '--enable-rpc',
      '--rpc-secret',
      this.#secret,
      '--rpc-listen-port',
      this.#port.toString(),
    ];
    this.#command = Command.sidecar('binaries/aria2c', args);
    this.#log?.info('Spawn with args:', args);
    this.#child = await this.#command.spawn();
    this.#log?.info('Wait for listening...');
    await new Promise((resolve, reject) => {
      const onStdout = (message: string) => {
        if (
          !this.ready &&
          message.includes('IPv4 RPC: listening on TCP port')
        ) {
          this.#log?.info('Child process launched');
          this.#command!.stdout.removeListener('data', onStdout);
          this.#command!.stdout.removeListener('data', onStderr);
          resolve(null);
        }
      };
      const onStderr = (message: string) => {
        this.#command!.stdout.removeListener('data', onStdout);
        this.#command!.stdout.removeListener('data', onStderr);
        reject(new Error(message));
      };
      this.#command!.stdout.on('data', onStdout);
      this.#command!.stderr.on('data', onStderr);
    });

    /**
     * 连接 Websocket
     */
    this.#log?.info('Connecting websocket...');
    this.#ws = new WebSocket(`ws://127.0.0.1:${this.#port}/jsonrpc`);
    await new Promise((resolve, reject) => {
      const onError = (ev: any) => {
        this.#log?.error('Failed to connect websocket', ev);
        reject(new Error('Failed to connect websocket'));
      };
      this.#ws!.addEventListener(
        'open',
        () => {
          this.#log?.info('Websocket connected');
          this.#ready = true;
          this.#ws!.removeEventListener('error', onError);
          resolve(null);
        },
        { once: true },
      );
      this.#ws!.addEventListener('error', onError, { once: true });
    });

    /**
     * 绑定一些事件
     */
    window.addEventListener('beforeunload', this.#onBeforeUnload);
    this.#command.stderr.on('data', this.#onStderr);
    this.#ws.addEventListener('message', this.#onWsMessage);
  }

  async #stopInstance() {
    window.removeEventListener('beforeunload', this.#onBeforeUnload);
    if (this.#ws) {
      this.#ws.removeEventListener('message', this.#onWsMessage);
      this.#ws.close();
      this.#ws = undefined;
    }
    if (this.#command) {
      this.#command.stderr.removeListener('data', this.#onStderr);
      this.#command = undefined;
    }
    if (this.#child) {
      try {
        await this.#child.kill();
      } catch (err) {
        this.#log?.warn('Kill aria2c failed', err);
      }
      this.#child = undefined;
    }
    this.#ready = false;
  }

  #_onBeforeUnload() {
    this.#log?.info('Window before unload');
    this.#ws!.close();
    this.#child!.kill();
  }

  #_onStderr(message: string) {
    this.#log?.error('Stderr', message);
  }

  async #_onWsMessage(ev: MessageEvent) {
    let data: any;

    try {
      data = JSON.parse(ev.data);
    } catch (err) {
      this.#log?.error('Parse json error:', ev.data, err);
      return;
    }

    this.#log?.info('Ws received:', data);

    if (data.id) {
      const id = Number(data.id);
      const fn = this.#callbackMap.get(id);
      if (fn) {
        fn(data);
        this.#callbackMap.delete(id);
      } else {
        this.#log?.warn(`Callback ${id} is not exists`);
      }
    } else if (data.method) {
      // Event
      const gid: string = data.params[0].gid;
      await this.#onAriaEvent(data.method, gid);
    } else {
      this.#log?.warn('Unknown message:', ev.data);
    }
  }

  async #onAriaEvent(method: string, gid: string) {
    this.#log?.info(`Received event method=${method} gid=${gid}`);
    switch (method) {
      case 'aria2.onDownloadStart':
        this.onDownloadStart.emit(gid);
        break;
      case 'aria2.onDownloadPause':
        this.onDownloadPause.emit(gid);
        break;
      case 'aria2.onDownloadStop':
        this.onDownloadStop.emit(gid);
        break;
      case 'aria2.onDownloadComplete':
        this.onDownloadComplete.emit(gid);
        break;
      case 'aria2.onDownloadError':
        this.onDownloadError.emit(gid);
        break;
      default:
        this.#log?.warn('Unknown event:', method);
        break;
    }
  }

  async #updateGlobalOptions(options: Record<string, string>) {
    this.#globalOptions = options;
    this.#log?.info('Update global options:', this.#globalOptions);
    await this.invoke('aria2.changeGlobalOption', this.#globalOptions);
  }

  ensureReady() {
    if (!this.ready) throw new Error('Aria2 is not ready yet');
  }

  async updateProxy(proxyUrl: string) {
    this.#log?.info('Update proxy url:', proxyUrl);
    await this.#updateGlobalOptions({
      ...this.#globalOptions,
      'all-proxy': proxyUrl,
    });
  }

  async #invoke(
    method: string,
    params: any[],
  ): Promise<AriaResult | AriaResult[]> {
    this.ensureReady();
    return new Promise((resolve, reject) => {
      const id = this.#invokeId++;
      const payload = {
        jsonrpc: '2.0',
        id: id.toString(),
        method,
        params,
      };
      this.#log?.info(`Call ${method} id=${id}`, payload);
      this.#ws!.send(JSON.stringify(payload));

      const timer = setTimeout(() => {
        this.#callbackMap.delete(id);
        reject(new Error(`Aria2 调用 ${method} 超时`));
      }, 10000);

      this.#callbackMap.set(id, (data: any) => {
        clearTimeout(timer);
        if (data.error) {
          const err = new Error(
            `Aria2 调用 ${method} 失败：${data.error.message}`,
          );
          this.#log?.error(
            `Return ${method} id=${id} error=`,
            data.error,
            'params=',
            params,
          );
          reject(err);
          return;
        }
        this.#log?.info(`Return ${method} id=${id}`, data.result);
        resolve(data.result);
      });
    });
  }

  async invoke(method: string, ...args: any[]): Promise<AriaResult> {
    return this.#invoke(method, [this.#tokenParam, ...args]);
  }

  async batchInvoke(
    payload: { methodName: string; params: any[] }[],
  ): Promise<AriaResult[]> {
    return (await this.#invoke('system.multicall', [
      payload.map((item) => ({
        methodName: item.methodName,
        params: [this.#tokenParam, ...item.params],
      })),
    ])) as AriaResult[];
  }

  async tellStatus(gid: AriaGid): Promise<AriaTask>;
  async tellStatus(gid: AriaGid[]): Promise<Record<AriaGid, AriaTask>>;
  async tellStatus(gid: AriaGid | AriaGid[]) {
    if (!Array.isArray(gid)) return this.invoke('aria2.tellStatus', gid);

    const results = await aria2.batchInvoke(
      gid.map((id) => ({
        methodName: 'aria2.tellStatus',
        params: [id],
      })),
    );

    const resultMap = R.pipe(
      R.flatten,
      // multicall 中的 fault 条目没有 gid，不能作为状态结果
      R.filter((r: any) => !!r && typeof r.gid === 'string'),
      R.map<any, [string, any]>((r: AriaTask) => [r.gid, r]),
      R.fromPairs,
    )(results);

    return resultMap;
  }
}

export const aria2 = new Aria2();
