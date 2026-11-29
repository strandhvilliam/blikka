import { IconPhoto, IconStarFilled } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { Rating, RatingItem } from "@ui-sdk/react/rating";
import { Toggle, ToggleIcon } from "@ui-sdk/react/toggle";
import {
  type BallotDetail,
  type BallotVote,
  submitBallotMutation,
  unvoteMutation,
  voteMutation,
} from "@/api/ballots.ts";
import type { Caller } from "@/api/caller.ts";
import { errorText } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { FormError } from "@/components/FormError.tsx";
import { dateLocales } from "@/lib/locale.ts";
import { roundState } from "@/lib/rounds.ts";
import { useNow } from "@/lib/useNow.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale } from "@/paraglide/runtime.js";

type Entry = BallotDetail["entries"][number];

const voteError = (error: Error) =>
  errorText(
    error,
    {
      VoteLimitReached: m.vote_error_limit(),
      RoundNotOpen: m.vote_error_closed(),
      BallotSubmitted: m.vote_error_submitted(),
    },
    m.vote_error_failed(),
  );

const rulesText = (rules: RoundRules) => {
  if (rules.method === "rating") {
    return m.vote_rules_rate({ scale: rules.scale });
  }

  const base = rules.max_votes === 1 ? m.vote_rules_pick_one() : m.vote_rules_pick_many({ max: rules.max_votes });

  return rules.favorite ? `${base}${m.vote_rules_plus_favorite()}` : base;
};

export function BallotView({ caller, detail }: { caller: Caller; detail: BallotDetail }) {
  const { ballot, entries, votes } = detail;
  const vote = useMutation(voteMutation(caller, ballot.id));
  const unvote = useMutation(unvoteMutation(caller, ballot.id));
  const submit = useMutation(submitBallotMutation(caller, ballot.id));
  const now = useNow();
  const state = roundState(ballot, now);
  const locked = state !== "Open" || ballot.submitted_at !== null;
  const byEntry = new Map(votes.map((v) => [v.submission_id, v]));
  const error = vote.error ?? unvote.error ?? submit.error;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">{ballot.competition_name}</p>
        <h1 className="text-2xl font-semibold text-balance">{ballot.round_name}</h1>
        <p className="text-sm text-muted-foreground">
          {rulesText(ballot.rules)}. {status(detail, now)}
        </p>
      </header>
      {state === "Draft" ? (
        <p className="text-sm text-muted-foreground">{m.vote_draft_body()}</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">{m.vote_empty()}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {entries.map((entry) => (
            <EntryCard
              key={entry.submission_id}
              entry={entry}
              detail={detail}
              current={byEntry.get(entry.submission_id)}
              disabled={locked || vote.isPending || unvote.isPending}
              onVote={(body) => {
                unvote.reset();
                vote.mutate({ submissionId: entry.submission_id, ...body });
              }}
              onUnvote={() => {
                vote.reset();
                unvote.mutate(entry.submission_id);
              }}
            />
          ))}
        </ul>
      )}
      <FormError>{error && voteError(error)}</FormError>
      {!locked && entries.length > 0 && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
          <p className="me-auto text-sm text-muted-foreground">{progress(detail)}</p>
          <Button
            data-variant="solid"
            disabled={submit.isPending || votes.length === 0}
            onClick={() => submit.mutate()}
          >
            {m.vote_done()}
          </Button>
        </div>
      )}
    </div>
  );
}

function status({ ballot }: BallotDetail, now: Date) {
  const state = roundState(ballot, now);

  if (state === "Draft") {
    return m.vote_status_draft();
  }

  if (state === "Closed") {
    return m.vote_status_closed();
  }

  if (ballot.submitted_at) {
    return m.vote_status_submitted();
  }

  if (ballot.closes_at) {
    const at = new Intl.DateTimeFormat(dateLocales[getLocale()], {
      timeZone: ballot.time_zone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(ballot.closes_at));

    return m.vote_status_open_until({ at });
  }

  return "";
}

function progress({ ballot, entries, votes }: BallotDetail) {
  if (ballot.rules.method === "rating") {
    return m.vote_progress_rated({ voted: votes.length, total: entries.length });
  }

  return m.vote_progress_picked({ voted: votes.length, max: ballot.rules.max_votes });
}

function EntryCard({
  entry,
  detail,
  current,
  disabled,
  onVote,
  onUnvote,
}: {
  entry: Entry;
  detail: BallotDetail;
  current: BallotVote | undefined;
  disabled: boolean;
  onVote: (body: { value?: number; favorite?: boolean }) => void;
  onUnvote: () => void;
}) {
  const { rules } = detail.ballot;
  const label = m.vote_entry({ n: entry.number });

  return (
    <li className="flex flex-col overflow-hidden rounded-xl border border-border bg-card">
      <div className="grid aspect-[4/3] place-items-center bg-muted text-muted-foreground">
        <IconPhoto aria-hidden className="size-8" stroke={1.25} />
      </div>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">{label}</span>
          <span className="truncate text-sm text-muted-foreground">
            {entry.topic_position}. {entry.topic_name}
          </span>
        </div>
        {rules.method === "rating" ? (
          <Rating
            aria-label={m.vote_rating_for({ entry: label })}
            max={rules.scale}
            value={current?.value ?? null}
            disabled={disabled}
            onValueChange={(value) => (value === null ? onUnvote() : onVote({ value }))}
            className="flex"
          >
            <RatingItem />
          </Rating>
        ) : (
          <div className="flex items-center gap-1">
            {rules.favorite && current && (
              <Toggle
                data-variant="ghost"
                aria-label={m.vote_favorite_for({ entry: label })}
                pressed={current.favorite}
                disabled={disabled}
                onPressedChange={(favorite) => onVote({ favorite })}
                className="size-8 border-transparent bg-transparent p-0 text-muted-foreground data-pressed:text-golden-hour"
              >
                <ToggleIcon>
                  <IconStarFilled />
                </ToggleIcon>
              </Toggle>
            )}
            <Toggle
              aria-label={m.vote_pick_for({ entry: label })}
              pressed={current !== undefined}
              disabled={disabled}
              onPressedChange={(picked) => (picked ? onVote({}) : onUnvote())}
              className="data-pressed:border-foreground data-pressed:bg-foreground data-pressed:text-background"
            >
              {current ? m.vote_picked() : m.vote_pick()}
            </Toggle>
          </div>
        )}
      </div>
    </li>
  );
}
