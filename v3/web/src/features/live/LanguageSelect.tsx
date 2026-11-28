import { useRouter } from "@tanstack/react-router";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { localeNames, locales, pickLocale, saveLocale, useLocale } from "@/lib/locale.ts";
import { useMessages } from "./messages.ts";

const items = locales.map((locale) => ({ value: locale, label: localeNames[locale] }));

export function LanguageSelect() {
  const t = useMessages();
  const locale = useLocale();
  const router = useRouter();

  return (
    <Select
      items={items}
      value={locale}
      onValueChange={(next) => {
        saveLocale(pickLocale(next, ""));
        void router.invalidate();
      }}
    >
      <SelectTrigger
        aria-label={t.language}
        className="h-11 w-auto min-w-0 gap-1.5 -mr-2 border-transparent! bg-transparent! px-3 text-muted-foreground shadow-none hover:bg-muted! hover:text-foreground data-open:bg-muted! data-open:text-foreground transition-[background-color,color] duration-150 ease-[ease] motion-safe:after:transition-[rotate] motion-safe:after:duration-200 motion-safe:after:ease-(--ease-snappy)"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" className="min-w-40">
        {locales.map((known) => (
          <SelectItem key={known} value={known} lang={known} className="pointer-coarse:min-h-10">
            {localeNames[known]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
