import { IconArrowDown, IconArrowUp } from "@tabler/icons-react";
import { Link } from "@tanstack/react-router";
import { formatDistanceStrict } from "date-fns";
import { memo, useMemo } from "react";
import { Button } from "@ui-sdk/react/button";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Participant, ParticipantSorting } from "@/api/participants.ts";
import type { Topic } from "@/api/topics.ts";
import { StatusPill } from "@/components/StatusPill.tsx";
import { position } from "@/lib/format.ts";
import { participantStates, stateTones, topicStripe } from "@/lib/participantState.ts";
import { formatReference } from "@/lib/reference.ts";
import { formatIn } from "@/lib/timeZone.ts";
import type { SortKey } from "./participantSearch.ts";
import { fullName } from "@/lib/names.ts";

// Phones keep the number, the name and the topics, and the email joins on wide screens, where two people with one
// name are told apart. The class column is there only in events that have classes or divisions.
const columns =
  "grid grid-cols-[3.5rem_minmax(0,1fr)_7rem] items-center gap-x-3 sm:gap-x-4 px-5 sm:grid-cols-[5rem_minmax(0,1fr)_10rem_17rem_8.5rem] sm:group-data-grouped:grid-cols-[5rem_minmax(0,1.2fr)_minmax(0,1fr)_10rem_17rem_8.5rem] xl:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1.2fr)_10rem_17rem_8.5rem] xl:group-data-grouped:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_10rem_17rem_8.5rem]";

// "12 May, 18:44", with the year only when it isn't this one.
const dateTime = (date: Date, timeZone: string, now: Date) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    ...(date.getFullYear() !== now.getFullYear() && { year: "numeric" }),
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);

export function ParticipantsTable({
  participants,
  // The row number of the first participant on this page, among all that match.
  first,
  total,
  competition,
  topics,
  classes,
  divisions,
  sorting,
  onSort,
  live,
  now,
}: {
  participants: ReadonlyArray<Participant>;
  first: number;
  total: number;
  competition: Competition;
  topics: ReadonlyArray<Topic>;
  classes: ReadonlyArray<Class>;
  divisions: ReadonlyArray<Division>;
  sorting: ParticipantSorting;
  onSort: (sorting: ParticipantSorting) => void;
  live: boolean;
  now: Date;
}) {
  const grouped = classes.length > 0 || divisions.length > 0;

  const groupOf = useMemo(() => {
    const className = new Map(classes.map((entry) => [entry.id, entry.name]));
    const divisionName = new Map(divisions.map((entry) => [entry.id, entry.name]));

    return (participant: Participant) =>
      [
        participant.class_id && className.get(participant.class_id),
        participant.division_id && divisionName.get(participant.division_id),
      ]
        .filter(Boolean)
        .join(" / ");
  }, [classes, divisions]);

  const topicsOf = useMemo(() => {
    const byClass = new Map(
      classes.map((entry) => [
        entry.id,
        topics.slice(entry.first_position - 1, entry.first_position - 1 + entry.topic_count),
      ]),
    );

    return (classId: string | null) => (classId && byClass.get(classId)) || topics;
  }, [classes, topics]);

  const header = (key: SortKey, label: string, className = "") => (
    <SortHeader label={label} sortKey={key} sorting={sorting} onSort={onSort} className={className} />
  );

  return (
    <div
      role="table"
      aria-label="Participants"
      aria-rowcount={total + 1}
      data-grouped={grouped || undefined}
      className="group text-sm"
    >
      <div role="rowgroup">
        <div
          role="row"
          aria-rowindex={1}
          className={`${columns} h-9 border-b border-border bg-page text-xs font-medium text-muted-foreground`}
        >
          {header("reference", "No.")}
          {header("name", "Participant")}
          <span role="columnheader" className="max-xl:hidden">
            Email
          </span>
          {grouped && (
            <span role="columnheader" className="max-sm:hidden">
              {classes.length > 0 && divisions.length > 0
                ? "Class / Division"
                : classes.length > 0
                  ? "Class"
                  : "Division"}
            </span>
          )}
          {header("topics", "Topics")}
          <span role="columnheader" className="max-sm:hidden">
            Status
          </span>
          {header("last_submitted_at", "Latest upload", "justify-self-end max-sm:hidden")}
        </div>
      </div>
      <div role="rowgroup">
        {participants.map((participant, index) => (
          <Row
            key={participant.id}
            rowIndex={first + index + 2}
            participant={participant}
            competition={competition}
            group={grouped ? groupOf(participant) : null}
            topics={topicsOf(participant.class_id)}
            live={live}
            now={now}
          />
        ))}
      </div>
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  sorting,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sorting: ParticipantSorting;
  onSort: (sorting: ParticipantSorting) => void;
  className: string;
}) {
  const descending = sorting.startsWith("-");
  const active = sorting === sortKey || sorting === `-${sortKey}`;
  const Arrow = descending ? IconArrowDown : IconArrowUp;

  return (
    <span
      role="columnheader"
      aria-sort={active ? (descending ? "descending" : "ascending") : undefined}
      className={className}
    >
      <Button
        data-variant="ghost"
        className={`-mx-1.5 h-7 gap-1 px-1.5 text-xs font-medium ${active ? "text-foreground" : "text-muted-foreground"}`}
        onClick={() => onSort(active && !descending ? `-${sortKey}` : sortKey)}
      >
        {label}
        {active && <Arrow aria-hidden className="size-3.5" />}
      </Button>
    </span>
  );
}

