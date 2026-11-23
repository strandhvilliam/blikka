import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate, useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import { isApiError } from "@/api/client.ts";
import { type CompetitionUpdate, deleteCompetitionMutation, updateCompetitionMutation } from "@/api/competitions.ts";
import { type Topic, topicsQuery, updateTopicMutation } from "@/api/topics.ts";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { Saved, Section } from "@/components/Section.tsx";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.tsx";
import { MinutesInput, TopicOrderRadio, topicOrder } from "@/components/TopicOrder.tsx";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { type ReferenceMode, formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { formatIn, fromWallClock, toWallClock } from "@/lib/timeZone.ts";
import { useNow } from "@/lib/useNow.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/settings")({
  loader: ({ context, params }) => context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
  component: Settings,
});

type Competition = ReturnType<typeof Route.useRouteContext>["competition"];

function Settings() {
  const { competition, organization } = Route.useRouteContext();
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const canWrite = organization.permissions.includes("competitions:write");
  const details = useUpdate(competition.id);
  const times = useUpdate(competition.id);
  const order = useUpdate(competition.id);
  const numbers = useUpdate(competition.id);

  return (
    <>
      <PageHeader
        title="Settings"
        description="When the event runs, what participants submit, and whether it's published."
      />
      <div className="flex flex-col gap-6">
        <Details
          key={`${competition.name}|${competition.description}|${competition.time_zone}`}
          competition={competition}
          canWrite={canWrite}
          update={details}
        />
        <Window
          key={`${competition.opens_at}|${competition.closes_at}|${competition.time_zone}`}
          competition={competition}
          canWrite={canWrite}
          update={times}
        />
        <Numbers
          key={`${competition.reference_prefix}|${competition.reference_digits}|${competition.reference_mode}`}
          competition={competition}
          canWrite={canWrite}
          update={numbers}
        />
        <Order
          key={`${competition.topics_in_sequence}|${competition.minutes_per_topic}|${topicOrder(competition, topics)}`}
          competition={competition}
          topics={topics}
          canWrite={canWrite}
          update={order}
        />
        <Publishing competition={competition} canWrite={canWrite} />
        {canWrite && <Delete competition={competition} />}
      </div>
    </>
  );
}

function useUpdate(id: string) {
  const router = useRouter();
  const update = useMutation(updateCompetitionMutation(id));
  const save = (body: CompetitionUpdate) => update.mutate(body, { onSuccess: () => router.invalidate() });

  return { ...update, save };
}

function Details({
  competition,
  canWrite,
  update,
}: {
  competition: Competition;
  canWrite: boolean;
  update: ReturnType<typeof useUpdate>;
}) {
  const [name, setName] = useState(competition.name);
  const [description, setDescription] = useState(competition.description);
  const [timeZone, setTimeZone] = useState(competition.time_zone);

  const unchanged =
    name.trim() === competition.name &&
    description.trim() === competition.description &&
    timeZone === competition.time_zone;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        update.save({ name: name.trim(), description: description.trim(), time_zone: timeZone });
      }}
      onChange={() => update.isError && update.reset()}
    >
      <Section
        title="Details"
        description="What participants see on the event page, and the time zone its times are in."
        footer={
          <>
            {update.isError && (
              <p role="alert" className="me-auto text-sm text-destructive">
                {isApiError(update.error, "CompetitionNameTaken")
                  ? "That name is taken. Try another."
                  : "Couldn't save the details. Try again."}
              </p>
            )}
            {update.isSuccess && unchanged && <Saved />}
            {canWrite && (
              <Button type="submit" data-variant="solid" disabled={update.isPending || unchanged || !name.trim()}>
                Save
              </Button>
            )}
          </>
        }
      >
        <Field disabled={!canWrite}>
          <FieldLabel>Name</FieldLabel>
          <Input required maxLength={100} value={name} onValueChange={setName} />
        </Field>
        <Field disabled={!canWrite}>
          <FieldLabel>Description</FieldLabel>
          <Textarea autoResize maxLength={2000} value={description} onValueChange={setDescription} />
        </Field>
        <TimeZoneCombobox value={timeZone} onChange={setTimeZone} disabled={!canWrite} />
      </Section>
    </form>
  );
}

