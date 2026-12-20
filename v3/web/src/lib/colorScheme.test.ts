import { afterEach, describe, expect, it } from "bun:test";
import { Window } from "happy-dom";
import { SURFACE_THEME_COLORS, syncThemeColor } from "./colorScheme.ts";

let cleanupDom: (() => void) | undefined;

const installDom = () => {
  const win = new Window({ url: "http://localhost/" });

  const previous = {
    document: globalThis.document,
    window: globalThis.window,
  };

  Object.assign(globalThis, {
    document: win.document,
    window: win,
  });

  cleanupDom = () => {
    Object.assign(globalThis, previous);
    win.close();
  };

  return win.document;
};

afterEach(() => {
  cleanupDom?.();
  cleanupDom = undefined;
});

describe("syncThemeColor", () => {
  it("replaces theme-color meta nodes when surface changes so WebKit repaints chrome", () => {
    const doc = installDom();

    doc.head.innerHTML =
      '<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f0f0f0">' +
      '<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#2a2926">';

    const before = Array.from(doc.head.querySelectorAll('meta[name="theme-color"]'));

    syncThemeColor({ surface: "muted" });

    // Unchanged values keep existing DOM nodes untouched.
    const unchanged = Array.from(doc.head.querySelectorAll('meta[name="theme-color"]'));

    expect(unchanged[0]).toBe(before[0]);
    expect(unchanged[1]).toBe(before[1]);

    syncThemeColor({ surface: "default" });

    const after = Array.from(doc.head.querySelectorAll('meta[name="theme-color"]'));

    expect(after).toHaveLength(2);
    expect(after[0]).not.toBe(before[0]);
    expect(after[1]).not.toBe(before[1]);
    expect(after[0]?.getAttribute("media")).toBe("(prefers-color-scheme: light)");
    expect(after[0]?.getAttribute("content")).toBe(SURFACE_THEME_COLORS.default.light);
    expect(after[1]?.getAttribute("media")).toBe("(prefers-color-scheme: dark)");
    expect(after[1]?.getAttribute("content")).toBe(SURFACE_THEME_COLORS.default.dark);
  });

  it("forces both light and dark tags when a manual color scheme override is active", () => {
    const doc = installDom();

    syncThemeColor({ surface: "muted", scheme: "dark" });

    const tags = Array.from(doc.head.querySelectorAll('meta[name="theme-color"]'));

    expect(tags.map((tag) => tag.getAttribute("content"))).toEqual([
      SURFACE_THEME_COLORS.muted.dark,
      SURFACE_THEME_COLORS.muted.dark,
    ]);
  });
});
