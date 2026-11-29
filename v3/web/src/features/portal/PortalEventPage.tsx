import {
  IconArrowLeft,
  IconArrowRight,
  IconAspectRatio,
  IconChevronLeft,
  IconChevronRight,
  IconPhoto,
  IconX,
} from "@tabler/icons-react";
import { useQuery, useSuspenseQueries } from "@tanstack/react-query";
import { getRouteApi, Link, useRouter } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogTitle } from "@ui-sdk/react/dialog";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import {
  type LiveCompetition,
  type LiveParticipant,
  type LiveTopic,
  liveTopicsQuery,
  myParticipantQuery,
} from "@/api/live.ts";
import { EmptyState } from "@/components/EmptyState.tsx";
import { VotingCard } from "@/components/VotingCard.tsx";
import { position } from "@/lib/format.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { clockTime } from "@/lib/timeZone.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import mockPhoto1 from "./mock-photos/mock-photo-1.jpg";
import mockPhoto2 from "./mock-photos/mock-photo-2.jpg";
import mockPhoto3 from "./mock-photos/mock-photo-3.jpg";
import { PortalShell, PortalSignIn } from "./PortalPage.tsx";

const route = getRouteApi("/portal/$slug");

// mock: stands in for submitted photo files until storage uploads are wired up.
const MOCK_PHOTOS = [mockPhoto1, mockPhoto2, mockPhoto3] as const;

const mockPhotoFor = (index: number) => MOCK_PHOTOS[index % MOCK_PHOTOS.length]!;

type NumberedTopic = LiveTopic & { number: number };

type SubmittedItem = {
  topic: NumberedTopic;
  photoUrl: string | null;
};

export function PortalEventPage() {
  const { session } = route.useRouteContext();
  const { competition, participant: loadedParticipant } = route.useLoaderData();
  const search = route.useSearch();
  const router = useRouter();
  const callbackPath = router.buildLocation({ to: "/portal/$slug", params: { slug: competition.slug } }).href;

  const participant = useQuery({ ...myParticipantQuery(competition.id), enabled: !!session }).data ?? loadedParticipant;

  return (
    <PortalShell session={session}>
      {!session ? (
        <PortalSignIn
          initialEmail={search.email}
          callbackPath={callbackPath}
          title={competition.name}
          body={m.portal_event_sign_in_body()}
        />
      ) : !participant ? (
        <NotInEvent competition={competition} />
      ) : (
        <EventDetail competition={competition} participant={participant} />
      )}
    </PortalShell>
  );
}

function NotInEvent({ competition }: { competition: LiveCompetition }) {
  return (
    <section className="flex flex-1 flex-col gap-5">
      <Button
        aria-label={m.portal_title()}
        className="shrink-0 self-start [--button-bg:var(--ui-card)]"
        render={<Link to="/portal" />}
      >
        <IconArrowLeft aria-hidden size={16} />
      </Button>
      <div className="rounded-3xl bg-card [corner-shape:squircle]">
        <EmptyState icon={IconPhoto} title={competition.name} description={m.portal_not_in_event()} />
      </div>
    </section>
  );
}