function Numbers({
  competition,
  canWrite,
  update,
}: {
  competition: Competition;
  canWrite: boolean;
  update: ReturnType<typeof useUpdate>;
}) {
  const [prefix, setPrefix] = useState(competition.reference_prefix ?? "");
  const [digits, setDigits] = useState(competition.reference_digits);
  const [mode, setMode] = useState<ReferenceMode>(competition.reference_mode);
  const digitsLabel = useId();
  const modeLabel = useId();
  const opened = hasOpened(competition, useNow());
  const value = prefix.trim().toUpperCase();
  const valid = value === "" || /^[A-Z]{1,5}$/.test(value);

  const unchanged =
    value === (competition.reference_prefix ?? "") &&
    digits === competition.reference_digits &&
    mode === competition.reference_mode;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        update.save({
          reference_prefix: value || null,
          reference_digits: digits,
          // Fixed once submissions open, so only sent when it changes and a prefix can still be saved.
          ...(mode !== competition.reference_mode && { reference_mode: mode }),
        });
      }}
      onChange={() => update.isError && update.reset()}
    >
      <Section
        title="Participant numbers"
        description="Every participant has a number. The prefix and digits change how it reads: in the dashboard, on the event page and on what you print."
        footer={
          <>
            {update.isError && (
              <p role="alert" className="me-auto text-sm text-destructive">
                {isApiError(update.error, "CompetitionOpen")
                  ? "Submissions have opened, so how numbers are given is fixed."
                  : "Couldn't save the number settings. Try again."}
              </p>
            )}
            {update.isSuccess && unchanged && <Saved />}
            {canWrite && (
              <Button type="submit" data-variant="solid" disabled={update.isPending || unchanged || !valid}>
                Save
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p id={modeLabel} className="text-sm font-medium">
            {referenceModeQuestion}
          </p>
          <ChoiceCards
            labelledBy={modeLabel}
            value={mode}
            onChange={(next) => {
              setMode(next);
              update.reset();
            }}
            options={referenceModes}
            disabled={!canWrite || opened}
          />
          {opened && <p className="text-sm text-muted-foreground">Submissions have opened, so this is fixed.</p>}
        </div>
        <Field disabled={!canWrite} invalid={valid ? undefined : true}>
          <FieldLabel>Prefix</FieldLabel>
          <Input
            autoComplete="off"
            placeholder="None"
            maxLength={5}
            className="w-28 font-mono uppercase"
            value={prefix}
            onValueChange={setPrefix}
          />
          {!valid && <FieldError>Use 1 to 5 letters, like SW.</FieldError>}
        </Field>
        <Field disabled={!canWrite}>
          <FieldLabel id={digitsLabel}>Digits</FieldLabel>
          <SegmentedControl
            aria-labelledby={digitsLabel}
            value={String(digits ?? "any")}
            onValueChange={(next) => {
              if (next) {
                setDigits(next === "any" ? null : Number(next));
                update.reset();
              }
            }}
            className="w-fit"
          >
            <SegmentedControlIndicator />
            <SegmentedControlItem value="any">As is</SegmentedControlItem>
            {[3, 4, 5].map((count) => (
              <SegmentedControlItem key={count} value={String(count)} className="font-mono text-xs">
                {count}
              </SegmentedControlItem>
            ))}
          </SegmentedControl>
          <FieldDescription>
            Shorter numbers start with zeros. Numbers show as{" "}
            <span className="font-mono">
              {formatReference({ reference_prefix: valid ? value || null : null, reference_digits: digits }, 42)}
            </span>
            .
          </FieldDescription>
        </Field>
      </Section>
    </form>
  );
}

const windowStatus = (competition: Competition, now: Date) => {
  const opens = competition.opens_at ? new Date(competition.opens_at) : null;
  const closes = competition.closes_at ? new Date(competition.closes_at) : null;
  const at = (date: Date) => formatIn(date, competition.time_zone);

  if (closes && closes <= now) {
    return { state: "closed", text: `Closed ${at(closes)}.` } as const;
  }

  if (!opens) {
    return { state: "not-open", text: "Not open yet." } as const;
  }

  if (opens > now) {
    return { state: "not-open", text: `Opens ${at(opens)}.` } as const;
  }

  return {
    state: "open",
    text: `Open since ${at(opens)}${closes ? `, closes ${at(closes)}` : ", no deadline"}.`,
  } as const;
};

function Window({
  competition,
  canWrite,
  update,
}: {
  competition: Competition;
  canWrite: boolean;
  update: ReturnType<typeof useUpdate>;
}) {
  const zone = competition.time_zone;
  const wallClock = (iso: string | null) => (iso ? toWallClock(new Date(iso), zone) : "");
  const [opens, setOpens] = useState(wallClock(competition.opens_at));
  const [closes, setCloses] = useState(wallClock(competition.closes_at));
  const unchanged = opens === wallClock(competition.opens_at) && closes === wallClock(competition.closes_at);
  const status = windowStatus(competition, useNow());
  const now = () => new Date().toISOString();

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        update.save({
          opens_at: opens ? fromWallClock(opens, zone).toISOString() : null,
          closes_at: closes ? fromWallClock(closes, zone).toISOString() : null,
        });
      }}
      onChange={() => update.isError && update.reset()}
    >
      <Section
        title="Submissions"
        description={
          <span className="flex items-start gap-2">
            <span
              aria-hidden
              className={`mt-[7px] size-1.5 shrink-0 rounded-full ${status.state === "open" ? "bg-safelight" : status.state === "closed" ? "bg-muted-foreground" : "bg-blue-hour"}`}
            />
            {status.text}
          </span>
        }
        aside={
          canWrite && (
            <>
              {status.state === "not-open" && (
                <Button type="button" disabled={update.isPending} onClick={() => update.save({ opens_at: now() })}>
                  Open submissions now
                </Button>
              )}
              {status.state === "open" && (
                <Button type="button" disabled={update.isPending} onClick={() => update.save({ closes_at: now() })}>
                  Close submissions now
                </Button>
              )}
              {status.state === "closed" && (
                <Button type="button" disabled={update.isPending} onClick={() => update.save({ closes_at: null })}>
                  Reopen submissions
                </Button>
              )}
            </>
          )
        }
        footer={
          <>
            {update.isSuccess && unchanged ? (
              <Saved />
            ) : (
              <p className="me-auto text-sm text-muted-foreground">
                {update.isError ? (
                  <span role="alert" className="text-destructive">
                    {isApiError(update.error, "CompetitionWindowInvalid")
                      ? "Submissions have to close after they open."
                      : "Couldn't save the times. Try again."}
                  </span>
                ) : (
                  <>Times in {zone.replaceAll("_", " ")}. Leave closing empty for no deadline.</>
                )}
              </p>
            )}
            {canWrite && (
              <Button type="submit" data-variant="solid" disabled={update.isPending || unchanged}>
                Save
              </Button>
            )}
          </>
        }
      >
        <fieldset disabled={!canWrite} className="grid gap-4 sm:grid-cols-2">
          <WallClockInput label="Opens" value={opens} onChange={setOpens} />
          <WallClockInput label="Closes" value={closes} onChange={setCloses} />
        </fieldset>
      </Section>
    </form>
  );
}

