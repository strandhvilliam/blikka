import { IconDeviceDesktop, IconLogout, IconMoon, IconSun } from "@tabler/icons-react";
import { Popover, PopoverClose, PopoverContent, PopoverTitle, PopoverTrigger } from "@ui-sdk/react/popover";
import { usePreference } from "@ui-sdk/react/preferences";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { useSignOut } from "@/api/session.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { colorScheme } from "@/lib/colorScheme.ts";
import { m } from "@/paraglide/messages.js";
import { userInitials } from "./PortalPage.logic.ts";

export type PortalUser = {
  readonly email: string;
  readonly name: string;
};

const themeMeta = {
  system: { icon: IconDeviceDesktop, label: () => m.portal_theme_system() },
  light: { icon: IconSun, label: () => m.portal_theme_light() },
  dark: { icon: IconMoon, label: () => m.portal_theme_dark() },
} as const;

export function PortalAccountPopover({ user }: { user: PortalUser }) {
  const signOut = useSignOut();
  const trimmedName = user.name.trim();
  const hasName = trimmedName.length > 0 && trimmedName !== user.email;
  const displayName = hasName ? trimmedName : user.email;
  const initials = userInitials(user);

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`${displayName}, ${m.portal_account()}`}
        // Matches the secondary button chrome in button.css (lifted to --ui-card on the muted canvas),
        // with a 44px invisible touch target around the 36px circle.
        className="grid size-9 shrink-0 place-items-center p-0 text-xs font-semibold tracking-[0.02em] [--button-bg:var(--ui-card)] [--button-press-scale:0.95] before:absolute before:-inset-1 before:content-['']"
      >
        <span aria-hidden>{initials}</span>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tracking-[0.02em] text-foreground"
          >
            {initials}
          </span>
          <div className="flex min-w-0 flex-col gap-0.5">
            <PopoverTitle className="truncate leading-tight font-semibold">
              {hasName ? trimmedName : <BreakableEmail email={user.email} />}
            </PopoverTitle>
            {hasName && (
              <span className="text-xs text-muted-foreground wrap-anywhere">
                <BreakableEmail email={user.email} />
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 border-t border-border pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{m.live_language()}</span>
            <LanguageSelect />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium">{m.portal_theme()}</span>
            <ThemeSelect />
          </div>
        </div>

        <div className="border-t border-border pt-2">
          <PopoverClose
            onClick={() => void signOut()}
            className="flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-muted-foreground transition-[scale,background-color,color] duration-150 ease-(--ease-snappy) active:scale-[0.98] motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
          >
            <IconLogout aria-hidden size={16} />
            {m.portal_sign_out()}
          </PopoverClose>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ThemeSelect() {
  const scheme = usePreference(colorScheme);

  return (
    <SegmentedControl
      aria-label={m.portal_theme()}
      value={scheme.value}
      onValueChange={(next) => {
        if (next) {
          colorScheme.set(next);
        }
      }}
      className="h-9 rounded-full! border-border! bg-muted! p-0.5!"
    >
      <SegmentedControlIndicator className="rounded-full! bg-card! shadow-xs motion-safe:transition-[left,width] motion-safe:duration-200 motion-safe:ease-(--ease-snappy)" />
      {colorScheme.values.map((value) => {
        const { icon: Icon, label } = themeMeta[value];

        return (
          <SegmentedControlItem
            key={value}
            value={value}
            aria-label={label()}
            // The 30px segment reaches 44px through an invisible ::before.
            className="h-full! min-w-9 rounded-full! px-2.5! before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-['']"
          >
            <Icon aria-hidden size={16} />
          </SegmentedControlItem>
        );
      })}
    </SegmentedControl>
  );
}
