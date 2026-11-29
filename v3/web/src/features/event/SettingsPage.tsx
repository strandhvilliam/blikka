import { type UseMutationResult, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import { errorText } from "@/api/client.ts";
import {
  type Competition,
  type CompetitionUpdate,
  deleteCompetitionMutation,
  eventKey,
  publishCompetitionMutation,
  unpublishCompetitionMutation,
  updateCompetitionMutation,
} from "@/api/competitions.ts";
import { type Topic, topicsQuery, updateTopicMutation } from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { Section, SettingsForm } from "@/components/Section.tsx";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.tsx";
import { MinutesInput, TopicOrderRadio, topicOrder } from "@/features/topics/TopicOrder.tsx";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { type ReferenceMode, formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { formatIn, instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { useCompetition } from "@/lib/useCompetition.ts";
import { useNow } from "@/lib/useNow.ts";
import { useCan } from "@/lib/useOrganization.ts";
import { windowChange, windowDot, windowState } from "@/lib/window.ts";

type Update = UseMutationResult<Competition, Error, CompetitionUpdate>;

type SectionProps = { competition: Competition; canWrite: boolean; update: Update };

export function SettingsPage() {
  const competition = useCompetition();
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const canWrite = useCan("competitions:write");
  // Each section is keyed by what it edits, so a save elsewhere (or by someone else) gives it the new values to
  // start from. Its mutation lives here so that "Saved" survives the remount its own save causes.
  const details = useMutation(updateCompetitionMutation(competition.id));
  const times = useMutation(updateCompetitionMutation(competition.id));
  const order = useMutation(updateCompetitionMutation(competition.id));
  const numbers = useMutation(updateCompetitionMutation(competition.id));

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
        <Submissions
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

function Details({ competition, canWrite, update }: SectionProps) {
  const [name, setName] = useState(competition.name);
  const [description, setDescription] = useState(competition.description);
  const [timeZone, setTimeZone] = useState(competition.time_zone);

  const unchanged =
    name.trim() === competition.name &&
    description.trim() === competition.description &&
    timeZone === competition.time_zone;

  return (
    <SettingsForm
      title="Details"
      description="What participants see on the event page, and the time zone its times are in."
      canWrite={canWrite}
      saved={update.isSuccess && unchanged}
      error={
        update.isError &&
        errorText(
          update.error,
          { CompetitionNameTaken: "That name is taken. Try another." },
          "Couldn't save the details. Try again.",
        )
      }
      disabled={update.isPending || unchanged || !name.trim()}
      onSubmit={() => update.mutate({ name: name.trim(), description: description.trim(), time_zone: timeZone })}
      onChange={() => update.isError && update.reset()}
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
    </SettingsForm>
  );
}

// How many digits a number can be padded to. "As is" pads nothing.
const digitCounts = [3, 4, 5] as const;

function Numbers({ competition, canWrite, update }: SectionProps) {
  const [prefix, setPrefix] = useState(competition.reference_prefix ?? "");
  const [digits, setDigits] = useState(digitCounts.find((count) => count === competition.reference_digits) ?? null);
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
    <SettingsForm
      title="Participant numbers"
      description="Every participant has a number. The prefix and digits change how it reads: in the dashboard, on the event page and on what you print."
      canWrite={canWrite}
      saved={update.isSuccess && unchanged}
      error={
        update.isError &&
        errorText(
          update.error,
          { CompetitionOpen: "Submissions have opened, so how numbers are given is fixed." },
          "Couldn't save the number settings. Try again.",
        )
      }
      disabled={update.isPending || unchanged || !valid}
      onSubmit={() =>
        update.mutate({
          reference_prefix: value || null,
          reference_digits: digits,
          // Fixed once submissions open, so only sent when it changes and a prefix can still be saved.
          ...(mode !== competition.reference_mode && { reference_mode: mode }),
        })
      }
      onChange={() => update.isError && update.reset()}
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
              setDigits(digitCounts.find((count) => String(count) === next) ?? null);
              update.reset();
            }
          }}
          className="w-fit"
        >
          <SegmentedControlIndicator />
          <SegmentedControlItem value="any">As is</SegmentedControlItem>
          {digitCounts.map((count) => (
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
    </SettingsForm>
  );
}

const submissionsText = (competition: Competition, now: Date) => {
  const { opens_at, closes_at } = competition;
  const at = (iso: string) => formatIn(iso, competition.time_zone);
  const state = windowState(competition, now);

  if (state === "closed") {
    return `Closed ${at(closes_at!)}.`;
  }

  if (state === "not-open") {
    return opens_at ? `Opens ${at(opens_at)}.` : "Not open yet.";
  }

  return `Open since ${at(opens_at!)}${closes_at ? `, closes ${at(closes_at)}` : ", no deadline"}.`;
};

const byHand = {
  "not-open": "Open submissions now",
  open: "Close submissions now",
  closed: "Reopen submissions",
};

function Submissions({ competition, canWrite, update }: SectionProps) {
  const zone = competition.time_zone;
  const [opens, setOpens] = useState(wallClockOf(competition.opens_at, zone));
  const [closes, setCloses] = useState(wallClockOf(competition.closes_at, zone));
  const now = useNow();
  const state = windowState(competition, now);

  const unchanged =
    opens === wallClockOf(competition.opens_at, zone) && closes === wallClockOf(competition.closes_at, zone);

  return (
    <SettingsForm
      title="Submissions"
      description={
        <span className="flex items-start gap-2">
          <span aria-hidden className={`mt-[7px] size-1.5 shrink-0 rounded-full ${windowDot[state]}`} />
          {submissionsText(competition, now)}
        </span>
      }
      aside={
        canWrite && (
          <Button type="button" disabled={update.isPending} onClick={() => update.mutate(windowChange[state]())}>
            {byHand[state]}
          </Button>
        )
      }
      canWrite={canWrite}
      saved={update.isSuccess && unchanged}
      error={
        update.isError &&
        errorText(
          update.error,
          { CompetitionWindowInvalid: "Submissions have to close after they open." },
          "Couldn't save the times. Try again.",
        )
      }
      hint={<>Times in {zoneName(zone)}. Leave closing empty for no deadline.</>}
      disabled={update.isPending || unchanged}
      onSubmit={() => update.mutate({ opens_at: instantOf(opens, zone), closes_at: instantOf(closes, zone) })}
      onChange={() => update.isError && update.reset()}
    >
      <fieldset disabled={!canWrite} className="grid gap-4 sm:grid-cols-2">
        <WallClockInput label="Opens" value={opens} onChange={setOpens} />
        <WallClockInput label="Closes" value={closes} onChange={setCloses} />
      </fieldset>
    </SettingsForm>
  );
}

function Order({ competition, topics, canWrite, update }: SectionProps & { topics: Array<Topic> }) {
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

  const save = async () => {
    try {
      for (const topic of timed) {
        await clear.mutateAsync({ id: topic.id, opens_at: null });
      }
    } catch {
      return;
    }

    update.mutate({ topics_in_sequence: order === "sequence", minutes_per_topic: minutesPerTopic });
  };

  return (
    <SettingsForm
      title="Topics"
      description="How the topics open for each participant."
      canWrite={canWrite}
      saved={update.isSuccess && unchanged}
      error={(update.isError || clear.isError) && "Couldn't save how the topics open. Try again."}
      hint="Changes apply to everyone right away, also people partway through."
      disabled={update.isPending || clear.isPending || unchanged}
      onSubmit={() => void save()}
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
    </SettingsForm>
  );
}

function Publishing({ competition, canWrite }: { competition: Competition; canWrite: boolean }) {
  const publish = useMutation(publishCompetitionMutation(competition.id));
  const unpublish = useMutation(unpublishCompetitionMutation(competition.id));
  const published = competition.published_at !== null;
  const active = published ? unpublish : publish;

  return (
    <Section
      title={published ? "Published" : "Draft"}
      description={
        competition.published_at
          ? `Participants can find and register for it since ${formatIn(competition.published_at, competition.time_zone)}.`
          : "Only your organization can see it. Publish it to let participants register."
      }
      aside={
        canWrite && (
          <Button
            data-variant={published ? undefined : "solid"}
            disabled={active.isPending}
            onClick={() => active.mutate()}
          >
            {published ? "Unpublish" : "Publish"}
          </Button>
        )
      }
    >
      {active.isError && (
        <FormError>
          {errorText(
            active.error,
            {
              CompetitionHasParticipants: "People have registered, so it can't be unpublished.",
              CompetitionHasNoTopics: "Add a topic before publishing.",
            },
            `Couldn't ${published ? "unpublish" : "publish"} the event. Try again.`,
          )}
        </FormError>
      )}
    </Section>
  );
}

function Delete({ competition }: { competition: Competition }) {
  const remove = useMutation(deleteCompetitionMutation(competition));
  const queryClient = useQueryClient();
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
        onConfirm={async () => {
          await remove.mutateAsync();
          await navigate({ to: "/dashboard/$organizationId", params: { organizationId: competition.organization_id } });
          queryClient.removeQueries({ queryKey: eventKey(competition.id) });
        }}
        failure="Couldn't delete the event. Try again."
      />
    </>
  );
}