function Order({
  competition,
  topics,
  canWrite,
  update,
}: {
  competition: Competition;
  topics: Array<Topic>;
  canWrite: boolean;
  update: ReturnType<typeof useUpdate>;
}) {
  const orderId = useId();
  const minutesId = useId();
  const clear = useMutation(updateTopicMutation(competition.id));
  const [order, setOrder] = useState(topicOrder(competition, topics));
  const [minutes, setMinutes] = useState(competition.minutes_per_topic);
  const minutesPerTopic = order === "sequence" ? minutes : null;
  const timed = order === "all" ? topics.filter((topic) => topic.opens_at) : [];

  const unchanged =
    (order === "sequence") === competition.topics_in_sequence &&
    minutesPerTopic === competition.minutes_per_topic &&
    timed.length === 0;

  const reset = () => {
    update.reset();
    clear.reset();
  };

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();

        try {
          for (const topic of timed) {
            await clear.mutateAsync({ id: topic.id, opens_at: null });
          }
        } catch {
          return;
        }

        update.save({
          topics_in_sequence: order === "sequence",
          minutes_per_topic: minutesPerTopic,
        });
      }}
    >
      <Section
        title="Topics"
        description="How the topics open for each participant."
        footer={
          <>
            {update.isSuccess && unchanged ? (
              <Saved />
            ) : (
              <p className="me-auto text-sm text-muted-foreground">
                {update.isError || clear.isError ? (
                  <span role="alert" className="text-destructive">
                    Couldn't save how the topics open. Try again.
                  </span>
                ) : (
                  "Changes apply to everyone right away, also people partway through."
                )}
              </p>
            )}
            {canWrite && (
              <Button type="submit" data-variant="solid" disabled={update.isPending || clear.isPending || unchanged}>
                Save
              </Button>
            )}
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <p id={orderId} className="text-sm font-medium">
            How do the topics open?
          </p>
          <TopicOrderRadio
            labelledBy={orderId}
            value={order}
            onChange={(next) => {
              setOrder(next);
              reset();
            }}
            disabled={!canWrite}
          />
        </div>
        {order === "sequence" && (
          <div className="flex flex-col gap-1.5">
            <p id={minutesId} className="text-sm font-medium">
              Time limit per topic
            </p>
            <MinutesInput
              labelledBy={minutesId}
              value={minutes}
              onChange={(next) => {
                setMinutes(next);
                reset();
              }}
              disabled={!canWrite}
            />
            <p className="text-sm text-muted-foreground">
              Minutes from when the topic unlocks. Leave it empty for no limit.
            </p>
          </div>
        )}
        {order === "separately" && (
          <p className="text-sm text-muted-foreground">
            Give each topic its times on the{" "}
            <Link
              to="/dashboard/$organizationId/events/$competitionId/topics"
              params={{ organizationId: competition.organization_id, competitionId: competition.id }}
            >
              Topics page
            </Link>
            . A topic without its own opening opens with submissions.
          </p>
        )}
        {order === "all" && timed.length > 0 && (
          <p className="text-sm text-muted-foreground">Saving clears the topics' own opening times.</p>
        )}
      </Section>
    </form>
  );
}

