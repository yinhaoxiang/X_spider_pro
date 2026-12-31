import {
  Dispatch,
  SetStateAction,
  UIEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

// 页面切换会卸载组件，用内存记录各页面的临时 UI 状态与滚动位置
const memory = new Map<string, unknown>();

export function useRememberedState<T>(
  key: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() =>
    memory.has(key)
      ? (memory.get(key) as T)
      : typeof initial === 'function'
        ? (initial as () => T)()
        : initial,
  );

  useEffect(() => {
    memory.set(key, value);
  }, [key, value]);

  return [value, setValue];
}

export function useScrollRestoration<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const memoryKey = `scroll:${key}`;

  useLayoutEffect(() => {
    const el = ref.current;
    if (el) {
      el.scrollTop = (memory.get(memoryKey) as number | undefined) ?? 0;
    }
  }, [memoryKey]);

  const onScroll = (event: UIEvent<T>) => {
    memory.set(memoryKey, event.currentTarget.scrollTop);
  };

  return { ref, onScroll };
}
