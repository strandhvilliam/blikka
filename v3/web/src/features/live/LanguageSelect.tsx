import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { localeNames } from "@/lib/locale.ts";
import { getLocale, isLocale, locales, setLocale } from "@/paraglide/runtime.js";
import { m } from "@/paraglide/messages.js";

export function LanguageSelect() {
  return (
    <SegmentedControl
      aria-label={m.live_language()}
      value={getLocale()}
      onValueChange={(next) => {
        // Saves the cookie and reloads, so the server renders every string and <html lang> in the new language.
        if (isLocale(next)) {
          void setLocale(next);
        }
      }}
      className="h-9 rounded-full! border-border! bg-muted! p-0.5!"
    >
      <SegmentedControlIndicator className="rounded-full! bg-card! shadow-xs motion-safe:transition-[left,width] motion-safe:duration-200 motion-safe:ease-(--ease-snappy)" />
      {locales.map((known) => (
        <SegmentedControlItem
          key={known}
          value={known}
          lang={known}
          aria-label={`${localeNames[known]} (${known.toUpperCase()})`}
          // The 30px segment reaches 44px through an invisible ::before.
          className="h-full! min-w-11 rounded-full! px-3! text-xs! font-semibold! tracking-wide before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-['']"
        >
          {known.toUpperCase()}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
