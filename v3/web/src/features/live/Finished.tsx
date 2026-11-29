import { IconArrowRight, IconChevronRight, IconClock, IconPhoto, IconX } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { Ballot } from "@/api/ballots.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { clockTime, type LiveView, type NumberedTopic } from "./LivePage.logic.ts";
import mockPhoto1 from "./mock-photos/mock-photo-1.jpg";
import mockPhoto2 from "./mock-photos/mock-photo-2.jpg";
import mockPhoto3 from "./mock-photos/mock-photo-3.jpg";

// mock: stands in for submitted photo files until storage uploads are wired up.
const MOCK_PHOTOS = [mockPhoto1, mockPhoto2, mockPhoto3] as const;

const mockPhotoFor = (index: number) => MOCK_PHOTOS[index % MOCK_PHOTOS.length]!;

const pad = (n: number) => String(n).padStart(2, "0");

const viewfinder = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

type SubmittedItem = {
  topic: NumberedTopic;
  photoUrl: string | null;
};

export function Finished({
  view,
  competition,
  ballots,
  now,
}: {
  view: Extract<LiveView, { state: "finished" }>;
  competition: LiveCompetition;
  ballots: ReadonlyArray<Ballot>;
  now: Date;
}) {
  const [inspecting, setInspecting] = useState<SubmittedItem | null>(null);
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

  const items: SubmittedItem[] = view.topics.map((topic, index) => ({
    topic,
    photoUrl: topic.status === "done" ? mockPhotoFor(index) : null,
  }));

  const allDone = view.done === view.total && view.total > 0;
  const openBallots = ballots.filter((ballot) => roundState(ballot, now) === "Open");
  const closedBallots = ballots.filter((ballot) => roundState(ballot, now) === "Closed");

  const headline =
    view.done === 0
      ? m.live_closed()
      : allDone
        ? view.total === 1
          ? m.live_finished_one_title()
          : m.live_finished_all_title()
        : m.live_finished_partial_title({ done: view.done, total: view.total });

  const subline =
    view.done === 0
      ? m.live_finished_none_body()
      : allDone
        ? view.total === 1
          ? m.live_finished_one_body()
          : m.live_finished_all_body({ total: view.total })
        : m.live_closed();

  const stillClosing = competition.closes_at && new Date(competition.closes_at) > now ? competition.closes_at : null;
  const showTally = allDone && view.total > 1;
  const showFooterPill = showTally || stillClosing !== null;

  return (
    <section className="flex flex-1 flex-col gap-6">
      <header className="relative mt-2 flex flex-col items-center gap-3.5 px-6 py-7 text-center">
        {viewfinder.map((corner) => (
          <span key={corner} aria-hidden className={`absolute size-3.5 border-foreground/20 ${corner}`} />
        ))}

        <p className="text-xs font-medium text-balance text-muted-foreground">{competition.name}</p>

        {allDone && <CompletionSeal />}

        <div className="flex flex-col gap-1 transition-[opacity,transform] duration-300 delay-75 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:translate-y-1.5">
          <h2 className="text-[1.75rem] leading-tight font-semibold tracking-tight text-balance">{headline}</h2>
          <p className="text-sm text-balance text-muted-foreground">{subline}</p>
        </div>

        {showFooterPill && (
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full bg-card px-3 py-1 text-xs text-muted-foreground tabular-nums ring-1 ring-foreground/[0.06]">
            {showTally && (
              <span
                aria-label={m.live_finished_partial_title({ done: view.done, total: view.total })}
                className="font-mono font-medium text-foreground"
              >
                {pad(view.done)}
                <span className="text-muted-foreground/60">/{pad(view.total)}</span>
              </span>
            )}
            {showTally && stillClosing && (
              <span aria-hidden className="text-muted-foreground/45">
                ·
              </span>
            )}
            {stillClosing && <span>{m.live_closes({ at: at(stillClosing) })}</span>}
          </div>
        )}
      </header>

      {openBallots.length > 0 && <VotingCard slug={competition.slug} ballots={openBallots} at={at} />}

      {openBallots.length === 0 && closedBallots.length > 0 && (
        <div className="flex flex-col gap-1 rounded-2xl bg-card px-4 py-4 ring-1 ring-foreground/[0.06] [corner-shape:squircle]">
          <h3 className="text-sm font-semibold">{m.live_voting_closed()}</h3>
          <p className="text-sm text-muted-foreground">{m.live_voting_thanks()}</p>
        </div>
      )}

      {items.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h3 className="px-1 text-sm font-medium text-muted-foreground">
            {items.length === 1 ? m.live_your_photo() : m.live_your_photos()}
          </h3>

          {items.length === 1 && items[0] ? (
            <FramedPrint item={items[0]} onClick={() => setInspecting(items[0]!)} />
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {items.map((item, index) => (
                <button
                  key={item.topic.id}
                  type="button"
                  onClick={() => setInspecting(item)}
                  style={{ transitionDelay: `${Math.min(index, 7) * 35}ms` }}
                  className="group flex flex-col overflow-hidden rounded-[24px] bg-card p-2 text-left shadow-[0_1px_2px_rgb(0_0_0/0.04)] ring-1 ring-foreground/[0.06] transition-[opacity,scale] duration-250 ease-(--ease-snappy) [corner-shape:squircle] active:scale-[0.97] motion-reduce:active:scale-100 starting:opacity-0 motion-safe:starting:scale-[0.96]"
                >
                  <div className="aspect-[4/5] w-full overflow-hidden rounded-[16px] bg-muted [corner-shape:squircle]">
                    {item.photoUrl ? (
                      <img
                        src={item.photoUrl}
                        alt={item.topic.name ?? m.live_topic({ n: item.topic.number })}
                        className="size-full object-cover transition-transform duration-300 ease-(--ease-snappy) [@media(hover:hover)_and_(pointer:fine)]:group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="flex size-full flex-col items-center justify-center gap-1 text-muted-foreground">
                        <IconPhoto aria-hidden size={20} stroke={1.5} className="opacity-45" />
                        <span className="text-xs">{m.live_missed()}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-2 px-1.5 pt-2.5 pb-1">
                    <span className="truncate text-xs font-medium">
                      {item.topic.name ?? m.live_topic({ n: item.topic.number })}
                    </span>
                    <span className="shrink-0 font-mono text-[0.6875rem] text-muted-foreground tabular-nums">
                      {pad(item.topic.number)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <PhotoLightbox item={inspecting} onClose={() => setInspecting(null)} />
    </section>
  );
}

// One-shot completion seal: draws the check on mount via @starting-style.
function CompletionSeal() {
  return (
    <div className="relative flex size-12 shrink-0 items-center justify-center">
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 scale-125 rounded-full border border-leaf/30 opacity-0 transition-[opacity,scale] duration-700 ease-(--ease-snappy) motion-safe:starting:scale-95 motion-safe:starting:opacity-70"
      />
      <span className="flex size-full items-center justify-center rounded-full bg-leaf/15 text-leaf-ink ring-1 ring-leaf/25 transition-[opacity,scale] duration-300 ease-(--ease-snappy) starting:opacity-0 motion-safe:starting:scale-90">
        <svg aria-hidden viewBox="0 0 24 24" fill="none" className="size-6">
          <path
            d="M5.5 12.5l4.2 4.2L18.5 7.5"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={28}
            strokeDashoffset={0}
            className="motion-safe:transition-[stroke-dashoffset] motion-safe:delay-100 motion-safe:duration-500 motion-safe:ease-(--ease-snappy) motion-safe:starting:[stroke-dashoffset:28]"
          />
        </svg>
      </span>
    </div>
  );
}

function VotingCard({
  slug,
  ballots,
  at,
}: {
  slug: string;
  ballots: ReadonlyArray<Ballot>;
  at: (iso: string) => string;
}) {
  const closesAt = ballots[0]?.closes_at ?? null;
  const single = ballots.length === 1 ? ballots[0] : null;

  return (
    <div className="flex flex-col gap-3.5 rounded-2xl bg-card p-4 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_12px_28px_-14px_rgb(0_0_0/0.12)] ring-1 ring-foreground/[0.07] [corner-shape:squircle]">
      <div className="flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <span aria-hidden className="size-2 rounded-full bg-safelight" />
          {m.live_voting_open()}
        </h3>
        {closesAt && (
          <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground tabular-nums">
            <IconClock aria-hidden size={14} />
            {m.live_until({ at: at(closesAt) })}
          </span>
        )}
      </div>

      {single ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            {single.submitted_at
              ? m.live_voting_round_voted({ round: single.round_name })
              : m.live_voting_round_open({ round: single.round_name })}
          </p>
          <Link
            to="/e/$slug/vote/$ballotId"
            params={{ slug, ballotId: single.id }}
            className={`inline-flex h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-base font-medium no-underline transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-[0.97] motion-reduce:active:scale-100 ${
              single.submitted_at
                ? "bg-muted text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted/80"
                : "bg-foreground text-background [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/90"
            }`}
          >
            {single.submitted_at ? m.live_see_votes() : m.live_vote_now()}
            <IconArrowRight aria-hidden size={18} />
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {ballots.map((ballot) => (
            <div
              key={ballot.id}
              className="flex items-center justify-between gap-3 rounded-xl bg-muted/70 px-3.5 py-2.5"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{ballot.round_name}</span>
                <span className="text-xs text-muted-foreground">
                  {ballot.submitted_at ? m.live_voted() : m.live_open()}
                </span>
              </div>
              <Link
                to="/e/$slug/vote/$ballotId"
                params={{ slug, ballotId: ballot.id }}
                className={`inline-flex h-9 shrink-0 items-center justify-center gap-1 rounded-full px-3.5 text-xs font-medium no-underline transition-[scale,background-color] duration-150 ease-(--ease-snappy) active:scale-[0.97] motion-reduce:active:scale-100 ${
                  ballot.submitted_at
                    ? "bg-card text-foreground ring-1 ring-foreground/10 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-card/80"
                    : "bg-foreground text-background [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/90"
                }`}
              >
                {ballot.submitted_at ? m.live_view() : m.live_vote()}
                <IconChevronRight aria-hidden size={14} />
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function FramedPrint({ item, onClick }: { item: SubmittedItem; onClick?: () => void }) {
  const topicName = item.topic.name ?? m.live_topic({ n: item.topic.number });

  return (
    <figure className="overflow-hidden rounded-[28px] bg-card p-3 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_12px_28px_-14px_rgb(0_0_0/0.12)] ring-1 ring-foreground/[0.06] [corner-shape:squircle]">
      <button
        type="button"
        onClick={onClick}
        className="block w-full overflow-hidden rounded-[16px] bg-muted transition-[scale] duration-150 ease-(--ease-snappy) [corner-shape:squircle] active:scale-[0.985] motion-reduce:active:scale-100"
      >
        <div className="aspect-[4/5] w-full">
          {item.photoUrl ? (
            <img src={item.photoUrl} alt={topicName} className="size-full object-cover" />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 text-muted-foreground">
              <IconPhoto aria-hidden size={26} stroke={1.5} className="opacity-45" />
              <span className="text-sm">{m.live_missed()}</span>
            </div>
          )}
        </div>
      </button>
      <figcaption className="flex items-baseline justify-between gap-3 px-2 pt-3 pb-1">
        <span className="truncate text-sm font-medium">{topicName}</span>
        <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{pad(item.topic.number)}</span>
      </figcaption>
    </figure>
  );
}

function PhotoLightbox({ item, onClose }: { item: SubmittedItem | null; onClose: () => void }) {
  if (!item) {
    return null;
  }

  const topicName = item.topic.name ?? m.live_topic({ n: item.topic.number });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={topicName}
      onClick={onClose}
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm transition-opacity duration-200 starting:opacity-0"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        className="flex w-full max-w-sm flex-col gap-3 rounded-[28px] bg-card p-3 shadow-2xl transition-[opacity,scale] duration-200 ease-(--ease-snappy) [corner-shape:squircle] starting:opacity-0 motion-safe:starting:scale-95"
      >
        {item.photoUrl ? (
          <img
            src={item.photoUrl}
            alt={topicName}
            className="max-h-[70svh] w-full rounded-[16px] bg-muted object-contain [corner-shape:squircle]"
          />
        ) : (
          <div className="flex h-48 items-center justify-center rounded-[16px] bg-muted text-sm text-muted-foreground [corner-shape:squircle]">
            {m.live_no_photo_for_topic()}
          </div>
        )}
        <div className="flex items-center justify-between gap-3 px-2 pb-0.5">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="font-mono text-xs text-muted-foreground tabular-nums">{pad(item.topic.number)}</span>
            <span className="truncate text-sm font-medium">{topicName}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={m.live_close()}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-foreground transition-[scale] duration-150 active:scale-90"
          >
            <IconX aria-hidden size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
