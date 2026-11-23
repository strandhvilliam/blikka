import { IconChevronRight, IconUsers } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useRouter } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { QRCodeSVG } from "qrcode.react";
import { type ComponentProps, type ReactNode, useSyncExternalStore } from "react";
import { Button } from "@ui-sdk/react/button";
import { isApiError } from "@/api/client.ts";
import { type Competition, updateCompetitionMutation } from "@/api/competitions.ts";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { type Participant, participantsQuery } from "@/api/participants.ts";
import { type Round, roundsQuery } from "@/api/rounds.ts";
import { type Topic, topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { Counter } from "@/components/Counter.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { RoundStateBadge } from "@/components/RoundStateBadge.tsx";
import { SetupPreview, draftOf } from "@/components/SetupPreview.tsx";
import { stamp } from "@/components/SetupPreview.logic.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { describeRules, roundState, voterLabels } from "@/lib/rounds.ts";
import type { SetupQuestion } from "@/lib/setupQuestions.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { useNow } from "@/lib/useNow.ts";
import { formatReference, referenceModes } from "@/lib/reference.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(participantsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
      context.queryClient.ensureQueryData(divisionsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(roundsQuery(params.competitionId)),
    ]),
  component: Event,
});

const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });

function Event() {
  const { competition, organization } = Route.useRouteContext();
  const refetchInterval = competitionStatus(competition) === "Live" ? 30_000 : false;
  const { data: participants } = useSuspenseQuery({ ...participantsQuery(competition.id), refetchInterval });
  const { data: topics } = useSuspenseQuery({ ...topicsQuery(competition.id), refetchInterval });

  const { data: rounds } = useSuspenseQuery({
    ...roundsQuery(competition.id),
    refetchInterval: (query) => (query.state.data?.some((round) => roundState(round) === "Open") ? 30_000 : false),
  });

  return (
    <>
      <PageHeader title="Overview" />
      {competition.published_at ? (
        <Published
          competition={competition}
          // People added in advance don't count until they register.
          participants={participants.filter((participant) => participant.registered_at)}
          topics={topics}
          rounds={rounds}
        />
      ) : (
        <Draft
          competition={competition}
          topics={topics}
          canWrite={organization.permissions.includes("competitions:write")}
        />
      )}
    </>
  );
}

