import { IconArrowRight, IconChevronRight, IconClock } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import type { Ballot } from "@/api/ballots.ts";
import { m } from "@/paraglide/messages.js";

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
        <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight">
          <span aria-hidden className="size-2 rounded-full bg-safelight" />
          {m.live_voting_open()}
        </h2>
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
          <Button
            render={<Link to="/e/$slug/vote/$ballotId" params={{ slug, ballotId: single.id }} />}
            className={`h-12 w-full gap-2 border-0 text-base font-medium no-underline shadow-none ${
              single.submitted_at
                ? "[--button-bg:var(--ui-muted)] [--button-bg-hover:color-mix(in_oklab,var(--ui-muted)_80%,transparent)] [--button-fg:var(--ui-foreground)]"
                : "[--button-bg:var(--ui-foreground)] [--button-bg-hover:color-mix(in_oklab,var(--ui-foreground)_90%,transparent)] [--button-fg:var(--ui-background)]"
            }`}
          >
            {single.submitted_at ? m.live_see_votes() : m.live_vote_now()}
            <IconArrowRight aria-hidden size={18} />
          </Button>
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
              <Button
                render={<Link to="/e/$slug/vote/$ballotId" params={{ slug, ballotId: ballot.id }} />}
                className={`h-9 shrink-0 gap-1 border-0 px-3.5 text-xs font-medium no-underline shadow-none ${
                  ballot.submitted_at
                    ? "ring-1 ring-foreground/10 [--button-bg:var(--ui-card)] [--button-bg-hover:color-mix(in_oklab,var(--ui-card)_80%,transparent)] [--button-fg:var(--ui-foreground)]"
                    : "[--button-bg:var(--ui-foreground)] [--button-bg-hover:color-mix(in_oklab,var(--ui-foreground)_90%,transparent)] [--button-fg:var(--ui-background)]"
                }`}
              >
                {ballot.submitted_at ? m.live_view() : m.live_vote()}
                <IconChevronRight aria-hidden size={14} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
