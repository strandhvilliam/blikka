import { IconChevronRight, IconUsers } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { formatDistanceToNow } from "date-fns";
import { QRCodeSVG } from "qrcode.react";
import type { ComponentProps, ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Progress, ProgressIndicator, ProgressTrack } from "@ui-sdk/react/progress";
import { errorText } from "@/api/client.ts";
import { type Competition, publishCompetitionMutation } from "@/api/competitions.ts";
import { classesQuery } from "@/api/classes.ts";
import { tryAsGuest } from "@/api/live.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { participantsQuery } from "@/api/participants.ts";
import { type Round, roundsQuery } from "@/api/rounds.ts";
import { type Topic, topicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { Counter } from "@/components/Counter.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { FormError } from "@/components/FormError.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { RoundStateBadge } from "@/features/judging/RoundStateBadge.tsx";
import { SetupPreview, draftOf } from "@/features/setup/SetupPreview.tsx";
import { stamp } from "@/features/setup/SetupPreview.logic.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { position } from "@/lib/format.ts";
import { whileAnyOpen, whileLive } from "@/lib/live.ts";
import { describeRules, voterLabels } from "@/lib/rounds.ts";
import type { SetupQuestion } from "@/lib/setupQuestions.ts";
import { formatIn, zoneName } from "@/lib/timeZone.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { useCompetition } from "@/lib/useCompetition.ts";
import { useNow } from "@/lib/useNow.ts";
import { useCan } from "@/lib/useOrganization.ts";
import { windowDot, windowState } from "@/lib/window.ts";
import { formatReference, referenceModes } from "@/lib/reference.ts";

const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true });

export function OverviewPage() {
  const competition = useCompetition();
  const canWrite = useCan("competitions:write");
  const refetchInterval = whileLive(competition);
  const { data: participants } = useSuspenseQuery({ ...participantsQuery(competition.id), refetchInterval });
  // People added in advance don't count until they register.
  const { not_started, working, finished } = participants.statuses;
  const { data: topics } = useSuspenseQuery({ ...topicsQuery(competition.id), refetchInterval });

  const { data: rounds } = useSuspenseQuery({
    ...roundsQuery(competition.id),
    refetchInterval: (query) => whileAnyOpen(query.state.data),
  });

  return (
    <>
      <PageHeader title="Overview" />
      {competition.published_at ? (
        <Published
          competition={competition}
          registered={not_started + working + finished}
          topics={topics}
          rounds={rounds}
        />
      ) : (
        <Draft competition={competition} topics={topics} canWrite={canWrite} />
      )}
    </>
  );
}

function Published({
  competition,
  registered,
  topics,
  rounds,
}: {
  competition: Competition;
  registered: number;
  topics: Topic[];
  rounds: Round[];
}) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  if (registered === 0) {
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
      <Panel
        title="Submissions by topic"
        link={<Link to="/dashboard/$organizationId/events/$competitionId/topics" params={params} />}
      >
        <ByTopic topics={topics} participants={registered} />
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
          data-variant="ghost"
          aria-label={`Open ${title.toLowerCase()}`}
          className="ms-auto size-7 p-0 text-muted-foreground no-underline hover:text-foreground"
          render={link}
        >
          <IconChevronRight aria-hidden />
        </Button>
      </div>
      <div className="flex flex-1 flex-col">{children}</div>
    </Card>
  );
}

// The window in words: how it stands, and how far off its next change is.
const windowWords = (competition: Competition, now: Date) => {
  const { opens_at, closes_at } = competition;
  const state = windowState(competition, now);

  if (state === "closed") {
    return { state, word: "Closed", detail: `Closed ${ago(closes_at!)}` };
  }

  if (state === "not-open") {
    return { state, word: "Not open", detail: opens_at ? `Opens ${ago(opens_at)}` : "No opening time set" };
  }

  return { state, word: "Open", detail: closes_at ? `Closes ${ago(closes_at)}` : "No deadline" };
};

function EventLinkCard({ competition }: { competition: Competition }) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const path = `/e/${competition.slug}`;

  const origin = useBrowserValue(() => window.location.origin, "");
  const submissions = windowWords(competition, useNow());
  const at = (iso: string | null) => (iso ? formatIn(iso, competition.time_zone) : "Not set");

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border py-4 ps-5 pe-4">
        <span aria-hidden className={`size-2.5 shrink-0 rounded-full ${windowDot[submissions.state]}`} />
        <h2 className="text-lg font-semibold">{submissions.word}</h2>
        <span className="text-muted-foreground">{submissions.detail}</span>
        <Button
          className="ms-auto no-underline"
          title="Open the event page as a participant would, without your account"
          render={
            <a
              href={path}
              target="_blank"
              rel="noreferrer"
              onClick={() => tryAsGuest(competition.id)}
              onAuxClick={(e) => e.button === 1 && tryAsGuest(competition.id)}
            />
          }
        >
          Try as a guest
        </Button>
        <Button
          className="no-underline"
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
          <Detail label="Time zone">{zoneName(competition.time_zone)}</Detail>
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

function ByTopic({ topics, participants }: { topics: Topic[]; participants: number }) {
  return (
    <ol className="grid gap-x-10 gap-y-4 p-5 lg:grid-cols-2">
      {topics.map((topic, index) => {
        const done = topic.submissions;

        return (
          <li key={topic.id} className="flex flex-col gap-1.5">
            <div className="flex items-baseline gap-3 text-sm">
              <span className="w-5 shrink-0 text-end font-mono text-xs text-muted-foreground">
                {position(index + 1)}
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{topic.name}</span>
              <span className="font-mono text-xs text-muted-foreground">
                <Counter value={done} />/<Counter value={participants} />
              </span>
            </div>
            <Progress
              aria-label={topic.name}
              value={participants ? done : 0}
              max={participants || 1}
              className="ms-8 w-auto"
            >
              <ProgressTrack className="h-1.5 rounded-full bg-muted">
                <ProgressIndicator className="rounded-full bg-foreground/80" />
              </ProgressTrack>
            </Progress>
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
  const publish = useMutation(publishCompetitionMutation(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const { data: divisions } = useSuspenseQuery(divisionsQuery(competition.id));
  const saved = draftOf(competition, topics, { classes, divisions });
  const draft = { ...saved, window: { ...saved.window, byHand: !saved.window.opens } };
  const scheduled = draft.topics.filter((topic) => topic.opens).length;
  const { opens, closes } = draft.window;

  const edit = (step: SetupQuestion, label: string) =>
    canWrite && (
      <Button
        data-variant="ghost"
        aria-label={label}
        className="no-underline hover:bg-foreground/5"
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
            className="ms-auto"
            disabled={publish.isPending || topics.length === 0}
            onClick={() => publish.mutate()}
          >
            Publish
          </Button>
        )}
      </Card>
      <FormError>
        {publish.isError &&
          errorText(
            publish.error,
            { CompetitionHasNoTopics: "Add a topic before publishing." },
            "Couldn't publish the event. Try again.",
          )}
      </FormError>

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
                  <p className="font-mono text-xs text-muted-foreground uppercase">{zoneName(competition.time_zone)}</p>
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
