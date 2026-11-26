import { IconArrowDown, IconArrowUp, IconSearch, IconUsers } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute } from "@tanstack/react-router";
import { formatDistanceStrict } from "date-fns";
import { memo, useDeferredValue, useMemo, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { classesQuery } from "@/api/classes.ts";
import { isApiError } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { type Participant, createParticipantMutation, participantsQuery } from "@/api/participants.ts";
import { type Topic, topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { Counter } from "@/components/Counter.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { SearchField } from "@/components/SearchField.tsx";
import { StatusPill, type StatusTone } from "@/components/StatusPill.tsx";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import {
  type ParticipantState,
  type Sort,
  type SortKey,
  findParticipants,
  participantStates,
  stateOf,
  topicStripe,
} from "@/lib/participantState.ts";
import { formatReference, parseReference } from "@/lib/reference.ts";
import { useNow } from "@/lib/useNow.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/participants")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(participantsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(divisionsQuery(params.competitionId)),
    ]),
  component: Participants,
});

type Filter = ParticipantState | "all";

const ALL = "all";
const NONE = "none";

const inGroup = (id: string | null, value: string) => value === ALL || (value === NONE ? id === null : id === value);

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

const clock = (date: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, timeStyle: "short" }).format(date);

function Participants() {
  const { competition, organization } = Route.useRouteContext();
  const canWrite = organization.permissions.includes("participants:write");
  const live = competitionStatus(competition) === "Live";
  const refetchInterval = live ? 30_000 : false;

  const { data: participants, dataUpdatedAt } = useSuspenseQuery({
    ...participantsQuery(competition.id),
    refetchInterval,
  });

  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [classId, setClassId] = useState(ALL);
  const [divisionId, setDivisionId] = useState(ALL);
  const [sort, setSort] = useState<Sort>({ key: "number", descending: false });
  const query = useDeferredValue(search);
  const now = useNow();

  // The status counts follow the class and division picked, so they answer "how many juniors have finished".
  const inGroups = useMemo(
    () =>
      participants.filter(
        (participant) => inGroup(participant.class_id, classId) && inGroup(participant.division_id, divisionId),
      ),
    [participants, classId, divisionId],
  );

  const stateById = useMemo(
    () => new Map(inGroups.map((participant) => [participant.id, stateOf(participant)])),
    [inGroups],
  );

  const counts = Map.groupBy(stateById.values(), (state) => state);

  const shown = useMemo(
    () =>
      findParticipants(inGroups, competition.reference_prefix, query, sort).filter(
        (participant) => filter === "all" || stateById.get(participant.id) === filter,
      ),
    [inGroups, competition.reference_prefix, query, sort, filter, stateById],
  );

  const header = (key: SortKey, label: string, className = "") => (
    <SortHeader label={label} sortKey={key} sort={sort} onSort={setSort} className={className} />
  );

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

  const grouped = classes.length > 0 || divisions.length > 0;

  return (
    <>
      <PageHeader
        title={
          <>
            Participants
            {participants.length > 0 && (
              <span className="ms-2 align-[0.125rem] font-mono text-sm font-normal text-muted-foreground">
                {participants.length}
              </span>
            )}
          </>
        }
      >
        {canWrite && <AddParticipant competition={competition} classes={classes} divisions={divisions} />}
      </PageHeader>
      {participants.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <SearchField
            label="Find by number, name or email"
            value={search}
            onChange={setSearch}
            shortcut="/"
            className="flex-1 basis-full sm:basis-64"
          />
          <StatusFilter
            options={[
              { value: "all", label: "All statuses", count: inGroups.length },
              ...participantStates
                // Only events that add people in advance have anyone waiting to register.
                .filter(
                  (state) =>
                    state.value !== "not-registered" || participants.some((participant) => !participant.registered_at),
                )
                .map((state) => ({ ...state, count: counts.get(state.value)?.length ?? 0 })),
            ]}
            value={filter}
            onValueChange={setFilter}
          />
          {classes.length > 0 && (
            <GroupFilter
              label="Class"
              all="All classes"
              none={participants.some((participant) => !participant.class_id) ? "No class" : null}
              items={classes}
              value={classId}
              onValueChange={setClassId}
            />
          )}
          {divisions.length > 0 && (
            <GroupFilter
              label="Division"
              all="All divisions"
              none={participants.some((participant) => !participant.division_id) ? "No division" : null}
              items={divisions}
              value={divisionId}
              onValueChange={setDivisionId}
            />
          )}
          {refetchInterval && (
            <span className="ms-auto shrink-0 ps-2 text-xs text-muted-foreground max-sm:hidden">
              Updated{" "}
              <time dateTime={new Date(dataUpdatedAt).toISOString()}>
                {clock(new Date(dataUpdatedAt), competition.time_zone)}
              </time>
            </span>
          )}
        </div>
      )}
      <Card className="overflow-hidden">
        {participants.length === 0 ? (
          <EmptyState
            icon={IconUsers}
            title="No one has registered yet"
            description={
              competition.published_at
                ? "Participants show up here as they register. Share the event page to get them in."
                : "Publish the event in Settings to let participants register."
            }
          />
        ) : shown.length === 0 ? (
          <EmptyState icon={IconSearch} title="No one matches" description="Try another number, name or filter." />
        ) : (
          <div
            role="table"
            aria-label="Participants"
            aria-rowcount={shown.length + 1}
            data-grouped={grouped || undefined}
            className="group text-sm"
          >
            <div role="rowgroup">
              <div
                role="row"
                className={`${columns} h-9 border-b border-border bg-page text-xs font-medium text-muted-foreground`}
              >
                {header("number", "No.")}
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
                {header("now", "Status", "max-sm:hidden")}
                {header("last", "Latest upload", "justify-self-end max-sm:hidden")}
              </div>
            </div>
            <div role="rowgroup">
              {shown.map((participant) => (
                <Row
                  key={participant.id}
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
        )}
      </Card>
    </>
  );
}

function SortHeader({
  label,
  sortKey,
  sort,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  sort: Sort;
  onSort: (sort: Sort) => void;
  className: string;
}) {
  const active = sort.key === sortKey;
  const Arrow = sort.descending ? IconArrowDown : IconArrowUp;

  return (
    <span
      role="columnheader"
      aria-sort={active ? (sort.descending ? "descending" : "ascending") : undefined}
      className={className}
    >
      <Button
        data-variant="ghost"
        className={`-mx-1.5 h-7 gap-1 px-1.5 text-xs font-medium ${active ? "text-foreground" : "text-muted-foreground"}`}
        onClick={() => onSort({ key: sortKey, descending: active && !sort.descending })}
      >
        {label}
        {active && <Arrow aria-hidden className="size-3.5" />}
      </Button>
    </span>
  );
}

function StatusFilter({
  options,
  value,
  onValueChange,
}: {
  options: Array<{ value: Filter; label: string; count: number }>;
  value: Filter;
  onValueChange: (value: Filter) => void;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => onValueChange(options.find((option) => option.value === next)?.value ?? "all")}
    >
      <SelectTrigger aria-label="Status" className="w-auto min-w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span className="flex w-full items-baseline justify-between gap-6">
              {option.label}
              <Count value={option.count} />
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function GroupFilter({
  label,
  all,
  none,
  items,
  value,
  onValueChange,
}: {
  label: string;
  all: string;
  none: string | null;
  items: ReadonlyArray<{ id: string; name: string }>;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const options = [
    { value: ALL, label: all },
    ...items.map((item) => ({ value: item.id, label: item.name })),
    ...(none ? [{ value: NONE, label: none }] : []),
  ];

  return (
    <Select items={options} value={value} onValueChange={(next) => onValueChange(next ?? ALL)}>
      <SelectTrigger aria-label={label} className="w-auto min-w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Count({ value }: { value: number }) {
  return (
    <span className="ms-1 font-mono text-xs text-muted-foreground tabular-nums">
      <Counter value={value} />
    </span>
  );
}

const Row = memo(function Row({
  participant,
  competition,
  group,
  topics,
  live,
  now,
}: {
  participant: Participant;
  competition: Competition;
  group: string | null;
  topics: ReadonlyArray<Topic>;
  live: boolean;
  now: Date;
}) {
  const state = stateOf(participant);
  const done = participant.topics.filter((status) => status === "done").length;
  const last = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;

  return (
    <div
      role="row"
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
          {participant.name || participant.email}
        </Link>
      </span>
      <span role="cell" className="truncate text-muted-foreground max-xl:hidden">
        {participant.name && participant.email}
      </span>
      {group !== null && (
        <span role="cell" className="truncate max-sm:hidden">
          {group}
        </span>
      )}
      <span role="cell" className="flex items-center gap-3">
        {state === "not-registered" ? (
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
        <Status
          participant={participant}
          state={state}
          topics={topics}
          sequence={competition.topics_in_sequence}
          now={now}
        />
      </span>
      <span role="cell" className="text-end whitespace-nowrap tabular-nums max-sm:hidden">
        {/* "6 months ago" on every row says nothing once it's over, so the clock time takes over. */}
        {last ? (
          <time
            dateTime={last.toISOString()}
            title={new Intl.DateTimeFormat("en-GB", {
              timeZone: competition.time_zone,
              dateStyle: "medium",
              timeStyle: "short",
            }).format(last)}
            className="tabular-nums"
          >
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

// The pills the event and round badges use: dashed for not yet in, Live's dot while they're out shooting.
const stateTones = {
  "not-registered": "draft",
  "not-started": "upcoming",
  working: "live",
  finished: "success",
} satisfies Record<ParticipantState, StatusTone>;

// The pill carries the state, and the text after it what they're on: the topic in a sequence, or how many are open,
// and how long they have.
function Status({
  participant,
  state,
  topics,
  sequence,
  now,
}: {
  participant: Participant;
  state: ParticipantState;
  topics: ReadonlyArray<Topic>;
  sequence: boolean;
  now: Date;
}) {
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
      {state === "not-registered" || state === "finished" || open.length === 0 ? null : (
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="min-w-0 truncate">
            {sequence && current ? (
              <>
                <span className="me-1.5 font-mono text-xs text-muted-foreground">
                  {String(current.position).padStart(2, "0")}
                </span>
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

const LATER = "later";

// Class or division for someone added in advance. Left open, they pick it when they register.
function GroupSelect({
  label,
  items,
  value,
  onValueChange,
}: {
  label: string;
  items: ReadonlyArray<{ id: string; name: string }>;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const options = [
    { value: LATER, label: "They pick when they register" },
    ...items.map((item) => ({ value: item.id, label: item.name })),
  ];

  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={options} value={value} onValueChange={(next) => onValueChange(next ?? LATER)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

const addError = (error: Error) => {
  if (isApiError(error, "AlreadyRegistered")) {
    return "Someone in this event already has that email.";
  }

  if (isApiError(error, "ReferenceTaken")) {
    return "Someone in this event already has that number.";
  }

  if (isApiError(error, "ReferenceRequired")) {
    return "Give them the number on their card.";
  }

  return "Couldn't add them. Try again.";
};

function AddParticipant({
  competition,
  classes,
  divisions,
}: {
  competition: ReturnType<typeof Route.useRouteContext>["competition"];
  classes: ReadonlyArray<{ id: string; name: string }>;
  divisions: ReadonlyArray<{ id: string; name: string }>;
}) {
  const create = useMutation(createParticipantMutation(competition.id));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [number, setNumber] = useState("");
  const [classId, setClassId] = useState(LATER);
  const [divisionId, setDivisionId] = useState(LATER);
  const typed = competition.reference_mode === "typed";
  const reference = parseReference(competition.reference_prefix, number);

  const reset = () => {
    setName("");
    setEmail("");
    setNumber("");
    setClassId(LATER);
    setDivisionId(LATER);
    create.reset();
  };

  return (
    <Dialog
      open={open}
      // Cleared on opening, since a successful add closes it without passing through here.
      onOpenChange={(next) => {
        if (next) {
          reset();
        }

        setOpen(next);
      }}
    >
      <DialogTrigger>Add participant</DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>Add participant</DialogTitle>
        <DialogDescription>
          For people who have a ticket or card before the event. They show as Not registered until they register with
          this email and number.
        </DialogDescription>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(
              {
                name: name.trim(),
                email: email.trim(),
                ...(reference !== null && { reference }),
                class_id: classId === LATER ? null : classId,
                division_id: divisionId === LATER ? null : divisionId,
              },
              { onSuccess: () => setOpen(false) },
            );
          }}
          onChange={() => create.isError && create.reset()}
        >
          <Field>
            <FieldLabel>Name</FieldLabel>
            <Input autoFocus autoComplete="off" required maxLength={100} value={name} onValueChange={setName} />
          </Field>
          <Field>
            <FieldLabel>Email</FieldLabel>
            <Input type="email" autoComplete="off" required maxLength={254} value={email} onValueChange={setEmail} />
          </Field>
          <Field invalid={number !== "" && reference === null ? true : undefined}>
            <FieldLabel>Participant number{typed ? "" : " (optional)"}</FieldLabel>
            <ReferenceInput
              prefix={competition.reference_prefix}
              value={number}
              onChange={setNumber}
              required={typed}
            />
            {number !== "" && reference === null ? (
              <FieldError>Numbers start at 1.</FieldError>
            ) : (
              <FieldDescription>
                {typed
                  ? "The number on the card or ticket you give them."
                  : "Leave it empty to give them the next one."}
              </FieldDescription>
            )}
          </Field>
          {classes.length > 0 && (
            <GroupSelect label="Class" items={classes} value={classId} onValueChange={setClassId} />
          )}
          {divisions.length > 0 && (
            <GroupSelect label="Division" items={divisions} value={divisionId} onValueChange={setDivisionId} />
          )}
          {create.isError && (
            <p role="alert" className="text-sm text-destructive">
              {addError(create.error)}
            </p>
          )}
          <Button
            type="submit"
            data-variant="solid"
            className="self-end"
            disabled={
              create.isPending ||
              !name.trim() ||
              !email.trim() ||
              (typed ? reference === null : number !== "" && reference === null)
            }
          >
            Add participant
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