function EventDetail({ competition, participant }: { competition: LiveCompetition; participant: LiveParticipant }) {
  const [inspecting, setInspecting] = useState<SubmittedItem | null>(null);

  const [{ data: topics }, { data: ballots }] = useSuspenseQueries({
    queries: [
      liveTopicsQuery(competition.id, participant.id),
      ballotsQuery(guestCaller(competition.id), competition.id),
    ],
  });

  const now = useNow();
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

  const items: SubmittedItem[] = topics.map((topic, index) => ({
    topic: { ...topic, number: index + 1 },
    photoUrl: topic.status === "done" ? mockPhotoFor(index) : null,
  }));

  const done = items.filter((item) => item.topic.status === "done").length;
  const total = items.length;
  const state = windowState(competition, now);
  const openBallots = ballots.filter((ballot) => roundState(ballot, now) === "Open");
  const closedBallots = ballots.filter((ballot) => roundState(ballot, now) === "Closed");

  const windowRow =
    state === "open" && competition.closes_at
      ? { label: m.portal_closes(), value: at(competition.closes_at) }
      : state === "not-open" && competition.opens_at
        ? { label: m.portal_opens(), value: at(competition.opens_at) }
        : null;

  const showNumber = competition.reference_mode === "typed" || participant.added_in_advance;
  const numberValue = showNumber ? formatReference(competition, participant.reference) : null;
  const className = competition.classes.find((group) => group.id === participant.class_id)?.name ?? null;
  const divisionName = competition.divisions.find((group) => group.id === participant.division_id)?.name ?? null;
  const canGoLive = state !== "closed" && (total === 0 || done < total);

  const hasLedgerRows =
    total > 0 || windowRow !== null || numberValue !== null || className !== null || divisionName !== null;

  return (
    <section className="flex flex-1 flex-col gap-5">
      <header className="flex items-center gap-2.5">
        <Button
          aria-label={m.portal_title()}
          className="shrink-0 [--button-bg:var(--ui-card)]"
          render={<Link to="/portal" />}
        >
          <IconArrowLeft aria-hidden size={16} />
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg leading-tight font-semibold tracking-[-0.02em]">{competition.name}</h1>
          <p className="truncate text-xs text-muted-foreground">{competition.organization_name}</p>
        </div>
      </header>

      {(hasLedgerRows || canGoLive) && (
        <div className="overflow-hidden rounded-3xl bg-card [corner-shape:squircle]">
          {hasLedgerRows && (
            <dl className="divide-y divide-foreground/[0.06] px-4">
              {total > 0 && (
                <LedgerRow label={m.portal_handed_in()}>
                  <span className="font-mono text-xs tracking-[0.04em] tabular-nums">
                    <span className="font-medium text-foreground">{position(done)}</span>
                    <span className="mx-1 text-muted-foreground/45">/</span>
                    <span className="text-muted-foreground">{position(total)}</span>
                  </span>
                </LedgerRow>
              )}
              {windowRow && (
                <LedgerRow label={windowRow.label}>
                  <span className="font-mono text-xs font-medium tracking-[0.04em] text-foreground uppercase tabular-nums">
                    {windowRow.value}
                  </span>
                </LedgerRow>
              )}
              {numberValue && (
                <LedgerRow label={m.live_your_number()}>
                  <span className="font-mono text-xs font-medium tracking-[0.06em] text-foreground uppercase tabular-nums">
                    {numberValue}
                  </span>
                </LedgerRow>
              )}
              {className && (
                <LedgerRow label={m.live_entry_class()}>
                  <span className="truncate text-sm text-muted-foreground">{className}</span>
                </LedgerRow>
              )}
              {divisionName && (
                <LedgerRow label={m.live_entry_division()}>
                  <span className="truncate text-sm text-muted-foreground">{divisionName}</span>
                </LedgerRow>
              )}
            </dl>
          )}

          {canGoLive && (
            <Link
              to="/e/$slug/live"
              params={{ slug: competition.slug }}
              className={`group flex items-center justify-between gap-3 px-4 py-3.5 text-sm font-medium text-foreground no-underline transition-colors duration-150 ease focus-visible:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) active:bg-muted/80 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/45 ${hasLedgerRows ? "border-t border-foreground/[0.06]" : ""}`}
            >
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  data-live={state === "open" ? "" : undefined}
                  className={`size-1.5 shrink-0 rounded-full ${windowDot[state]}`}
                />
                {m.portal_go_to_live()}
              </span>
              <IconArrowRight
                aria-hidden
                size={16}
                className="shrink-0 text-muted-foreground transition-transform duration-150 ease-(--ease-snappy) motion-reduce:transition-none [@media(hover:hover)_and_(pointer:fine)]:group-hover:translate-x-0.5"
              />
            </Link>
          )}
        </div>
      )}

      {openBallots.length > 0 && <VotingCard slug={competition.slug} ballots={openBallots} at={at} />}

      {openBallots.length === 0 && closedBallots.length > 0 && (
        <div className="flex flex-col gap-1 rounded-3xl bg-card px-4 py-4 [corner-shape:squircle]">
          <h2 className="text-sm font-semibold">{m.live_voting_closed()}</h2>
          <p className="text-sm text-muted-foreground">{m.live_voting_thanks()}</p>
        </div>
      )}

      {items.length > 0 && <PhotoCarousel items={items} eventClosed={state === "closed"} onInspect={setInspecting} />}

      <PhotoLightbox items={items} item={inspecting} onSelect={setInspecting} onClose={() => setInspecting(null)} />
    </section>
  );
}

function LedgerRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="shrink-0 text-sm font-medium text-foreground">{label}</dt>
      <dd className="min-w-0 text-end">{children}</dd>
    </div>
  );
}

function PhotoCarousel({
  items,
  eventClosed,
  onInspect,
}: {
  items: ReadonlyArray<SubmittedItem>;
  eventClosed: boolean;
  onInspect: (item: SubmittedItem) => void;
}) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [fit, setFit] = useState<"contain" | "cover">("contain");
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const targetIndexRef = useRef<number | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);
  const hasMultiple = items.length > 1;
  const safeIndex = Math.min(activeIndex, items.length - 1);
  const current = items[safeIndex]!;
  const currentName = current.topic.name ?? m.live_topic({ n: current.topic.number });

  const clearScrollLock = () => {
    targetIndexRef.current = null;

    if (scrollLockTimerRef.current !== null) {
      window.clearTimeout(scrollLockTimerRef.current);
      scrollLockTimerRef.current = null;
    }
  };

  const goTo = (index: number) => {
    const clamped = Math.max(0, Math.min(items.length - 1, index));
    const track = trackRef.current;

    clearScrollLock();
    setActiveIndex(clamped);

    if (track) {
      targetIndexRef.current = clamped;
      track.scrollTo({ left: clamped * track.clientWidth, behavior: "smooth" });
      scrollLockTimerRef.current = window.setTimeout(clearScrollLock, 450);
    }
  };

  useEffect(() => {
    const track = trackRef.current;

    if (!track) {
      return;
    }

    const onScrollEnd = () => clearScrollLock();

    track.addEventListener("scrollend", onScrollEnd);

    return () => {
      track.removeEventListener("scrollend", onScrollEnd);
      clearScrollLock();
    };
  }, []);

  useEffect(() => {
    const thumb = thumbRefs.current[safeIndex];

    thumb?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }, [safeIndex]);

  const handleScroll = () => {
    const track = trackRef.current;

    if (!track || track.clientWidth === 0) {
      return;
    }

    if (targetIndexRef.current !== null) {
      if (Math.abs(track.scrollLeft - targetIndexRef.current * track.clientWidth) < 2) {
        clearScrollLock();
      }

      return;
    }

    const next = Math.max(0, Math.min(items.length - 1, Math.round(track.scrollLeft / track.clientWidth)));

    if (next !== activeIndex) {
      setActiveIndex(next);
    }
  };

  const emptyLabel = (item: SubmittedItem) =>
    eventClosed || item.topic.status === "missed" ? m.live_missed() : m.portal_not_submitted();

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <div
          ref={trackRef}
          onScroll={handleScroll}
          className="flex snap-x snap-mandatory overflow-x-auto rounded-[24px] bg-card [corner-shape:squircle] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {items.map((item) => {
            const topicName = item.topic.name ?? m.live_topic({ n: item.topic.number });

            return (
              <div key={item.topic.id} className="w-full shrink-0 snap-center snap-always">
                <button
                  type="button"
                  disabled={!item.photoUrl}
                  onClick={() => item.photoUrl && onInspect(item)}
                  className="block aspect-[4/5] w-full bg-card focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--ui-ring-border) enabled:cursor-zoom-in"
                >
                  {item.photoUrl ? (
                    <img
                      src={item.photoUrl}
                      alt={topicName}
                      className={`size-full ${fit === "cover" ? "object-cover" : "object-contain"}`}
                    />
                  ) : (
                    <EmptyViewfinder number={item.topic.number} label={emptyLabel(item)} />
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {current.photoUrl && (
          <button
            type="button"
            onClick={() => setFit((currentFit) => (currentFit === "cover" ? "contain" : "cover"))}
            className="absolute top-3 right-3 flex h-8 items-center gap-1.5 rounded-full bg-black/55 px-3 text-xs font-medium text-white backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/75"
          >
            <IconAspectRatio aria-hidden size={14} />
            {fit === "cover" ? m.live_focus_fill() : m.live_focus_fit()}
          </button>
        )}

        {hasMultiple && (
          <>
            <button
              type="button"
              aria-label={m.portal_prev_photo()}
              disabled={safeIndex === 0}
              onClick={() => goTo(safeIndex - 1)}
              className="absolute top-1/2 left-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65"
            >
              <IconChevronLeft aria-hidden size={18} />
            </button>
            <button
              type="button"
              aria-label={m.portal_next_photo()}
              disabled={safeIndex === items.length - 1}
              onClick={() => goTo(safeIndex + 1)}
              className="absolute top-1/2 right-2.5 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black/65"
            >
              <IconChevronRight aria-hidden size={18} />
            </button>
          </>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-3 px-1">
        <span className="truncate text-sm font-semibold text-foreground">{currentName}</span>
        <span className="shrink-0 font-mono text-xs tracking-[0.04em] text-muted-foreground tabular-nums">
          <span className="font-medium text-foreground">{position(current.topic.number)}</span>
          {hasMultiple && (
            <>
              <span className="mx-0.5 text-muted-foreground/45">/</span>
              {position(items.length)}
            </>
          )}
        </span>
      </div>

      {hasMultiple && (
        <div className="overflow-x-auto py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="mx-auto flex w-fit items-center gap-1.5 px-1">
            {items.map((item, idx) => {
              const active = idx === safeIndex;
              const label = item.topic.name ?? m.live_topic({ n: item.topic.number });

              return (
                <button
                  key={item.topic.id}
                  ref={(node) => {
                    thumbRefs.current[idx] = node;
                  }}
                  type="button"
                  onClick={() => goTo(idx)}
                  aria-label={label}
                  aria-pressed={active}
                  className={`relative size-12 shrink-0 overflow-hidden rounded-lg bg-card transition-[opacity,scale] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) active:scale-95 motion-reduce:transition-opacity motion-reduce:active:scale-100 ${active ? "opacity-100 ring-2 ring-foreground ring-offset-2 ring-offset-muted" : "opacity-55 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-85"}`}
                >
                  {item.photoUrl ? (
                    <img src={item.photoUrl} alt="" className="size-full object-cover" />
                  ) : (
                    <div className="relative flex size-full items-center justify-center bg-card">
                      <span
                        aria-hidden
                        className="absolute top-1.5 left-1.5 size-2 border-t border-l border-foreground/25"
                      />
                      <span
                        aria-hidden
                        className="absolute top-1.5 right-1.5 size-2 border-t border-r border-foreground/25"
                      />
                      <span
                        aria-hidden
                        className="absolute bottom-1.5 left-1.5 size-2 border-b border-l border-foreground/25"
                      />
                      <span
                        aria-hidden
                        className="absolute right-1.5 bottom-1.5 size-2 border-r border-b border-foreground/25"
                      />
                    </div>
                  )}
                  <span className="absolute right-1 bottom-1 rounded bg-black/65 px-1 py-0.5 font-mono text-[0.5625rem] leading-none text-white tabular-nums">
                    {position(item.topic.number)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function EmptyViewfinder({ number, label }: { number: number; label: string }) {
  return (
    <div className="relative flex size-full flex-col items-center justify-center p-6">
      <span
        aria-hidden
        className="absolute top-6 left-6 size-5 border-t-[1.5px] border-l-[1.5px] border-foreground/25"
      />
      <span
        aria-hidden
        className="absolute top-6 right-6 size-5 border-t-[1.5px] border-r-[1.5px] border-foreground/25"
      />
      <span
        aria-hidden
        className="absolute bottom-6 left-6 size-5 border-b-[1.5px] border-l-[1.5px] border-foreground/25"
      />
      <span
        aria-hidden
        className="absolute right-6 bottom-6 size-5 border-r-[1.5px] border-b-[1.5px] border-foreground/25"
      />

      <div className="flex flex-col items-center gap-2.5 text-center">
        <span className="font-mono text-4xl leading-none font-medium tracking-[-0.03em] text-foreground/20 tabular-nums">
          {position(number)}
        </span>
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
    </div>
  );
}

function PhotoLightbox({
  items,
  item,
  onSelect,
  onClose,
}: {
  items: ReadonlyArray<SubmittedItem>;
  item: SubmittedItem | null;
  onSelect: (next: SubmittedItem) => void;
  onClose: () => void;
}) {
  const [rendered, setRendered] = useState<SubmittedItem | null>(item);
  const [chromeVisible, setChromeVisible] = useState(true);
  const trackRef = useRef<HTMLDivElement>(null);
  const targetIndexRef = useRef<number | null>(null);
  const scrollLockTimerRef = useRef<number | null>(null);
  const initializedRef = useRef(false);

  if (item && item !== rendered) {
    setRendered(item);
  }

  const viewable = items.filter((entry) => entry.photoUrl !== null);
  const display = item ?? rendered;
  const currentIndex = display ? viewable.findIndex((entry) => entry.topic.id === display.topic.id) : -1;
  const prevItem = currentIndex > 0 ? (viewable[currentIndex - 1] ?? null) : null;

  const nextItem =
    currentIndex >= 0 && currentIndex < viewable.length - 1 ? (viewable[currentIndex + 1] ?? null) : null;

  const topicName = display ? (display.topic.name ?? m.live_topic({ n: display.topic.number })) : "";

  const clearScrollLock = () => {
    targetIndexRef.current = null;

    if (scrollLockTimerRef.current !== null) {
      window.clearTimeout(scrollLockTimerRef.current);
      scrollLockTimerRef.current = null;
    }
  };

  const goToIndex = (index: number) => {
    const clamped = Math.max(0, Math.min(viewable.length - 1, index));
    const target = viewable[clamped];

    if (!target) {
      return;
    }

    const track = trackRef.current;

    clearScrollLock();
    onSelect(target);

    if (track) {
      targetIndexRef.current = clamped;
      track.scrollTo({ left: clamped * track.clientWidth, behavior: "smooth" });
      scrollLockTimerRef.current = window.setTimeout(clearScrollLock, 450);
    }
  };

  useEffect(() => {
    if (!item) {
      initializedRef.current = false;
      clearScrollLock();

      return;
    }

    const track = trackRef.current;

    if (track && !initializedRef.current && currentIndex >= 0) {
      initializedRef.current = true;
      track.scrollTo({ left: currentIndex * track.clientWidth, behavior: "instant" });
    }
  }, [item, currentIndex]);

  useEffect(() => {
    const track = trackRef.current;

    if (!track || !item) {
      return;
    }

    const onScrollEnd = () => clearScrollLock();

    track.addEventListener("scrollend", onScrollEnd);

    return () => {
      track.removeEventListener("scrollend", onScrollEnd);
      clearScrollLock();
    };
  }, [item]);

  useEffect(() => {
    if (!item) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowLeft" && prevItem) {
        event.preventDefault();
        goToIndex(currentIndex - 1);
      } else if (event.key === "ArrowRight" && nextItem) {
        event.preventDefault();
        goToIndex(currentIndex + 1);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const handleScroll = () => {
    const track = trackRef.current;

    if (!track || track.clientWidth === 0 || !item) {
      return;
    }

    if (targetIndexRef.current !== null) {
      if (Math.abs(track.scrollLeft - targetIndexRef.current * track.clientWidth) < 2) {
        clearScrollLock();
      }

      return;
    }

    const nextIdx = Math.max(0, Math.min(viewable.length - 1, Math.round(track.scrollLeft / track.clientWidth)));
    const nextEntry = viewable[nextIdx];

    if (nextEntry && nextIdx !== currentIndex) {
      onSelect(nextEntry);
    }
  };

  return (
    <Dialog
      open={item !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      onOpenChangeComplete={(open) => {
        if (!open) {
          setRendered(null);
          setChromeVisible(true);
        }
      }}
    >
      <DialogBackdrop className="bg-black!" />
      <DialogContent className="fixed! inset-0! m-0! flex h-dvh! max-h-none! w-screen! max-w-none! flex-col rounded-none! border-0! bg-black! p-0! text-white shadow-none!">
        {display && (
          <div className="relative size-full">
            <div
              ref={trackRef}
              onScroll={handleScroll}
              onClick={() => setChromeVisible((visible) => !visible)}
              className="flex size-full snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {viewable.map((entry) => {
                const name = entry.topic.name ?? m.live_topic({ n: entry.topic.number });

                return (
                  <div
                    key={entry.topic.id}
                    className="flex size-full shrink-0 snap-center snap-always items-center justify-center px-3"
                  >
                    {entry.photoUrl && (
                      <img
                        src={entry.photoUrl}
                        alt={name}
                        className="max-h-full max-w-full object-contain select-none"
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <header
              className={`absolute inset-x-0 top-0 z-10 flex items-center justify-between gap-4 bg-gradient-to-b from-black/75 via-black/40 to-transparent px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 transition-opacity duration-200 ease-(--ease-snappy) ${chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"}`}
            >
              <div className="flex min-w-0 items-baseline gap-2.5">
                <span className="shrink-0 font-mono text-xs tracking-[0.04em] tabular-nums">
                  <span className="font-medium text-white">{position(display.topic.number)}</span>
                  {items.length > 1 && (
                    <>
                      <span className="mx-0.5 text-white/40">/</span>
                      <span className="text-white/60">{position(items.length)}</span>
                    </>
                  )}
                </span>
                <DialogTitle className="truncate text-sm! font-medium! text-white">{topicName}</DialogTitle>
              </div>
              <DialogClose
                aria-label={m.live_close()}
                className="flex size-10 shrink-0 items-center justify-center rounded-full! border-0! bg-white/12! p-0! text-white! shadow-none! backdrop-blur-md transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-95 motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22!"
              >
                <IconX aria-hidden size={18} />
              </DialogClose>
            </header>

            {viewable.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label={m.portal_prev_photo()}
                  disabled={!prevItem || !chromeVisible}
                  onClick={() => goToIndex(currentIndex - 1)}
                  className={`absolute top-1/2 left-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${chromeVisible ? "" : "pointer-events-none opacity-0"}`}
                >
                  <IconChevronLeft aria-hidden size={20} />
                </button>
                <button
                  type="button"
                  aria-label={m.portal_next_photo()}
                  disabled={!nextItem || !chromeVisible}
                  onClick={() => goToIndex(currentIndex + 1)}
                  className={`absolute top-1/2 right-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-[opacity,background-color] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${chromeVisible ? "" : "pointer-events-none opacity-0"}`}
                >
                  <IconChevronRight aria-hidden size={20} />
                </button>

                <div
                  className={`absolute inset-x-0 bottom-0 z-10 overflow-x-auto bg-gradient-to-t from-black/75 via-black/40 to-transparent px-4 pt-6 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-opacity duration-200 ease-(--ease-snappy) [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"}`}
                >
                  <div className="mx-auto flex w-fit items-center gap-1.5">
                    {viewable.map((entry, idx) => {
                      const active = idx === currentIndex;
                      const name = entry.topic.name ?? m.live_topic({ n: entry.topic.number });

                      return (
                        <button
                          key={entry.topic.id}
                          type="button"
                          tabIndex={chromeVisible ? 0 : -1}
                          onClick={() => goToIndex(idx)}
                          aria-label={name}
                          aria-pressed={active}
                          className={`relative size-11 shrink-0 overflow-hidden rounded-lg bg-white/10 transition-[opacity,scale] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white active:scale-95 motion-reduce:transition-opacity motion-reduce:active:scale-100 ${active ? "opacity-100 ring-2 ring-white ring-offset-2 ring-offset-black" : "opacity-45 [@media(hover:hover)_and_(pointer:fine)]:hover:opacity-80"}`}
                        >
                          {entry.photoUrl && <img src={entry.photoUrl} alt="" className="size-full object-cover" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