function Published({
  competition,
  participants,
  topics,
  rounds,
}: {
  competition: Competition;
  participants: Participant[];
  topics: Topic[];
  rounds: Round[];
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const toParticipants = <Link to="/dashboard/$organizationId/events/$competitionId/participants" params={params} />;

  if (participants.length === 0) {
    return (
      <>
        <EventLinkCard competition={competition} />
        <Card>
          <EmptyState
            icon={IconUsers}
            title="No one has registered yet"
            description="Share the link or print the QR code. Registrations and submissions show up here as people register."
          />
        </Card>
      </>
    );
  }

  return (
    <>
      <EventLinkCard competition={competition} />
      <div className="grid gap-3 lg:grid-cols-3">
        <Panel title="Registrations" link={toParticipants} className="lg:col-span-2">
          <Registrations competition={competition} participants={participants} />
        </Panel>
        <Panel title="Newest participants" link={toParticipants}>
          <Latest participants={participants} timeZone={competition.time_zone} />
        </Panel>
      </div>
      <Panel
        title="Submissions by topic"
        link={<Link to="/dashboard/$organizationId/events/$competitionId/topics" params={params} />}
      >
        <ByTopic topics={topics} participants={participants.length} />
      </Panel>
      {(rounds.length > 0 || competitionStatus(competition) === "Ended") && (
        <Panel
          title="Judging"
          link={<Link to="/dashboard/$organizationId/events/$competitionId/judging" params={params} />}
        >
          <Judging competition={competition} rounds={rounds} />
        </Panel>
      )}
    </>
  );
}

function Panel({
  title,
  link,
  className = "",
  children,
}: {
  title: string;
  link: ComponentProps<typeof Button>["render"];
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={`flex flex-col overflow-hidden ${className}`}>
      <div className="flex h-12 items-center gap-2 border-b border-border px-5">
        <h2 className="font-semibold">{title}</h2>
        <Button
          aria-label={`Open ${title.toLowerCase()}`}
          className="ms-auto size-7 border-transparent bg-transparent p-0 text-muted-foreground no-underline hover:bg-muted hover:text-foreground"
          render={link}
        >
          <IconChevronRight aria-hidden />
        </Button>
      </div>
      <div className="flex flex-1 flex-col">{children}</div>
    </Card>
  );
}

function windowState(competition: Competition, now: Date) {
  const opens = competition.opens_at ? new Date(competition.opens_at) : null;
  const closes = competition.closes_at ? new Date(competition.closes_at) : null;

  if (closes && closes <= now) {
    return { word: "Closed", dot: "bg-muted-foreground", detail: `Closed ${ago(competition.closes_at!)}` };
  }

  if (!opens || opens > now) {
    return {
      word: "Not open",
      dot: "bg-blue-hour",
      detail: opens ? `Opens ${ago(competition.opens_at!)}` : "No opening time set",
    };
  }

  return {
    word: "Open",
    dot: "bg-safelight",
    detail: closes ? `Closes ${ago(competition.closes_at!)}` : "No deadline",
  };
}

const noSubscription = () => () => {};

function EventLinkCard({ competition }: { competition: Competition }) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const path = `/e/${competition.slug}`;

  const origin = useSyncExternalStore(
    noSubscription,
    () => window.location.origin,
    () => "",
  );

  const state = windowState(competition, useNow());
  const at = (iso: string | null) => (iso ? formatIn(new Date(iso), competition.time_zone) : "Not set");

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border py-4 ps-5 pe-4">
        <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${state.dot}`} />
        <h2 className="text-lg font-semibold">{state.word}</h2>
        <span className="text-muted-foreground">{state.detail}</span>
        <Button
          className="ms-auto no-underline"
          render={<Link to="/dashboard/$organizationId/events/$competitionId/settings" params={params} />}
        >
          Change times
        </Button>
      </div>
      <div className="flex flex-col gap-6 p-5 sm:flex-row">
        <div className="grid size-36 shrink-0 place-items-center rounded-[10px] border border-border bg-white p-2 max-sm:hidden">
          {origin && <QRCodeSVG value={origin + path} size={124} marginSize={0} title="Event page QR code" />}
        </div>
        <dl className="grid flex-1 grid-cols-1 content-start gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
          <Detail label="Link" className="sm:col-span-2">
            <a href={path} target="_blank" rel="noreferrer" className="font-mono text-sm wrap-anywhere">
              {origin.replace(/^https?:\/\//, "")}
              {path}
            </a>
          </Detail>
          <Detail label="Published">
            <span className="font-mono text-xs">{at(competition.published_at)}</span>
          </Detail>
          <Detail label="Time zone">{competition.time_zone.replaceAll("_", " ")}</Detail>
          <Detail label="Opens">
            <span className="font-mono text-xs">{at(competition.opens_at)}</span>
          </Detail>
          <Detail label="Closes">
            <span className="font-mono text-xs">{at(competition.closes_at)}</span>
          </Detail>
        </dl>
      </div>
    </Card>
  );
}

function Detail({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const DAYS = 14;

const dayKey = (date: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);

const dayLabel = (key: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(key));

const lastDays = (competition: Competition, now: Date) => {
  const closes = competition.closes_at ? new Date(competition.closes_at) : null;
  const end = new Date(dayKey(closes && closes < now ? closes : now, competition.time_zone));

  return Array.from({ length: DAYS }, (_, i) => {
    const day = new Date(end);
    day.setUTCDate(end.getUTCDate() - (DAYS - 1 - i));

    return day.toISOString().slice(0, 10);
  });
};

function Registrations({ competition, participants }: { competition: Competition; participants: Participant[] }) {
  const days = lastDays(competition, useNow());
  const perDay = new Map(days.map((day) => [day, 0]));

  for (const participant of participants) {
    const day = dayKey(new Date(participant.registered_at ?? participant.created_at), competition.time_zone);
    const count = perDay.get(day);

    if (count !== undefined) {
      perDay.set(day, count + 1);
    }
  }

  const counts = days.map((day) => ({ day, count: perDay.get(day) ?? 0 }));
  const most = Math.max(1, ...counts.map((c) => c.count));
  const inRange = counts.reduce((sum, c) => sum + c.count, 0);
  const guests = participants.filter((participant) => !participant.signed_in).length;

  return (
    <div className="flex flex-1 flex-col gap-5 p-5">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div className="flex flex-col">
          <span className="font-mono text-3xl font-medium tracking-tight">
            <Counter value={participants.length} />
          </span>
          <span className="text-sm text-muted-foreground">participants</span>
        </div>
        <div className="flex flex-col">
          <span className="font-mono text-base">
            <Counter value={participants.length - guests} />
          </span>
          <span className="text-sm text-muted-foreground">with an account</span>
        </div>
        <div className="flex flex-col">
          <span className="font-mono text-base">
            <Counter value={guests} />
          </span>
          <span className="text-sm text-muted-foreground">guests</span>
        </div>
      </div>
      <figure className="flex flex-1 flex-col gap-2">
        <figcaption className="text-xs text-muted-foreground">
          Registrations per day, last {DAYS} days <span className="font-mono">({inRange})</span>
        </figcaption>
        <div
          role="img"
          aria-label={`Registrations per day: ${counts.map((c) => `${dayLabel(c.day)} ${c.count}`).join(", ")}`}
          className="flex min-h-24 flex-1 items-end gap-0.5 border-b border-border"
        >
          {counts.map(({ day, count }) => (
            <div key={day} className="group relative flex h-full flex-1 items-end justify-center">
              <div
                className={`w-full max-w-6 rounded-t-[4px] ${count ? "bg-foreground/80 group-hover:bg-foreground" : ""}`}
                style={{ height: `${(count / most) * 100}%` }}
              />
              <span className="pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-md bg-foreground px-2 py-1 font-mono text-[0.6875rem] whitespace-nowrap text-background group-hover:block">
                {dayLabel(day)} · {count}
              </span>
            </div>
          ))}
        </div>
        <div className="flex justify-between font-mono text-[0.6875rem] text-muted-foreground">
          <span>{dayLabel(days[0]!)}</span>
          <span>{dayLabel(days[DAYS - 1]!)}</span>
        </div>
      </figure>
    </div>
  );
}

const shortAgo = (iso: string, now: Date, timeZone: string) => {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);

  if (minutes < 60) {
    return `${Math.max(minutes, 1)}m`;
  }

  if (minutes < 24 * 60) {
    return `${Math.floor(minutes / 60)}h`;
  }

  if (minutes < 7 * 24 * 60) {
    return `${Math.floor(minutes / (24 * 60))}d`;
  }

  return new Intl.DateTimeFormat("en-GB", { timeZone, day: "numeric", month: "short", year: "numeric" }).format(
    new Date(iso),
  );
};

function Latest({ participants, timeZone }: { participants: Participant[]; timeZone: string }) {
  const now = useNow();
  const registeredAt = (participant: Participant) => participant.registered_at ?? participant.created_at;
  const latest = participants.toSorted((a, b) => registeredAt(b).localeCompare(registeredAt(a))).slice(0, 6);

  return (
    <ul className="divide-y divide-border">
      {latest.map((participant) => (
        <li key={participant.id} className="flex items-center gap-3 px-5 py-2.5">
          <span
            aria-hidden
            className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground uppercase"
          >
            {(participant.name || participant.email).trim().charAt(0)}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">{participant.name || participant.email}</span>
            <span className="text-xs text-muted-foreground">{participant.signed_in ? "Account" : "Guest"}</span>
          </div>
          <span className="shrink-0 font-mono text-[0.6875rem] text-muted-foreground">
            {shortAgo(registeredAt(participant), now, timeZone)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function ByTopic({ topics, participants }: { topics: Topic[]; participants: number }) {
  return (
    <ol className="grid gap-x-10 gap-y-4 p-5 lg:grid-cols-2">
      {topics.map((topic, index) => {
        const done = topic.submissions;

        return (
          <li key={topic.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline gap-3 text-sm">
              <span className="w-5 shrink-0 text-end font-mono text-xs text-muted-foreground">
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{topic.name}</span>
              <span className="font-mono text-xs text-muted-foreground">
                <Counter value={done} />/<Counter value={participants} />
              </span>
            </div>
            <div className="ms-8 h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-foreground/80"
                style={{ width: `${participants ? (done / participants) * 100 : 0}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Judging({ competition, rounds }: { competition: Competition; rounds: Round[] }) {
  if (rounds.length === 0) {
    return (
      <p className="px-5 py-4 text-sm text-muted-foreground">
        Submissions have closed. Set up a round for a jury or the participants to vote on the photos.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border">
      {rounds.map((round) => (
        <li key={round.id} className="relative flex items-center gap-3 px-5 py-2.5 hover:bg-muted/40">
          <div className="flex min-w-0 flex-1 flex-col">
            <Link
              to="/dashboard/$organizationId/events/$competitionId/judging/$roundId"
              params={{
                organizationId: competition.organization_id,
                competitionId: competition.id,
                roundId: round.id,
              }}
              className="truncate text-sm font-medium no-underline after:absolute after:inset-0"
            >
              {round.name}
            </Link>
            <span className="text-xs text-muted-foreground">
              {voterLabels[round.voters]} · {describeRules(round.rules)}
            </span>
          </div>
          <span className="shrink-0 font-mono text-xs text-muted-foreground">
            <Counter value={round.voted} /> VOTED
          </span>
          <RoundStateBadge round={round} />
        </li>
      ))}
    </ul>
  );
}

const orderWords = {
  all: "all at once",
  sequence: "one after another",
  separately: "on a schedule",
} as const;

function Draft({ competition, topics, canWrite }: { competition: Competition; topics: Topic[]; canWrite: boolean }) {
  const router = useRouter();
  const publish = useMutation(updateCompetitionMutation(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const saved = draftOf(competition, topics);
  const draft = { ...saved, window: { ...saved.window, byHand: !saved.window.opens } };
  const scheduled = draft.topics.filter((topic) => topic.opens).length;
  const { opens, closes } = draft.window;

  const edit = (step: SetupQuestion, label: string) =>
    canWrite && (
      <Button
        aria-label={label}
        className="border-transparent bg-transparent text-muted-foreground no-underline hover:text-foreground"
        render={
          <Link
            to="/dashboard/$organizationId/events/$competitionId/setup/$step"
            params={{ organizationId: competition.organization_id, competitionId: competition.id, step }}
            search={{ from: "overview" }}
          />
        }
      >
        Edit
      </Button>
    );

  return (
    <>
      <Card className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3 ps-5 pe-3">
        <span aria-hidden className="size-2 shrink-0 rounded-full border border-muted-foreground" />
        <span className="font-medium">Draft</span>
        <span className="text-sm text-muted-foreground">
          Only your organization can see it.{topics.length === 0 && " Add a topic to publish it."}
        </span>
        {canWrite && (
          <Button
            data-variant="solid"
            className="ms-auto rounded-full px-5"
            disabled={publish.isPending || topics.length === 0}
            onClick={() => publish.mutate({ published: true }, { onSuccess: () => router.invalidate() })}
          >
            Publish
          </Button>
        )}
      </Card>
      {publish.isError && (
        <p role="alert" className="text-sm text-destructive">
          {isApiError(publish.error, "CompetitionHasNoTopics")
            ? "Add a topic before publishing."
            : "Couldn't publish the event. Try again."}
        </p>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <Card className="overflow-hidden">
          <div className="flex h-12 items-center border-b border-border px-5">
            <h2 className="font-semibold">Your event</h2>
          </div>
          <dl className="divide-y divide-border">
            <Answer label="Name" edit={edit("name", "Edit the name")}>
              <p className="wrap-anywhere">{competition.name}</p>
              <p className="font-mono text-xs text-muted-foreground wrap-anywhere">/e/{competition.slug}</p>
            </Answer>
            <Answer label="Topics" edit={edit("topics", "Edit the topics")}>
              {topics.length === 0 ? (
                <p className="flex items-center gap-2">
                  <span aria-hidden className="size-2 shrink-0 rounded-full bg-golden-hour" />
                  No topics yet
                </p>
              ) : (
                <>
                  <p>{topics.length === 1 ? "1 topic" : `${topics.length} topics, ${orderWords[draft.order]}`}</p>
                  {draft.order === "sequence" && (
                    <p className="font-mono text-xs text-muted-foreground">
                      {draft.minutes ? `${draft.minutes} MIN EACH` : "NO TIME LIMIT"}
                    </p>
                  )}
                  {draft.order === "separately" && (
                    <p className="font-mono text-xs text-muted-foreground">
                      {scheduled}/{topics.length} WITH TIMES
                    </p>
                  )}
                </>
              )}
            </Answer>
            {topics.length > 1 && (
              <Answer label="Classes" edit={edit("classes", "Edit the classes")}>
                <p className="wrap-anywhere">
                  {classes.length === 0 ? "None" : classes.map((entry) => entry.name).join(", ")}
                </p>
              </Answer>
            )}
            <Answer label="Divisions" edit={edit("divisions", "Edit the divisions")}>
              <p className="wrap-anywhere">
                {divisions.length === 0 ? "None" : divisions.map((entry) => entry.name).join(", ")}
              </p>
            </Answer>
            <Answer label="Numbers" edit={edit("numbers", "Edit how participants get their number")}>
              <p>{referenceModes.find((mode) => mode.value === competition.reference_mode)?.label}</p>
              <p className="font-mono text-xs text-muted-foreground">
                LIKE {formatReference(competition, competition.reference_digits ? 42 : 142)}
              </p>
            </Answer>
            <Answer label="Submissions" edit={edit("window", "Edit when photos can be submitted")}>
              {opens ? (
                <>
                  <p className="font-mono text-xs">
                    {stamp(opens)}
                    {closes ? ` – ${stamp(closes)}` : " · NO DEADLINE"}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground uppercase">
                    {competition.time_zone.replaceAll("_", " ")}
                  </p>
                </>
              ) : (
                <>
                  <p>By hand</p>
                  <p className="text-sm text-muted-foreground">Once it's published, open them from Settings.</p>
                </>
              )}
            </Answer>
          </dl>
        </Card>
        <SetupPreview draft={draft} />
      </div>
    </>
  );
}

function Answer({ label, edit, children }: { label: string; edit: ReactNode; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[8rem_minmax(0,1fr)_auto]">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="col-start-1 flex min-w-0 flex-col gap-1 sm:col-start-2 sm:row-start-1">{children}</dd>
      <div className="col-start-2 row-span-2 row-start-1 -my-1 sm:col-start-3 sm:row-span-1">{edit}</div>
    </div>
  );
}
