import { IconArrowRight, IconChevronRight, IconClock } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import type { Ballot } from "@/api/ballots.ts";
import type { LiveCompetition, LiveParticipant } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { roundState } from "@/lib/rounds.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";
import { entryReceipt } from "./Finished.logic.ts";
import { clockTime, type LiveView, type NumberedTopic } from "./LivePage.logic.ts";

const pad = (n: number) => String(n).padStart(2, "0");

const viewfinder = [
  "top-0 left-0 border-t border-l",
  "top-0 right-0 border-t border-r",
  "bottom-0 left-0 border-b border-l",
  "bottom-0 right-0 border-b border-r",
] as const;

export function Finished({
  view,
  competition,
  participant,
  ballots,
  now,
}: {
  view: Extract<LiveView, { state: "finished" }>;
  competition: LiveCompetition;
  participant: LiveParticipant;
  ballots: ReadonlyArray<Ballot>;
  now: Date;
}) {
  const locale = getLocale();
  const at = (iso: string) => clockTime(iso, { zone: competition.time_zone, locale, now });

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

      <EntryReceipt competition={competition} participant={participant} topics={view.topics} />

      {openBallots.length > 0 && <VotingCard slug={competition.slug} ballots={openBallots} at={at} />}

      {openBallots.length === 0 && closedBallots.length > 0 && (
        <div className="flex flex-col gap-1 rounded-2xl bg-card px-4 py-4 ring-1 ring-foreground/[0.06] [corner-shape:squircle]">
          <h3 className="text-sm font-semibold">{m.live_voting_closed()}</h3>
          <p className="text-sm text-muted-foreground">{m.live_voting_thanks()}</p>
        </div>
      )}

      <PortalCard slug={competition.slug} participant={participant} />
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

export function VotingCard({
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

function EntryReceipt({
  competition,
  participant,
  topics,
}: {
  competition: LiveCompetition;
  participant: LiveParticipant;
  topics: ReadonlyArray<NumberedTopic>;
}) {
  const receipt = entryReceipt(competition, participant, topics);

  const facts = [
    ...(receipt.number ? [{ label: m.live_entry_number_label(), value: receipt.number, mono: true }] : []),
    ...(receipt.className ? [{ label: m.live_entry_class(), value: receipt.className, mono: false }] : []),
    ...(receipt.division ? [{ label: m.live_entry_division(), value: receipt.division, mono: false }] : []),
  ];

  return (
    <section className="divide-y divide-dashed divide-foreground/15 rounded-3xl bg-card transition-[opacity,transform] duration-300 delay-150 ease-(--ease-snappy) [corner-shape:squircle] starting:opacity-0 motion-safe:starting:translate-y-1.5">
      <div className="flex flex-col gap-0.5 px-4 py-3.5">
        <h3 className="text-xs font-medium text-muted-foreground">{m.live_entry_yours()}</h3>
        <p className="text-lg leading-snug font-semibold text-balance">
          {receipt.email ? receipt.title : <BreakableEmail email={receipt.title} />}
        </p>
        {receipt.email && (
          <p className="text-sm text-muted-foreground">
            <BreakableEmail email={receipt.email} />
          </p>
        )}
      </div>

      {facts.length > 0 && (
        <dl className="px-4 py-2.5">
          {facts.map((fact) => (
            <div key={fact.label} className="flex items-baseline justify-between gap-4 py-1 text-sm">
              <dt className="shrink-0 text-muted-foreground">{fact.label}</dt>
              <dd className={`min-w-0 text-end font-medium text-pretty ${fact.mono ? "font-mono tabular-nums" : ""}`}>
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {receipt.lines.length > 0 && (
        <ul className="px-4 py-2.5">
          {receipt.lines.map((line) => (
            <li key={line.id} className="flex items-baseline justify-between gap-4 py-1 text-sm">
              <span className="min-w-0 font-medium text-pretty">{line.name ?? m.live_topic({ n: line.number })}</span>
              {line.status === "done" ? (
                <span className="shrink-0 font-mono font-medium tabular-nums">
                  <span className="sr-only">{m.live_topic_of({ n: line.number, total: topics.length })}</span>
                  <span aria-hidden>
                    {pad(line.number)}
                    <span className="text-muted-foreground/60">/{pad(topics.length)}</span>
                  </span>
                </span>
              ) : (
                <span className="shrink-0 text-muted-foreground">{m.live_missed()}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// The way on to their saved photos. A guest signs in there with the email they registered with, which takes their
// registration over (ADR-0004), so it comes filled in.
function PortalCard({ slug, participant }: { slug: string; participant: LiveParticipant }) {
  const signedIn = participant.signed_in;

  return (
    <div className="flex flex-col gap-3 px-1">
      <p className="text-center text-sm text-balance text-muted-foreground">
        {signedIn ? m.live_portal_body_signed_in() : m.live_portal_body_guest()}
      </p>
      <Link
        to="/portal/$slug"
        params={{ slug }}
        search={signedIn ? {} : { email: participant.email }}
        className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full border border-[light-dark(#d4d4d4,#3a3935)] bg-[linear-gradient(light-dark(#ffffff,#2c2b28),light-dark(#f3f3f3,#1c1b19))] px-4 text-base font-medium text-foreground no-underline shadow-[inset_0_0_1px_1px_light-dark(rgb(255_255_255/0.95),rgb(255_255_255/0.08)),0_1px_2px_rgb(0_0_0/0.06),0_2px_2px_rgb(0_0_0/0.04)] transition-[scale,background-image,box-shadow,filter] duration-150 ease-(--ease-snappy) active:scale-[0.97] active:bg-[linear-gradient(light-dark(#f7f7f7,#262522),light-dark(#ececec,#171614))] active:shadow-[inset_0_0_1px_1px_light-dark(rgb(255_255_255/0.7),rgb(255_255_255/0.04)),inset_0_1px_2px_rgb(0_0_0/0.12)] motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-[1.03] active:brightness-100"
      >
        {signedIn ? m.live_portal_view() : m.live_portal_access()}
        <IconArrowRight aria-hidden size={18} />
      </Link>
    </div>
  );
}
