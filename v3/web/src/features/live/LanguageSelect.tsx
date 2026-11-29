import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { localeNames } from "@/lib/locale.ts";
import { getLocale, isLocale, locales, setLocale } from "@/paraglide/runtime.js";
import { m } from "@/paraglide/messages.js";

export function LanguageSelect() {
  return (
    <SegmentedControl
      data-language-select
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
