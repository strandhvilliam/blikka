import { IconArrowRight, IconClock, IconEye } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { useState } from "react";
import { isTryingAsGuest } from "@/api/caller.ts";
import { stopTryingAsGuest } from "@/api/live.ts";
import { LanguageSelect } from "@/components/LanguageSelect.tsx";
import { StatusPill } from "@/components/StatusPill.tsx";
import { Wordmark } from "@/components/Wordmark.tsx";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { eventWindow } from "./EventPage.logic.ts";
import { Registration } from "./Registration.tsx";

const route = getRouteApi("/e/$slug/");

const viewfinder = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
];

export function EventPage() {
  const competition = route.useLoaderData();
  const locale = getLocale();
  const { opens_at: opens, closes_at: closes, time_zone: zone } = competition;

  const elsewhere = useBrowserValue(() => Intl.DateTimeFormat().resolvedOptions().timeZone !== zone, false);
  // Read once, so the year check can't change between renders.
  const [now] = useState(() => new Date());
  const liveNow = useNow();
  const when = eventWindow(opens, closes, { zone, locale, now });
  const closed = windowState(competition, liveNow) === "closed";

  const closedWindow =
    when.day ??
    (when.opens && when.closes
      ? `${when.opens} – ${when.closes}`
      : when.opens
        ? m.live_from({ at: when.opens })
        : when.closes
          ? m.live_until({ at: when.closes })
          : null);

  // Each end stays whole, and the arrow travels with the closing, so a narrow screen breaks the line before the arrow.
  const photos =
    when.day ??
    (when.opens && when.closes ? (
      <>
        <span className="whitespace-nowrap">{when.opens}</span>
        <span className="flex items-center gap-1.5 whitespace-nowrap">
          <IconArrowRight aria-label="–" size={14} className="shrink-0 text-muted-foreground" />
          {when.closes}
        </span>
      </>
    ) : when.opens ? (
      m.live_from({ at: when.opens })
    ) : when.closes ? (
      m.live_until({ at: when.closes })
    ) : null);

  return (
    <div className="flex min-h-svh flex-col">
      <GuestBanner competitionId={competition.id} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-5 sm:gap-6 sm:px-5 sm:pb-8">
        <div className="flex items-center justify-between">
          <Wordmark />
          <LanguageSelect />
        </div>
        <div className="relative mt-auto flex flex-col items-center gap-4 px-4 py-6 text-center sm:gap-5 sm:px-6 sm:py-8">
          {viewfinder.map((corner) => (
            <span key={corner} aria-hidden className={`absolute size-3.5 border-foreground/20 ${corner}`} />
          ))}
          {closed && <StatusPill tone="closed">{m.portal_closed()}</StatusPill>}
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[1.75rem] leading-tight font-semibold sm:text-[2rem] tracking-tight text-balance wrap-anywhere">
              {competition.name}
            </h1>
            <p className="text-muted-foreground">{competition.organization_name}</p>
          </div>
          {competition.description && (
            <p className="text-sm leading-relaxed text-balance whitespace-pre-line text-muted-foreground">
              {competition.description}
            </p>
          )}
          {closed
            ? closedWindow && (
                <p className="inline-flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 text-sm text-muted-foreground tabular-nums">
                  <IconClock aria-hidden size={14} className="shrink-0" />
                  <span>{closedWindow}</span>
                  {elsewhere && when.zoneAbbr && (
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">{when.zoneAbbr}</span>
                  )}
                </p>
              )
            : photos && (
                <p className="flex flex-wrap items-center justify-center gap-x-1.5 gap-y-0.5 rounded-2xl bg-muted px-3 py-1.5 text-sm font-medium tabular-nums">
                  <IconClock aria-hidden size={15} className="shrink-0 text-muted-foreground" />
                  {photos}
                  {elsewhere && when.zoneAbbr && (
                    <span className="whitespace-nowrap text-muted-foreground">· {when.zoneAbbr}</span>
                  )}
                </p>
              )}
        </div>
        <div className="mb-auto flex flex-col sm:pt-4">
          <Registration competition={competition} />
        </div>
      </main>
    </div>
  );
}

// An organizer trying their event as a guest sees so on every page of it, with the way back.
export function GuestBanner({ competitionId }: { competitionId: string }) {
  const queryClient = useQueryClient();
  const router = useRouter();

  if (!isTryingAsGuest(competitionId)) {
    return null;
  }

  return (
    <div className="flex items-center justify-center gap-2 border-b border-golden-hour/25 bg-golden-hour/14 px-5 py-1.5 text-sm text-golden-hour-ink">
      <IconEye aria-hidden size={16} stroke={2} className="shrink-0" />
      <p className="font-medium">Viewing as guest</p>
      <span aria-hidden>·</span>
      <Button
        data-variant="ghost"
        className="-mx-1.5 h-7 px-1.5 font-medium text-golden-hour-ink underline underline-offset-2 hover:bg-golden-hour/14"
        onClick={async () => {
          stopTryingAsGuest(competitionId);
          queryClient.clear();
          await router.invalidate();
        }}
      >
        Back to my account
      </Button>
    </div>
  );
}
