import type { Locale } from "@/paraglide/runtime.js";

export const localeNames = { en: "English", sv: "Svenska" } satisfies Record<Locale, string>;

export const dateLocales = { en: "en-GB", sv: "sv-SE" } satisfies Record<Locale, string>;

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    // The page is written in every locale, so <html lang> names the visitor's. Other pages are English only.
    translated?: true;
    // Paints the document canvas in the muted surface so Safari overscroll and keyboard chrome match.
    surface?: "muted";
  }
}