const Row = memo(function Row({
  rowIndex,
  participant,
  competition,
  group,
  topics,
  live,
  now,
}: {
  rowIndex: number;
  participant: Participant;
  competition: Competition;
  group: string | null;
  topics: ReadonlyArray<Topic>;
  live: boolean;
  now: Date;
}) {
  const done = participant.topics.filter((status) => status === "done").length;
  const last = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;

  return (
    <div
      role="row"
      aria-rowindex={rowIndex}
      className={`${columns} relative min-h-10 border-b border-border py-2 [contain-intrinsic-size:auto_2.5rem] [content-visibility:auto] last:border-0 hover:bg-muted/40 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring`}
    >
      <span role="cell" className="font-mono text-xs tabular-nums">
        {formatReference(competition, participant.reference)}
      </span>
      <span role="cell" className="min-w-0 truncate">
        <Link
          to="/dashboard/$organizationId/events/$competitionId/participants/$participantId"
          params={{
            organizationId: competition.organization_id,
            competitionId: competition.id,
            participantId: participant.id,
          }}
          className="font-medium no-underline outline-none after:absolute after:inset-0"
        >
          {fullName(participant) || participant.email}
        </Link>
      </span>
      <span role="cell" className="truncate text-muted-foreground max-xl:hidden">
        {fullName(participant) && participant.email}
      </span>
      {group !== null && (
        <span role="cell" className="truncate max-sm:hidden">
          {group}
        </span>
      )}
      <span role="cell" className="flex items-center gap-3">
        {participant.status === "not_registered" ? (
          // One plain bar, not segments: until they register they may still pick a class with fewer topics.
          <span
            aria-hidden
            className="me-[calc(5ch+0.75rem)] h-1 min-w-0 flex-1 rounded-[1px] bg-muted-foreground/18"
          />
        ) : (
          participant.topics.length > 0 && (
            <>
              <span
                aria-hidden
                className="h-1 min-w-0 flex-1 rounded-[1px]"
                style={{ backgroundImage: topicStripe(participant.topics) }}
              />
              <span className="min-w-[5ch] text-end font-mono text-xs whitespace-nowrap tabular-nums">
                {done}
                <span className="text-muted-foreground">/{participant.topics.length}</span>
              </span>
            </>
          )
        )}
      </span>
      <span role="cell" className="min-w-0 max-sm:hidden">
        <Status participant={participant} topics={topics} sequence={competition.topics_in_sequence} now={now} />
      </span>
      <span role="cell" className="text-end whitespace-nowrap tabular-nums max-sm:hidden">
        {/* "6 months ago" on every row says nothing once it's over, so the clock time takes over. */}
        {last ? (
          <time dateTime={last.toISOString()} title={formatIn(last, competition.time_zone)} className="tabular-nums">
            {live ? formatDistanceStrict(last, now, { addSuffix: true }) : dateTime(last, competition.time_zone, now)}
          </time>
        ) : (
          "—"
        )}
      </span>
    </div>
  );
});

const timeLeft = (until: Date, now: Date) => {
  const minutes = Math.ceil((until.getTime() - now.getTime()) / 60_000);

  if (minutes < 60) {
    return `${minutes} min left`;
  }

  const hours = Math.floor(minutes / 60);

  return minutes % 60 === 0 ? `${hours} h left` : `${hours} h ${minutes % 60} min left`;
};

// The pill carries the state, and the text after it what they're on: the topic in a sequence, or how many are open,
// and how long they have.
function Status({
  participant,
  topics,
  sequence,
  now,
}: {
  participant: Participant;
  topics: ReadonlyArray<Topic>;
  sequence: boolean;
  now: Date;
}) {
  const state = participant.status;
  const missed = state === "finished" ? participant.topics.filter((status) => status === "missed").length : 0;
  const open = participant.topics.flatMap((status, index) => (status === "open" ? [index] : []));
  const until = participant.open_until ? new Date(participant.open_until) : null;
  const soon = until !== null && until.getTime() - now.getTime() < 10 * 60_000;
  const current = topics[open[0] ?? -1];

  return (
    <span className="flex min-w-0 items-center gap-2">
      {missed > 0 ? (
        <StatusPill tone="warning">{missed} missed</StatusPill>
      ) : (
        <StatusPill tone={stateTones[state]}>
          {participantStates.find((entry) => entry.value === state)?.label}
        </StatusPill>
      )}
      {state === "not_registered" || state === "finished" || open.length === 0 ? null : (
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 truncate">
            {sequence && current ? (
              <>
                <span className="me-1.5 font-mono text-xs text-muted-foreground">{position(current.position)}</span>
                {current.name}
              </>
            ) : (
              `${open.length} open`
            )}
          </span>
          {until && until > now && (
            <span
              className={`shrink-0 text-xs whitespace-nowrap ${soon ? "text-golden-hour-ink" : "text-muted-foreground"}`}
            >
              {timeLeft(until, now)}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
