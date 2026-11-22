import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { authClient } from "@/api/authClient.ts";
import { ballotsQuery } from "@/api/ballots.ts";
import { isApiError } from "@/api/client.ts";
import {
  type EntryCompetition,
  enterMutation,
  entryCompetitionQuery,
  entryTopicsQuery,
  myEntryQuery,
  participantBallotAuth,
  rememberedGuest,
  submitMutation,
} from "@/api/entry.ts";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { Separator } from "@ui-sdk/react/separator";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { roundState } from "@/lib/rounds.ts";
import { formatReference } from "@/lib/reference.ts";
import { formatIn } from "@/lib/timeZone.ts";

export const Route = createFileRoute("/e/$slug")({
  loader: async ({ context, params }) => {
    const competition = await context.queryClient.ensureQueryData(entryCompetitionQuery(params.slug));

    if (!competition) {
      throw notFound();
    }

    return competition;
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · Blikka` : "Blikka" }] }),
  component: EventPage,
});

type Competition = EntryCompetition;

const isClosed = (competition: Competition) =>
  competition.closes_at !== null && new Date(competition.closes_at) <= new Date();

const when = (competition: Competition) => {
  const at = (iso: string) => formatIn(new Date(iso), competition.time_zone);

  if (isClosed(competition)) {
    return "Entries are closed.";
  }

  if (competition.opens_at && new Date(competition.opens_at) > new Date()) {
    return `Photos from ${at(competition.opens_at)}.`;
  }

  if (competition.closes_at) {
    return `Photos until ${at(competition.closes_at)}.`;
  }

  return null;
};

function EventPage() {
  const competition = Route.useLoaderData();

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-8 text-center">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold text-balance">{competition.name}</h1>
          {competition.description && (
            <p className="whitespace-pre-line text-muted-foreground">{competition.description}</p>
          )}
          <p className="text-sm text-muted-foreground">{when(competition)}</p>
        </div>
        <Entry competition={competition} />
      </div>
    </main>
  );
}

function Entry({ competition }: { competition: Competition }) {
  const { data: participant } = useQuery(myEntryQuery(competition.id));

  if (participant === undefined) {
    return null;
  }

  if (participant) {
    return <YourEntry competition={competition} participant={participant} />;
  }

  if (isClosed(competition)) {
    return null;
  }

  return <EnterForm competition={competition} />;
}

function YourEntry({
  competition,
  participant,
}: {
  competition: Competition;
  participant: {
    id: string;
    name: string;
    email: string;
    class_id: string | null;
    division_id: string | null;
    reference: number;
  };
}) {
  const { data: topics } = useQuery(entryTopicsQuery(competition.id, participant.id));
  const entered = competition.classes.find((c) => c.id === participant.class_id);
  const division = competition.divisions.find((d) => d.id === participant.division_id);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="font-medium">You're entered</p>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {participant.name || participant.email}
          {entered && ` · ${entered.name}`}
          {division && ` · ${division.name}`}
        </p>
      </div>
      <div className="flex flex-col items-center gap-1 rounded-xl border border-border px-4 py-3">
        <p className="text-sm text-muted-foreground">Your participant number</p>
        <p className="font-mono text-3xl font-semibold tabular-nums">
          {formatReference(competition, participant.reference)}
        </p>
      </div>
      {topics && <Topics competition={competition} participantId={participant.id} topics={topics} />}
      <Ballots competition={competition} />
    </div>
  );
}

function Ballots({ competition }: { competition: Competition }) {
  const { data: ballots = [] } = useQuery(ballotsQuery(participantBallotAuth(competition.id), competition.id));
  const open = ballots.filter((ballot) => roundState(ballot) === "Open");

  if (open.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="font-medium">Voting is open</p>
      <ul className="flex flex-col divide-y divide-border border-y border-border text-left">
        {open.map((ballot) => (
          <li key={ballot.id} className="flex items-center gap-3 py-3">
            <span className="min-w-0 flex-1 font-medium wrap-anywhere">{ballot.round_name}</span>
            <Link
              to="/e/$slug/vote/$ballotId"
              params={{ slug: competition.slug, ballotId: ballot.id }}
              className="text-sm font-medium"
            >
              {ballot.submitted_at ? "See your votes" : "Vote"}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Topic = {
  id: string;
  position: number;
  name: string | null;
  status: "done" | "open" | "locked" | "missed";
  opens_at: string | null;
  closes_at: string | null;
};

const progress = (competition: Competition, topics: Array<Topic>) => {
  const done = topics.filter((topic) => topic.status === "done").length;

  if (isClosed(competition)) {
    return `Submissions are closed. You did ${done} of ${topics.length}.`;
  }

  if (topics.every((topic) => topic.status === "locked")) {
    return `Your ${topics.length === 1 ? "topic shows" : `${topics.length} topics show`} up here when submissions open.`;
  }

  if (done === topics.length) {
    return "All done. You can replace a topic until submissions close.";
  }

  return `${done} of ${topics.length} done`;
};

const replaceable = (topic: Topic) => topic.closes_at === null || new Date(topic.closes_at) > new Date();

const statusLabel = { done: "Done", open: "Open", locked: null, missed: "Missed" };

function Topics({
  competition,
  participantId,
  topics,
}: {
  competition: Competition;
  participantId: string;
  topics: Array<Topic>;
}) {
  const submit = useMutation(submitMutation(competition.id, participantId));

  const error =
    submit.error &&
    (isApiError(submit.error, "TopicNotOpen") ? "That topic isn't open anymore." : "Couldn't save. Try again.");

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{progress(competition, topics)}</p>
      <ul className="flex flex-col divide-y divide-border border-y border-border text-left">
        {topics.map((topic, index) => (
          <li key={topic.id} className="flex items-center gap-3 py-3">
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm text-muted-foreground">
                Topic {index + 1} of {topics.length}
              </span>
              <span className="font-medium wrap-anywhere">{topic.name ?? "Locked"}</span>
              {topic.status === "locked" && topic.opens_at && (
                <Opens
                  opensAt={topic.opens_at}
                  timeZone={competition.time_zone}
                  competitionId={competition.id}
                  participantId={participantId}
                />
              )}
              {topic.status === "open" && topic.closes_at && topic.closes_at !== competition.closes_at && (
                <Deadline
                  closesAt={topic.closes_at}
                  timeZone={competition.time_zone}
                  competitionId={competition.id}
                  participantId={participantId}
                />
              )}
            </div>
            {topic.status === "open" || (topic.status === "done" && replaceable(topic)) ? (
              <Button
                data-variant={topic.status === "open" ? "solid" : undefined}
                disabled={submit.isPending}
                onClick={() => submit.mutate(topic.id)}
              >
                {topic.status === "open" ? "Mark done" : "Replace"}
              </Button>
            ) : (
              <span className="text-sm text-muted-foreground">{statusLabel[topic.status]}</span>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

const hour = 60 * 60 * 1000;

function Deadline({
  closesAt,
  timeZone,
  competitionId,
  participantId,
}: {
  closesAt: string;
  timeZone: string;
  competitionId: string;
  participantId: string;
}) {
  const queryClient = useQueryClient();
  const deadline = new Date(closesAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  const left = deadline - now;

  useEffect(() => {
    if (left <= 0) {
      void queryClient.invalidateQueries({ queryKey: entryTopicsQuery(competitionId, participantId).queryKey });

      return;
    }

    const timer = setTimeout(() => setNow(Date.now()), left > hour ? left - hour : 1000);

    return () => clearTimeout(timer);
  }, [left, queryClient, competitionId, participantId]);

  if (left > hour) {
    return (
      <span className="text-sm text-muted-foreground">
        Closes <span className="font-mono text-xs">{formatIn(new Date(closesAt), timeZone)}</span>
      </span>
    );
  }

  const seconds = Math.max(0, Math.ceil(left / 1000));

  return (
    <span className="text-sm text-muted-foreground">
      <span className="font-mono text-xs text-foreground">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
      </span>{" "}
      left
    </span>
  );
}

const longestTimeout = 2 ** 31 - 1;

function Opens({
  opensAt,
  timeZone,
  competitionId,
  participantId,
}: {
  opensAt: string;
  timeZone: string;
  competitionId: string;
  participantId: string;
}) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const wait = new Date(opensAt).getTime() - Date.now();

    if (wait > longestTimeout) {
      return;
    }

    const timer = setTimeout(
      () => void queryClient.invalidateQueries({ queryKey: entryTopicsQuery(competitionId, participantId).queryKey }),
      Math.max(0, wait),
    );

    return () => clearTimeout(timer);
  }, [opensAt, queryClient, competitionId, participantId]);

  return (
    <span className="text-sm text-muted-foreground">
      Opens <span className="font-mono text-xs">{formatIn(new Date(opensAt), timeZone)}</span>
    </span>
  );
}

const enterError = (error: Error, signedIn: boolean) => {
  if (isApiError(error, "EntryClosed")) {
    return "Entries have closed.";
  }

  if (isApiError(error, "AlreadyEntered") && !signedIn) {
    return "That email has already entered. Continue with Google using it to get your entry back.";
  }

  if (isApiError(error, "ClassRequired") || isApiError(error, "ClassNotFound")) {
    return "Pick a class.";
  }

  if (isApiError(error, "DivisionRequired") || isApiError(error, "DivisionNotFound")) {
    return "Pick a division.";
  }

  if (isApiError(error, "AlreadyEntered")) {
    return "Your email has already entered this event. Ask the organizer for help.";
  }

  return "Couldn't enter. Try again.";
};

function EnterForm({ competition }: { competition: Competition }) {
  const { session } = Route.useRouteContext();
  const enter = useMutation(enterMutation(competition.id));
  const [name, setName] = useState(() => rememberedGuest().name);
  const [email, setEmail] = useState(() => rememberedGuest().email);
  const [classId, setClassId] = useState<string | null>(null);
  const [divisionId, setDivisionId] = useState<string | null>(null);
  const needsPick = (competition.classes.length > 0 && !classId) || (competition.divisions.length > 0 && !divisionId);
  const submit = (guest: { name: string; email: string } | null) => enter.mutate({ guest, classId, divisionId });
  const error = enter.error && enterError(enter.error, !!session);

  return (
    <div className="flex flex-col gap-6">
      {competition.classes.length > 0 && (
        <div className="flex flex-col gap-3 text-left">
          <p id="entry-class" className="font-medium">
            Your class
          </p>
          <ChoiceCards
            labelledBy="entry-class"
            value={classId}
            onChange={(next) => {
              setClassId(next);
              enter.reset();
            }}
            options={competition.classes.map((c) => ({ value: c.id, label: c.name, description: c.description }))}
          />
        </div>
      )}
      {competition.divisions.length > 0 && (
        <div className="flex flex-col gap-3 text-left">
          <p id="entry-division" className="font-medium">
            Your division
          </p>
          <ChoiceCards
            labelledBy="entry-division"
            value={divisionId}
            onChange={(next) => {
              setDivisionId(next);
              enter.reset();
            }}
            options={competition.divisions.map((d) => ({ value: d.id, label: d.name }))}
          />
        </div>
      )}
      {session ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground wrap-anywhere">
            Signed in as {session.user.name || session.user.email}
          </p>
          <Button data-variant="solid" disabled={enter.isPending || needsPick} onClick={() => submit(null)}>
            Enter
          </Button>
        </div>
      ) : (
        <>
          <Button onClick={() => authClient.signIn.social({ provider: "google", callbackURL: window.location.href })}>
            Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Separator className="flex-1" />
            or enter as a guest
            <Separator className="flex-1" />
          </div>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit({ name: name.trim(), email: email.trim() });
            }}
            onChange={() => enter.isError && enter.reset()}
          >
            <Input
              aria-label="Name"
              placeholder="Your name"
              autoComplete="name"
              required
              maxLength={100}
              value={name}
              onValueChange={setName}
            />
            <Input
              type="email"
              aria-label="Email"
              placeholder="you@example.com"
              autoComplete="email"
              required
              maxLength={254}
              value={email}
              onValueChange={setEmail}
            />
            <Button
              type="submit"
              data-variant="solid"
              disabled={enter.isPending || needsPick || !name.trim() || !email.trim()}
            >
              Enter as a guest
            </Button>
          </form>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
