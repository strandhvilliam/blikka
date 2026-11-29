import { useRouter } from "@tanstack/react-router";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { localeNames, locales, pickLocale, saveLocale, useLocale } from "@/lib/locale.ts";
import { useMessages } from "./messages.ts";

export function LanguageSelect() {
  const t = useMessages();
  const locale = useLocale();
  const router = useRouter();

  return (
    <SegmentedControl
      aria-label={t.language}
      value={locale}
      onValueChange={(next) => {
        if (next) {
          saveLocale(pickLocale(next, ""));
          void router.invalidate();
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
