import { useRouteContext } from "@tanstack/react-router";
import { cookieStorage } from "@/lib/storage.ts";

export const locales = ["en", "sv"] as const;

export type Locale = (typeof locales)[number];

export const localeNames = { en: "English", sv: "Svenska" } satisfies Record<Locale, string>;

export const dateLocales = { en: "en-GB", sv: "sv-SE" } satisfies Record<Locale, string>;

const cookieName = "blikka-locale";

export const pickLocale = (saved: string | null, acceptLanguage: string): Locale => {
  const wanted = acceptLanguage.split(",").map((tag) => tag.trim().slice(0, 2).toLowerCase());

  return (
    locales.find((locale) => locale === saved) ??
    wanted.flatMap((tag) => locales.filter((locale) => locale === tag))[0] ??
    "en"
  );
};

export const savedLocale = () => cookieStorage(cookieName).get();

export const saveLocale = (locale: Locale) => cookieStorage(cookieName).set(locale);

export const useLocale = () => useRouteContext({ from: "__root__", select: (context) => context.locale });
