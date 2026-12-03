import { useCallback, useSyncExternalStore } from "react";

// Returns null during SSR and initial hydration so callers can avoid flashing the wrong viewport layout.
export function useMediaQuery(query: string): boolean | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = window.matchMedia(query);

      list.addEventListener("change", onChange);

      return () => list.removeEventListener("change", onChange);
    },
    [query],
  );

  const getSnapshot = useCallback(() => window.matchMedia(query).matches, [query]);

  return useSyncExternalStore<boolean | null>(subscribe, getSnapshot, () => null);
}
