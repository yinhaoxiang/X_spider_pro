// 统计绑定当前账号 Cookie 的长时间操作（关注同步、批量下载），切换账号前需确保它们已停止
let activeOperations = 0;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeAccountGuard(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function beginAccountBoundOperation(): void {
  activeOperations += 1;
  notify();
}

export function endAccountBoundOperation(): void {
  activeOperations = Math.max(0, activeOperations - 1);
  notify();
}

export function hasAccountBoundOperation(): boolean {
  return activeOperations > 0;
}
