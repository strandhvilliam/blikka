import { useSyncExternalStore } from "react";

// Nothing to subscribe to: the value is read again on every render.
const noSubscription = () => () => {};

// A value only the browser knows, such as the page's origin or what's in storage. It reads as onServer while
// rendering on the server and hydrating, and as the real thing after.
export function useBrowserValue<T, S>(read: () => T, onServer: S) {
  return useSyncExternalStore<T | S>(noSubscription, read, () => onServer);
}
