import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as UiSchema from "effect/ui/UiSchema";
import { store, stored } from "./storage.ts";

export const ColorScheme = Schema.Literals(["system", "light", "dark"]);

export type ColorScheme = typeof ColorScheme.Type;

export type Surface = "default" | "muted";

export const SURFACE_THEME_COLORS: Readonly<Record<Surface, { readonly light: string; readonly dark: string }>> = {
  default: { light: "#fafafa", dark: "#0f0f0e" },
  muted: { light: "#f0f0f0", dark: "#2a2926" },
};

const STORAGE_KEY = "blikka-color-scheme";

const isColorScheme = (value: string | null): value is ColorScheme =>
  value === "system" || value === "light" || value === "dark";

export const readColorScheme = (): ColorScheme => {
  const saved = stored("local", STORAGE_KEY);

  return isColorScheme(saved) ? saved : "system";
};

const LIGHT_MEDIA = "(prefers-color-scheme: light)";
const DARK_MEDIA = "(prefers-color-scheme: dark)";

const makeThemeColorMeta = (media: string, content: string): HTMLMetaElement => {
  const tag = document.createElement("meta");

  tag.name = "theme-color";
  tag.setAttribute("media", media);
  tag.content = content;

  return tag;
};

export const syncThemeColor = (options?: {
  readonly scheme?: ColorScheme | undefined;
  readonly surface?: Surface | undefined;
}) => {
  if (typeof document === "undefined") {
    return;
  }

  const root = document.documentElement;
  const surface: Surface = options?.surface ?? (root.dataset.surface === "muted" ? "muted" : "default");
  const rawScheme = root.dataset.colorScheme ?? null;
  const scheme: ColorScheme = options?.scheme ?? (isColorScheme(rawScheme) ? rawScheme : "system");
  const colors = SURFACE_THEME_COLORS[surface];
  const nextLight = scheme === "dark" ? colors.dark : colors.light;
  const nextDark = scheme === "light" ? colors.light : colors.dark;

  const existing = Array.from(document.head.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
  const lightMeta = existing.find((tag) => tag.getAttribute("media") === LIGHT_MEDIA);
  const darkMeta = existing.find((tag) => tag.getAttribute("media") === DARK_MEDIA);

  if (existing.length === 2 && lightMeta?.content === nextLight && darkMeta?.content === nextDark) {
    return;
  }

  // WebKit caches evaluated <meta name="theme-color"> descriptors when media queries are present and ignores
  // in-place `.content` mutations during SPA navigation; replacing the nodes forces Safari to repaint the bars.
  for (const tag of existing) {
    tag.remove();
  }

  document.head.appendChild(makeThemeColorMeta(LIGHT_MEDIA, nextLight));
  document.head.appendChild(makeThemeColorMeta(DARK_MEDIA, nextDark));
};

export const applyColorScheme = (scheme: ColorScheme) => {
  if (typeof document === "undefined") {
    return;
  }

  const root = document.documentElement;

  if (scheme === "system") {
    delete root.dataset.colorScheme;
  } else {
    root.dataset.colorScheme = scheme;
  }

  syncThemeColor({ scheme });
};

export const persistColorScheme = (scheme: ColorScheme) => {
  store("local", STORAGE_KEY, scheme);
  applyColorScheme(scheme);
};

export const ColorSchemeMessage = UiSchema.TaggedEnum({
  SetScheme: { scheme: ColorScheme },
  HydratedScheme: { scheme: ColorScheme },
});

export const ColorSchemeShared = Component.sharedKey({
  name: "ColorScheme",
  schema: ColorScheme,
  message: ColorSchemeMessage,
  receives: ["SetScheme"],
});
