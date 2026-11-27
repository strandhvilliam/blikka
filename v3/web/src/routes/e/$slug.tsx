import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, notFound, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { authClient } from "@/api/authClient.ts";
import { ballotsQuery } from "@/api/ballots.ts";
import { isApiError } from "@/api/client.ts";
import {
  type LiveCompetition,
  registerMutation,
  liveCompetitionQuery,
  liveTopicsQuery,
  isTryingAsGuest,
  myParticipantQuery,
  participantBallotAuth,
  referenceStateQuery,
  rememberedGuest,
  stopTryingAsGuest,
  submitMutation,
  tryAsGuest,
} from "@/api/live.ts";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Separator } from "@ui-sdk/react/separator";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { roundState } from "@/lib/rounds.ts";
import { formatReference, MAX_REFERENCE, parseReference } from "@/lib/reference.ts";
import { formatIn } from "@/lib/timeZone.ts";

// ?number=142 fills in the participant number in an event where people type the one they were given: it survives
// the trip through Google sign-in, and a QR code on a printed card can carry it. ?as=guest, from the dashboard,
// starts an organizer trying the event as a guest.
type EventSearch = { number?: number; as?: "guest" };

export const Route = createFileRoute("/e/$slug")({
  validateSearch: (search): EventSearch => {
    const number = Number(search.number);
    const valid = Number.isInteger(number) && number >= 1 && number <= MAX_REFERENCE;

    return { ...(valid && { number }), ...(search.as === "guest" && { as: "guest" as const }) };
  },
  loader: async ({ context, params }) => {
    const competition = await context.queryClient.ensureQueryData(liveCompetitionQuery(params.slug));

    if (!competition) {
      throw notFound();
    }

    return competition;
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · Blikka` : "Blikka" }] }),
  component: EventPage,
});

type Competition = LiveCompetition;

const isClosed = (competition: Competition) =>
  competition.closes_at !== null && new Date(competition.closes_at) <= new Date();

const when = (competition: Competition) => {
  const at = (iso: string) => formatIn(new Date(iso), competition.time_zone);

  if (isClosed(competition)) {
    return "Registration is closed.";
  }

  if (competition.opens_at && new Date(competition.opens_at) > new Date()) {
    return `Photos from ${at(competition.opens_at)}.`;
  }

  if (competition.closes_at) {
    return `Photos until ${at(competition.closes_at)}.`;
  }

  return null;
};

const noSubscription = () => () => {};

function EventPage() {
  const competition = Route.useLoaderData();
  const { as } = Route.useSearch();
  const navigate = useNavigate();

  // Read from the browser after hydration; undefined on the server.
  const asGuest = useSyncExternalStore(
    noSubscription,
    () => isTryingAsGuest(competition.id),
    () => undefined,
  );

  useEffect(() => {
    if (as === "guest") {
      tryAsGuest(competition.id);
      void navigate({
        to: "/e/$slug",
        params: { slug: competition.slug },
        search: ({ number }) => (number ? { number } : {}),
        replace: true,
      });
    }
  }, [as, competition.id, competition.slug, navigate]);

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-8 text-center">
        {asGuest && (
          <div className="flex flex-col gap-3 rounded-xl border border-border px-4 py-3 text-start text-sm">
            <p className="text-muted-foreground">
              You're trying this event as a guest, without your account. Registering here adds a real participant.
            </p>
            <Button
              className="h-8 self-start"
              onClick={() => {
                stopTryingAsGuest(competition.id);
                window.location.reload();
              }}
            >
              Back to my account
            </Button>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold text-balance">{competition.name}</h1>
          {competition.description && (
            <p className="whitespace-pre-line text-muted-foreground">{competition.description}</p>
          )}
          <p className="text-sm text-muted-foreground">{when(competition)}</p>
        </div>
        {/* Not before the browser says which way to call the Api, nor before ?as=guest has been taken in. */}
        {asGuest !== undefined && as === undefined && <Registration competition={competition} />}
      </div>
    </main>
  );
}

function Registration({ competition }: { competition: Competition }) {
  const { data: participant } = useQuery(myParticipantQuery(competition.id));

  if (participant === undefined) {
    return null;
  }

  if (participant) {
    return <YourRegistration competition={competition} participant={participant} />;
  }

  if (isClosed(competition)) {
    return null;
  }

  if (competition.reference_mode === "typed") {
    return <TypedRegistration competition={competition} />;
  }

  return <RegisterForm competition={competition} reference={null} />;
}

// In an event where people type the number they were given, the number comes first and lives in the URL. Once the
// lookup says it's free, the usual form follows with the number on top.
function TypedRegistration({ competition }: { competition: Competition }) {
  const { number } = Route.useSearch();
  const navigate = useNavigate();
  const lookup = useQuery({ ...referenceStateQuery(competition.id, number ?? 0), enabled: number !== undefined });

  const choose = (next: number | undefined) =>
    navigate({
      to: "/e/$slug",
      params: { slug: competition.slug },
      search: next ? { number: next } : {},
      replace: true,
    });

  const state = number === undefined ? undefined : lookup.data?.state;

  if (number !== undefined && (state === "free" || state === "added")) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col items-center gap-1 rounded-xl border border-border px-4 py-3">
          <p className="text-sm text-muted-foreground">Your participant number</p>
          <p className="font-mono text-3xl font-semibold tabular-nums">{formatReference(competition, number)}</p>
          <button
            type="button"
            className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
            onClick={() => choose(undefined)}
          >
            Use another number
          </button>
        </div>
        {state === "added" && (
          <p className="text-sm text-muted-foreground">You're on the list. Use the email you signed up with.</p>
        )}
        <RegisterForm key={state} competition={competition} reference={number} claim={state === "added"} />
      </div>
    );
  }

  return (
    <NumberStep
      key={number}
      competition={competition}
      number={number}
      taken={lookup.data?.state === "registered"}
      checking={lookup.isFetching}
      failed={lookup.isError}
      onSubmit={choose}
    />
  );
}

function NumberStep({
  competition,
  number,
  taken,
  checking,
  failed,
  onSubmit,
}: {
  competition: Competition;
  number: number | undefined;
  taken: boolean;
  checking: boolean;
  failed: boolean;
  onSubmit: (reference: number) => void;
}) {
  const [text, setText] = useState(number ? String(number) : "");
  const reference = parseReference(competition.reference_prefix, text);
  const shown = number !== undefined && reference === number;

  return (
    <form
      className="flex flex-col gap-3 text-left"
      onSubmit={(e) => {
        e.preventDefault();

        if (reference !== null) {
          onSubmit(reference);
        }
      }}
    >
      <Field invalid={(shown && taken) || (text !== "" && reference === null) ? true : undefined}>
        <FieldLabel>Your participant number</FieldLabel>
        <ReferenceInput autoFocus prefix={competition.reference_prefix} value={text} onChange={setText} />
        {shown && taken ? (
          <FieldError>
            {formatReference(competition, number)} is already registered. If that's you, sign in, or open this page on
            the phone you registered with. If not, check your card or ask the crew.
          </FieldError>
        ) : text !== "" && reference === null ? (
          <FieldError>Numbers start at 1.</FieldError>
        ) : shown && failed ? (
          <FieldError>Couldn't check the number. Try again.</FieldError>
        ) : (
          <FieldDescription>The number on your participant card. No card? Ask the crew.</FieldDescription>
        )}
      </Field>
      <Button type="submit" data-variant="solid" disabled={reference === null || checking}>
        Continue
      </Button>
    </form>
  );
}

function YourRegistration({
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
  const { data: topics } = useQuery(liveTopicsQuery(competition.id, participant.id));
  const inClass = competition.classes.find((c) => c.id === participant.class_id);
  const division = competition.divisions.find((d) => d.id === participant.division_id);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="font-medium">You're registered</p>
        <p className="text-sm text-muted-foreground wrap-anywhere">
          {participant.name || participant.email}
          {inClass && ` · ${inClass.name}`}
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
      void queryClient.invalidateQueries({ queryKey: liveTopicsQuery(competitionId, participantId).queryKey });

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
      () => void queryClient.invalidateQueries({ queryKey: liveTopicsQuery(competitionId, participantId).queryKey }),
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

const registerError = (error: Error, signedIn: boolean) => {
  if (isApiError(error, "RegistrationClosed")) {
    return "Registration has closed.";
  }

  if (isApiError(error, "AlreadyRegistered") && !signedIn) {
    return "That email is already registered. Continue with Google using it to get back in.";
  }

  if (isApiError(error, "ClassRequired") || isApiError(error, "ClassNotFound")) {
    return "Pick a class.";
  }

  if (isApiError(error, "DivisionRequired") || isApiError(error, "DivisionNotFound")) {
    return "Pick a division.";
  }

  if (isApiError(error, "AlreadyRegistered")) {
    return "Your email is already registered for this event. Ask the organizer for help.";
  }

  if (isApiError(error, "ReferenceTaken")) {
    return "Someone just registered with that number. Check your card, or ask the crew.";
  }

  if (isApiError(error, "RegistrationMismatch")) {
    return "That email and number don't match. Check both, or ask the crew.";
  }

  return "Couldn't register. Try again.";
};

// claim: an organizer added someone with this number in advance. Their name, class and division may already be set,
// so the form asks only for the email, and for a class or division only if the server says one is still open.
function RegisterForm({
  competition,
  reference,
  claim = false,
}: {
  competition: Competition;
  reference: number | null;
  claim?: boolean;
}) {
  const { session: signedIn } = Route.useRouteContext();
  const session = isTryingAsGuest(competition.id) ? null : signedIn;
  const register = useMutation(registerMutation(competition.id));
  const [name, setName] = useState(() => rememberedGuest().name);
  const [email, setEmail] = useState(() => rememberedGuest().email);
  const [classId, setClassId] = useState<string | null>(null);
  const [divisionId, setDivisionId] = useState<string | null>(null);
  const [asksGroups, setAsksGroups] = useState(!claim);
  // In an event that assigns numbers, a guest whose email an organizer added in advance proves it's them with the
  // number from their ticket or card.
  const [onTheList, setOnTheList] = useState(false);
  const [listNumber, setListNumber] = useState("");
  const typedListNumber = parseReference(competition.reference_prefix, listNumber);
  const chosen = reference ?? (onTheList ? typedListNumber : null);
  const showsClasses = asksGroups && competition.classes.length > 0;
  const showsDivisions = asksGroups && competition.divisions.length > 0;
  const needsPick = (showsClasses && !classId) || (showsDivisions && !divisionId) || (onTheList && chosen === null);

  const error =
    register.error && !isApiError(register.error, "ReferenceRequired") && registerError(register.error, !!session);

  const submit = (guest: { name: string; email: string } | null) =>
    register.mutate(
      { guest, classId, divisionId, reference: chosen },
      {
        onError: (failure) => {
          if (isApiError(failure, "ReferenceRequired")) {
            setOnTheList(true);
          }

          if (isApiError(failure, "ClassRequired") || isApiError(failure, "DivisionRequired")) {
            setAsksGroups(true);
          }
        },
      },
    );

  return (
    <div className="flex flex-col gap-6">
      {showsClasses && (
        <div className="flex flex-col gap-3 text-left">
          <p id="register-class" className="font-medium">
            Your class
          </p>
          <ChoiceCards
            labelledBy="register-class"
            value={classId}
            onChange={(next) => {
              setClassId(next);
              register.reset();
            }}
            options={competition.classes.map((c) => ({ value: c.id, label: c.name, description: c.description }))}
          />
        </div>
      )}
      {showsDivisions && (
        <div className="flex flex-col gap-3 text-left">
          <p id="register-division" className="font-medium">
            Your division
          </p>
          <ChoiceCards
            labelledBy="register-division"
            value={divisionId}
            onChange={(next) => {
              setDivisionId(next);
              register.reset();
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
          <Button data-variant="solid" disabled={register.isPending || needsPick} onClick={() => submit(null)}>
            Register
          </Button>
        </div>
      ) : (
        <>
          <Button onClick={() => authClient.signIn.social({ provider: "google", callbackURL: window.location.href })}>
            Continue with Google
          </Button>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Separator className="flex-1" />
            or register as a guest
            <Separator className="flex-1" />
          </div>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit({ name: claim ? "" : name.trim(), email: email.trim() });
            }}
            onChange={() => register.isError && register.reset()}
          >
            {!claim && (
              <Input
                aria-label="Name"
                placeholder="Your name"
                autoComplete="name"
                required
                maxLength={100}
                value={name}
                onValueChange={setName}
              />
            )}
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
            {onTheList && (
              <Field className="text-left">
                <FieldLabel>Your participant number</FieldLabel>
                <ReferenceInput
                  autoFocus
                  prefix={competition.reference_prefix}
                  value={listNumber}
                  onChange={setListNumber}
                />
                <FieldDescription>
                  You're on the list. Type the participant number from your ticket or card.
                </FieldDescription>
              </Field>
            )}
            <Button
              type="submit"
              data-variant="solid"
              disabled={register.isPending || needsPick || (!claim && !name.trim()) || !email.trim()}
            >
              {claim ? "Register" : "Register as a guest"}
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