function Publishing({ competition, canWrite }: { competition: Competition; canWrite: boolean }) {
  const update = useUpdate(competition.id);
  const published = competition.published_at !== null;

  return (
    <Section
      title={published ? "Published" : "Draft"}
      description={
        published
          ? `Participants can find and register for it since ${formatIn(new Date(competition.published_at!), competition.time_zone)}.`
          : "Only your organization can see it. Publish it to let participants register."
      }
      aside={
        canWrite && (
          <Button
            data-variant={published ? undefined : "solid"}
            disabled={update.isPending}
            onClick={() => update.save({ published: !published })}
          >
            {published ? "Unpublish" : "Publish"}
          </Button>
        )
      }
    >
      {update.isError && (
        <p role="alert" className="text-sm text-destructive">
          {isApiError(update.error, "CompetitionHasParticipants")
            ? "People have registered, so it can't be unpublished."
            : isApiError(update.error, "CompetitionHasNoTopics")
              ? "Add a topic before publishing."
              : `Couldn't ${published ? "unpublish" : "publish"} the event. Try again.`}
        </p>
      )}
    </Section>
  );
}

function Delete({ competition }: { competition: Competition }) {
  const remove = useMutation(deleteCompetitionMutation(competition));
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  return (
    <>
      <Section
        tone="danger"
        title="Delete event"
        description="Its participants and photos go with it."
        footer={
          <Button data-variant="destructive" onClick={() => setOpen(true)}>
            Delete event
          </Button>
        }
      />
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${competition.name}?`}
        description="Its participants and photos go with it. This can't be undone here."
        action="Delete event"
        onConfirm={() =>
          remove
            .mutateAsync()
            .then(() =>
              navigate({ to: "/dashboard/$organizationId", params: { organizationId: competition.organization_id } }),
            )
        }
        failure="Couldn't delete the event. Try again."
      />
    </>
  );
}
