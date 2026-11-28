// The browser's storage throws in private windows and when it's blocked, and isn't there on the server. Reading then
// answers null and writing does nothing.
export const stored = (area: "local" | "session", key: string) => {
  try {
    return window[`${area}Storage`].getItem(key);
  } catch {
    return null;
  }
};

export const store = (area: "local" | "session", key: string, value: string | null) => {
  try {
    if (value === null) {
      window[`${area}Storage`].removeItem(key);
    } else {
      window[`${area}Storage`].setItem(key, value);
    }
  } catch {}
};
