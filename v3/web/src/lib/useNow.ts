import { useState, useSyncExternalStore } from "react";

const TICK_MS = 30_000;
const listeners = new Set<() => void>();
let current = new Date();
let timer: ReturnType<typeof setInterval> | null = null;

const subscribe = (listener: () => void) => {
  if (listeners.size === 0) {
    current = new Date();
    timer = setInterval(() => {
      current = new Date();

      for (const notify of listeners) {
        notify();
      }
    }, TICK_MS);
  }

  listeners.add(listener);

  return () => {
    listeners.delete(listener);

    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
};

const getSnapshot = () => {
  if (timer === null && Date.now() - current.getTime() >= TICK_MS) {
    current = new Date();
  }

  return current;
};

export function useNow() {
  const [initial] = useState(() => new Date());

  return useSyncExternalStore(subscribe, getSnapshot, () => initial);
}
