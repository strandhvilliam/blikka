import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { Textarea } from "@ui-sdk/react/textarea";
import { api, errorText, unwrap } from "@/api/client.ts";
import { type Competition, refreshEvent, updateCompetitionMutation } from "@/api/competitions.ts";
import { type Topic, topicsQuery } from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { SettingsForm } from "@/components/Section.tsx";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.tsx";
import { MinutesInput, TopicOrderRadio, topicOrder } from "@/components/TopicOrder.tsx";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { type ReferenceMode, formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { formatIn, instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowChange, windowDot, windowState } from "@/lib/window.ts";

type SectionProps = { competition: Competition; canWrite: boolean };

function useSyncedState<T>(serverValue: T, equals: (a: T, b: T) => boolean = Object.is) {
  const [synced, setSynced] = useState(serverValue);
  const [value, setValue] = useState(serverValue);

  if (!equals(serverValue, synced)) {
    const wasClean = equals(value, synced);

    setSynced(serverValue);

    if (wasClean) {
      setValue(serverValue);
    }
  }

  return [value, setValue] as const;
}

export function DetailsSection({ competition, canWrite }: SectionProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [name, setName] = useSyncedState(competition.name);
  const [description, setDescription] = useSyncedState(competition.description);
  const [timeZone, setTimeZone] = useSyncedState(competition.time_zone);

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
      <TimeZoneCombobox
        value={timeZone}
        onChange={(zone) => {
          setTimeZone(zone);
          update.reset();
        }}
        disabled={!canWrite}
      />
    </SettingsForm>
  );
}

const digitCounts = [3, 4, 5] as const;

export function NumbersSection({ competition, canWrite }: SectionProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [prefix, setPrefix] = useSyncedState(competition.reference_prefix ?? "");

  const [digits, setDigits] = useSyncedState(
    digitCounts.find((count) => count === competition.reference_digits) ?? null,
  );

  const [mode, setMode] = useSyncedState<ReferenceMode>(competition.reference_mode);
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

export function SubmissionsSection({ competition, canWrite }: SectionProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const zone = competition.time_zone;
  const [opens, setOpens] = useSyncedState(wallClockOf(competition.opens_at, zone));
  const [closes, setCloses] = useSyncedState(wallClockOf(competition.closes_at, zone));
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
          <Button
            data-agent-confirm={byHand[state]}
            disabled={update.isPending}
            onClick={() => update.mutate(windowChange[state]())}
          >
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
        <WallClockInput
          label="Opens"
          value={opens}
          onChange={(next) => {
            setOpens(next);
            update.reset();
          }}
        />
        <WallClockInput
          label="Closes"
          value={closes}
          onChange={(next) => {
            setCloses(next);
            update.reset();
          }}
        />
      </fieldset>
    </SettingsForm>
  );
}

export function OrderSection({ competition, topics, canWrite }: SectionProps & { topics: Array<Topic> }) {
  const orderId = useId();
  const minutesId = useId();
  const queryClient = useQueryClient();
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [clearing, setClearing] = useState(false);
  const [clearError, setClearError] = useState(false);
  const [order, setOrder] = useSyncedState(topicOrder(competition, topics));
  const [minutes, setMinutes] = useSyncedState(competition.minutes_per_topic);
  const minutesPerTopic = order === "sequence" ? minutes : null;
  const timed = order === "all" ? topics.filter((topic) => topic.opens_at) : [];

  const unchanged =
    (order === "sequence") === competition.topics_in_sequence &&
    minutesPerTopic === competition.minutes_per_topic &&
    timed.length === 0;

  const reset = () => {
    update.reset();
    setClearError(false);
  };

  const save = async () => {
    reset();

    if (timed.length > 0) {
      setClearing(true);

      try {
        for (const topic of timed) {
          await unwrap(api().PATCH("/topics/{id}", { params: { path: { id: topic.id } }, body: { opens_at: null } }));
        }

        await refreshEvent(queryClient, competition.id, topicsQuery(competition.id).queryKey);
      } catch {
        setClearError(true);

        return;
      } finally {
        setClearing(false);
      }
    }

    update.mutate({ topics_in_sequence: order === "sequence", minutes_per_topic: minutesPerTopic });
  };

  return (
    <SettingsForm
      title="Topics"
      description="How the topics open for each participant."
      canWrite={canWrite}
      saved={update.isSuccess && unchanged}
      error={(update.isError || clearError) && "Couldn't save how the topics open. Try again."}
      hint="Changes apply to everyone right away, also people partway through."
      disabled={update.isPending || clearing || unchanged}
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
