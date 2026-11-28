// A window is what opens and closes: an event's submissions, a topic, a round's voting. Both ends are optional:
// without an opening it hasn't opened, and without a closing it stays open.
export type Window = { opens_at: string | null; closes_at: string | null };

export type WindowState = "not-open" | "open" | "closed";

export const windowState = (window: Window, now = new Date()): WindowState => {
  if (window.closes_at !== null && new Date(window.closes_at) <= now) {
    return "closed";
  }

  if (window.opens_at === null || new Date(window.opens_at) > now) {
    return "not-open";
  }

  return "open";
};

// What "now" does to a window by hand in each state: open it, close it, or take the closing back.
export const windowChange = {
  "not-open": () => ({ opens_at: new Date().toISOString() }),
  open: () => ({ closes_at: new Date().toISOString() }),
  closed: () => ({ closes_at: null }),
} satisfies Record<WindowState, () => Partial<Window>>;

export const windowDot = {
  "not-open": "bg-blue-hour",
  open: "bg-safelight",
  closed: "bg-muted-foreground",
} satisfies Record<WindowState, string>;
