import * as Atom from "effect/reactivity/Atom";
import * as Schema from "effect/Schema";
import * as UiAtom from "effect/ui/UiAtom";
import { store, stored } from "./storage.ts";

export const ColorScheme = Schema.Literals(["system", "light", "dark"]);

export type ColorScheme = typeof ColorScheme.Type;

const STORAGE_KEY = "blikka-color-scheme";

const isColorScheme = (value: string | null): value is ColorScheme =>
  value === "system" || value === "light" || value === "dark";

export const readColorScheme = (): ColorScheme => {
  const saved = stored("local", STORAGE_KEY);

  return isColorScheme(saved) ? saved : "system";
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
};

export const persistColorScheme = (scheme: ColorScheme) => {
  store("local", STORAGE_KEY, scheme);
  applyColorScheme(scheme);
};

export const colorSchemeAtom = Atom.make<ColorScheme>("system").pipe(Atom.keepAlive);

export const ColorSchemeShared = UiAtom.share(colorSchemeAtom, {
  name: "ColorScheme",
  schema: ColorScheme,
});
