import {
  Dispatch,
  SetStateAction,
  UIEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';

// 页面切换会卸载组件，用内存记录各页面的临时 UI 状态与滚动位置
const memory = new Map<string, unknown>();
const listeners = new Set<() => void>();
let generation = 0;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(): void {
  listeners.forEach((listener) => listener());
}

function getGeneration(): number {
  return generation;
}

/** 清空页面记忆，并让所有已挂载组件立即回落到初始状态 */
export function clearPageMemory(): void {
  memory.clear();
  generation += 1;
  notify();
}

function resolveInitial<T>(initial: T | (() => T)): T {
  return typeof initial === 'function' ? (initial as () => T)() : initial;
}

export function useRememberedState<T>(
  key: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const stored = useSyncExternalStore(subscribe, () => memory.get(key));
  const value = stored === undefined ? resolveInitial(initial) : (stored as T);
  const valueRef = useRef(value);
  valueRef.current = value;

  // clearPageMemory 之后重新把初始值落回内存，避免函数式 initial 被反复计算
  useEffect(() => {
    if (!memory.has(key)) memory.set(key, value);
  }, [key, value]);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => {
      const updated =
        typeof next === 'function'
          ? (next as (prev: T) => T)(valueRef.current)
          : next;
      memory.set(key, updated);
      notify();
    },
    [key],
  );

  return [value, setValue];
}

export function useScrollRestoration<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const memoryKey = `scroll:${key}`;
  const currentGeneration = useSyncExternalStore(subscribe, getGeneration);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el) {
      el.scrollTop = (memory.get(memoryKey) as number | undefined) ?? 0;
    }
  }, [memoryKey, currentGeneration]);

  const onScroll = (event: UIEvent<T>) => {
    memory.set(memoryKey, event.currentTarget.scrollTop);
  };

  return { ref, onScroll };
}
