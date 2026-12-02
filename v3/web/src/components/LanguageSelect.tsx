import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { localeNames } from "@/lib/locale.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale, isLocale, locales, setLocale } from "@/paraglide/runtime.js";

export function LanguageSelect({ tone = "default" }: { tone?: "default" | "dark" } = {}) {
  return (
    <SegmentedControl
      data-language-select
      data-tone={tone === "dark" ? "dark" : undefined}
      aria-label={m.live_language()}
      value={getLocale()}
      onValueChange={(next) => {
        if (isLocale(next)) {
          void setLocale(next);
        }
      }}
    >
      <SegmentedControlIndicator className="shadow-xs motion-safe:transition-[left,width] motion-safe:duration-200 motion-safe:ease-(--ease-snappy)" />
      {locales.map((known) => (
        <SegmentedControlItem
          key={known}
          value={known}
          lang={known}
          aria-label={`${localeNames[known]} (${known.toUpperCase()})`}
          className="min-w-11 tracking-wide before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-['']"
        >
          {known.toUpperCase()}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
