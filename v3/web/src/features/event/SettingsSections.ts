import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Competition, type CompetitionUpdate, UpdateCompetition } from "@/api/competitions.ts";
import { type Topic, UpdateTopic } from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { SettingsForm } from "@/components/Section.ts";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.ts";
import { MinutesInput, TopicOrderRadio, topicOrder } from "@/components/TopicOrder.ts";
import { UiButton, UiField, UiInput, UiSegmentedControl, UiTextarea } from "@/components/ui/kit.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { formatIn, instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { windowChange, windowDot, windowState } from "@/lib/window.ts";
import { AppRoute } from "@/routes/routes.ts";

const syncField = <T>(current: T, synced: T, nextServer: T): readonly [value: T, synced: T] =>
  Object.is(current, synced) ? [nextServer, nextServer] : [current, nextServer];

// ---------------------------------------------------------------------------
// DetailsSection
// ---------------------------------------------------------------------------

const DetailsMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedName: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  UpdatedTimeZone: { value: Schema.String },
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const DetailsSection = Html.component({
  name: "DetailsSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    syncedName: Schema.String,
    syncedDescription: Schema.String,
    syncedTimeZone: Schema.String,
    name: Schema.String,
    description: Schema.String,
    timeZone: Schema.String,
    saved: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: DetailsMessage,
}).make({
  init: ($) => ({
    syncedName: $.props.competition.name,
    syncedDescription: $.props.competition.description,
    syncedTimeZone: $.props.competition.time_zone,
    name: $.props.competition.name,
    description: $.props.competition.description,
    timeZone: $.props.competition.time_zone,
    saved: false,
    error: null,
  }),
  onPropsChange: (props, previous) => {
    if (
      props.competition.name !== previous.competition.name ||
      props.competition.description !== previous.competition.description ||
      props.competition.time_zone !== previous.competition.time_zone
    ) {
      return DetailsMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const [name, syncedName] = syncField($.model.name, $.model.syncedName, $.props.competition.name);

      const [description, syncedDescription] = syncField(
        $.model.description,
        $.model.syncedDescription,
        $.props.competition.description,
      );

      const [timeZone, syncedTimeZone] = syncField(
        $.model.timeZone,
        $.model.syncedTimeZone,
        $.props.competition.time_zone,
      );

      return $.evolve({ name, syncedName, description, syncedDescription, timeZone, syncedTimeZone });
    },
    UpdatedName: ($, { value }) => $.evolve({ name: value, error: null }),
    UpdatedDescription: ($, { value }) => $.evolve({ description: value, error: null }),
    UpdatedTimeZone: ($, { value }) => $.evolve({ timeZone: value, error: null }),
    Submitted: ($) => {
      const { competition } = $.props;
      const trimmedName = $.model.name.trim();
      const trimmedDesc = $.model.description.trim();

      if (!trimmedName) {
        return $.model;
      }

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({
          id: competition.id,
          body: { name: trimmedName, description: trimmedDesc, time_zone: $.model.timeZone },
        }).pipe(
          Command.match({
            onSuccess: () => DetailsMessage.Succeeded(),
            onFailure: (error) =>
              DetailsMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionNameTaken: "That name is taken. Try another." },
                  "Couldn't save the details. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) => $.evolve({ saved: true, error: null }),
    Failed: ($, { message }) => $.evolve({ saved: false, error: message }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);

    const unchanged =
      model.name.trim() === competition.name &&
      model.description.trim() === competition.description &&
      model.timeZone === competition.time_zone;

    return SettingsForm(h, {
      title: "Details",
      description: "What participants see on the event page, and the time zone its times are in.",
      canWrite,
      saved: model.saved && unchanged,
      error: model.error,
      disabled: pending || unchanged || !model.name.trim(),
      pending,
      onSubmit: DetailsMessage.Submitted(),
      children: [
        UiField(h, {
          id: h.id("name"),
          label: "Name",
          children: UiInput(h, {
            id: h.id("name"),
            required: true,
            maxLength: 100,
            disabled: !canWrite,
            value: model.name,
            onInput: (value) => DetailsMessage.UpdatedName({ value }),
          }),
        }),
        UiField(h, {
          id: h.id("description"),
          label: "Description",
          children: UiTextarea(h, {
            id: h.id("description"),
            maxLength: 2000,
            disabled: !canWrite,
            value: model.description,
            onInput: (value) => DetailsMessage.UpdatedDescription({ value }),
          }),
        }),
        TimeZoneCombobox(h, {
          id: h.id("time-zone"),
          value: model.timeZone,
          disabled: !canWrite,
          onChange: (value) => DetailsMessage.UpdatedTimeZone({ value }),
        }),
      ],
    });
  },
});

// ---------------------------------------------------------------------------
// NumbersSection
// ---------------------------------------------------------------------------

const digitCounts = [3, 4, 5] as const;

const DigitCountSchema = Schema.Literals([3, 4, 5]);

const ReferenceModeSchema = Schema.Literals(["assigned", "typed"]);

const normalizeDigits = (raw: number | null) => digitCounts.find((count) => count === raw) ?? null;

const NumbersMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedPrefix: { value: Schema.String },
  UpdatedDigits: { value: Schema.NullOr(DigitCountSchema) },
  UpdatedMode: { value: ReferenceModeSchema },
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const NumbersSection = Html.component({
  name: "NumbersSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    syncedPrefix: Schema.String,
    syncedDigits: Schema.NullOr(DigitCountSchema),
    syncedMode: ReferenceModeSchema,
    prefix: Schema.String,
    digits: Schema.NullOr(DigitCountSchema),
    mode: ReferenceModeSchema,
    saved: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: NumbersMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: ($) => {
    const prefix = $.props.competition.reference_prefix ?? "";
    const digits = normalizeDigits($.props.competition.reference_digits);
    const mode = $.props.competition.reference_mode;

    return {
      syncedPrefix: prefix,
      syncedDigits: digits,
      syncedMode: mode,
      prefix,
      digits,
      mode,
      saved: false,
      error: null,
    };
  },
  onPropsChange: (props, previous) => {
    if (
      props.competition.reference_prefix !== previous.competition.reference_prefix ||
      props.competition.reference_digits !== previous.competition.reference_digits ||
      props.competition.reference_mode !== previous.competition.reference_mode
    ) {
      return NumbersMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const [prefix, syncedPrefix] = syncField(
        $.model.prefix,
        $.model.syncedPrefix,
        $.props.competition.reference_prefix ?? "",
      );

      const [digits, syncedDigits] = syncField(
        $.model.digits,
        $.model.syncedDigits,
        normalizeDigits($.props.competition.reference_digits),
      );

      const [mode, syncedMode] = syncField($.model.mode, $.model.syncedMode, $.props.competition.reference_mode);

      return $.evolve({ prefix, syncedPrefix, digits, syncedDigits, mode, syncedMode });
    },
    UpdatedPrefix: ($, { value }) => $.evolve({ prefix: value, error: null }),
    UpdatedDigits: ($, { value }) => ($.props.canWrite ? $.evolve({ digits: value, error: null }) : $.model),
    UpdatedMode: ($, { value }) => $.evolve({ mode: value, error: null }),
    Submitted: ($) => {
      const { competition } = $.props;
      const value = $.model.prefix.trim().toUpperCase();
      const valid = value === "" || /^[A-Z]{1,5}$/.test(value);

      if (!valid) {
        return $.model;
      }

      const body: CompetitionUpdate =
        $.model.mode !== competition.reference_mode
          ? { reference_prefix: value || null, reference_digits: $.model.digits, reference_mode: $.model.mode }
          : { reference_prefix: value || null, reference_digits: $.model.digits };

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({ id: competition.id, body }).pipe(
          Command.match({
            onSuccess: () => NumbersMessage.Succeeded(),
            onFailure: (error) =>
              NumbersMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionOpen: "Submissions have opened, so how numbers are given is fixed." },
                  "Couldn't save the number settings. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) => $.evolve({ saved: true, error: null }),
    Failed: ($, { message }) => $.evolve({ saved: false, error: message }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);
    const opened = hasOpened(competition, new Date(h.reads.now));
    const value = model.prefix.trim().toUpperCase();
    const valid = value === "" || /^[A-Z]{1,5}$/.test(value);
    const modeLabelId = h.id("mode-label");
    const digitsLabelId = h.id("digits-label");

    const unchanged =
      value === (competition.reference_prefix ?? "") &&
      model.digits === competition.reference_digits &&
      model.mode === competition.reference_mode;

    return SettingsForm(h, {
      title: "Participant numbers",
      description:
        "Every participant has a number. The prefix and digits change how it reads: in the dashboard, on the event page and on what you print.",
      canWrite,
      saved: model.saved && unchanged,
      error: model.error,
      disabled: pending || unchanged || !valid,
      pending,
      onSubmit: NumbersMessage.Submitted(),
      children: [
        h.div.class("flex flex-col gap-3").children(
          h.p.attr("id", modeLabelId).class("text-sm font-medium").children(referenceModeQuestion),
          ChoiceCards(h, {
            idPrefix: h.id("mode-choice"),
            labelledBy: modeLabelId,
            value: model.mode,
            options: referenceModes,
            disabled: !canWrite || opened,
            onChange: (next) => NumbersMessage.UpdatedMode({ value: next }),
          }),
          opened
            ? h.p.class("text-sm text-muted-foreground").children("Submissions have opened, so this is fixed.")
            : null,
        ),
        UiField(h, {
          id: h.id("prefix"),
          label: "Prefix",
          error: valid ? null : "Use 1 to 5 letters, like SW.",
          children: UiInput(h, {
            id: h.id("prefix"),
            autocomplete: "off",
            placeholder: "None",
            maxLength: 5,
            class: "w-28 font-mono uppercase",
            disabled: !canWrite,
            invalid: !valid,
            value: model.prefix,
            onInput: (next) => NumbersMessage.UpdatedPrefix({ value: next }),
          }),
        }),
        h.div.attr("data-slot", "field").children(
          h.label.attr("id", digitsLabelId).attr("data-slot", "field-label").children("Digits"),
          UiSegmentedControl<typeof NumbersMessage.Type, "any" | "3" | "4" | "5">(h, {
            "aria-label": "Digits",
            value: model.digits === null ? "any" : `${model.digits}`,
            class: "w-fit",
            options: [
              { value: "any", label: "As is" },
              ...digitCounts.map((count) => ({
                value: `${count}` as const,
                label: h.span.class("font-mono text-xs").children(String(count)),
              })),
            ],
            onChange: (next) =>
              NumbersMessage.UpdatedDigits({
                value: digitCounts.find((count) => String(count) === next) ?? null,
              }),
          }),
          h.p
            .attr("data-slot", "field-description")
            .children(
              "Shorter numbers start with zeros. Numbers show as ",
              h.span
                .class("font-mono")
                .children(
                  formatReference(
                    { reference_prefix: valid ? value || null : null, reference_digits: model.digits },
                    42,
                  ),
                ),
              ".",
            ),
        ),
      ],
    });
  },
});

// ---------------------------------------------------------------------------
// SubmissionsSection
// ---------------------------------------------------------------------------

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
} as const;

const SubmissionsMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedOpens: { value: Schema.String },
  UpdatedCloses: { value: Schema.String },
  ClickedByHand: {},
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const SubmissionsSection = Html.component({
  name: "SubmissionsSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    syncedOpens: Schema.String,
    syncedCloses: Schema.String,
    opens: Schema.String,
    closes: Schema.String,
    saved: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: SubmissionsMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: ($) => {
    const zone = $.props.competition.time_zone;
    const opens = wallClockOf($.props.competition.opens_at, zone);
    const closes = wallClockOf($.props.competition.closes_at, zone);

    return {
      syncedOpens: opens,
      syncedCloses: closes,
      opens,
      closes,
      saved: false,
      error: null,
    };
  },
  onPropsChange: (props, previous) => {
    if (
      props.competition.opens_at !== previous.competition.opens_at ||
      props.competition.closes_at !== previous.competition.closes_at ||
      props.competition.time_zone !== previous.competition.time_zone
    ) {
      return SubmissionsMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const zone = $.props.competition.time_zone;

      const [opens, syncedOpens] = syncField(
        $.model.opens,
        $.model.syncedOpens,
        wallClockOf($.props.competition.opens_at, zone),
      );

      const [closes, syncedCloses] = syncField(
        $.model.closes,
        $.model.syncedCloses,
        wallClockOf($.props.competition.closes_at, zone),
      );

      return $.evolve({ opens, syncedOpens, closes, syncedCloses });
    },
    UpdatedOpens: ($, { value }) => $.evolve({ opens: value, error: null }),
    UpdatedCloses: ($, { value }) => $.evolve({ closes: value, error: null }),
    ClickedByHand: ($) => {
      const state = windowState($.props.competition, new Date($.reads.now));

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({ id: $.props.competition.id, body: windowChange[state]() }).pipe(
          Command.match({
            onSuccess: () => SubmissionsMessage.Succeeded(),
            onFailure: (error) =>
              SubmissionsMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionWindowInvalid: "Submissions have to close after they open." },
                  "Couldn't save the times. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Submitted: ($) => {
      const zone = $.props.competition.time_zone;

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({
          id: $.props.competition.id,
          body: { opens_at: instantOf($.model.opens, zone), closes_at: instantOf($.model.closes, zone) },
        }).pipe(
          Command.match({
            onSuccess: () => SubmissionsMessage.Succeeded(),
            onFailure: (error) =>
              SubmissionsMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionWindowInvalid: "Submissions have to close after they open." },
                  "Couldn't save the times. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) => $.evolve({ saved: true, error: null }),
    Failed: ($, { message }) => $.evolve({ saved: false, error: message }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);
    const zone = competition.time_zone;
    const now = new Date(h.reads.now);
    const state = windowState(competition, now);

    const unchanged =
      model.opens === wallClockOf(competition.opens_at, zone) &&
      model.closes === wallClockOf(competition.closes_at, zone);

    return SettingsForm(h, {
      title: "Submissions",
      description: h.span
        .class("flex items-start gap-2")
        .children(
          h.span.attr("aria-hidden", "true").class(`mt-[7px] size-1.5 shrink-0 rounded-full ${windowDot[state]}`),
          submissionsText(competition, now),
        ),
      aside: canWrite
        ? UiButton(h, {
            "data-agent-confirm": byHand[state],
            disabled: pending,
            onClick: SubmissionsMessage.ClickedByHand(),
            children: byHand[state],
          })
        : undefined,
      canWrite,
      saved: model.saved && unchanged,
      error: model.error,
      hint: `Times in ${zoneName(zone)}. Leave closing empty for no deadline.`,
      disabled: pending || unchanged,
      pending,
      onSubmit: SubmissionsMessage.Submitted(),
      children: h.fieldset
        .disabled(!canWrite)
        .class("grid gap-4 sm:grid-cols-2")
        .children(
          WallClockInput(h, {
            idPrefix: h.id("opens"),
            label: "Opens",
            value: model.opens,
            disabled: !canWrite,
            onChange: (value) => SubmissionsMessage.UpdatedOpens({ value }),
          }),
          WallClockInput(h, {
            idPrefix: h.id("closes"),
            label: "Closes",
            value: model.closes,
            disabled: !canWrite,
            onChange: (value) => SubmissionsMessage.UpdatedCloses({ value }),
          }),
        ),
    });
  },
});

// ---------------------------------------------------------------------------
// OrderSection
// ---------------------------------------------------------------------------

const TopicOrderSchema = Schema.Literals(["all", "sequence", "separately"]);

const OrderMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedOrder: { value: TopicOrderSchema },
  UpdatedMinutes: { value: Schema.NullOr(Schema.Number) },
  Submitted: {},
  ClearedTopic: {},
  Succeeded: {},
  Failed: {},
});

export const OrderSection = Html.component({
  name: "OrderSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    syncedOrder: TopicOrderSchema,
    syncedMinutes: Schema.NullOr(Schema.Number),
    order: TopicOrderSchema,
    minutes: Schema.NullOr(Schema.Number),
    clearingTopicIds: Schema.Array(Schema.String),
    saved: Schema.Boolean,
    error: Schema.Boolean,
  }),
  message: OrderMessage,
}).make({
  init: ($) => {
    const order = topicOrder($.props.competition, $.props.topics);
    const minutes = $.props.competition.minutes_per_topic;

    return {
      syncedOrder: order,
      syncedMinutes: minutes,
      order,
      minutes,
      clearingTopicIds: [],
      saved: false,
      error: false,
    };
  },
  onPropsChange: (props, previous) => {
    if (
      topicOrder(props.competition, props.topics) !== topicOrder(previous.competition, previous.topics) ||
      props.competition.minutes_per_topic !== previous.competition.minutes_per_topic
    ) {
      return OrderMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const [order, syncedOrder] = syncField(
        $.model.order,
        $.model.syncedOrder,
        topicOrder($.props.competition, $.props.topics),
      );

      const [minutes, syncedMinutes] = syncField(
        $.model.minutes,
        $.model.syncedMinutes,
        $.props.competition.minutes_per_topic,
      );

      return $.evolve({ order, syncedOrder, minutes, syncedMinutes });
    },
    UpdatedOrder: ($, { value }) => $.evolve({ order: value, error: false }),
    UpdatedMinutes: ($, { value }) => $.evolve({ minutes: value, error: false }),
    Submitted: ($) => {
      const { competition, topics } = $.props;
      const timedIds: Array<string> = [];

      if ($.model.order === "all") {
        for (const topic of topics) {
          if (topic.opens_at) {
            timedIds.push(topic.id);
          }
        }
      }

      if (timedIds.length > 0) {
        const [firstId, ...rest] = timedIds;

        return $.evolve({ saved: false, error: false, clearingTopicIds: rest }).run(
          UpdateTopic.make({
            competitionId: competition.id,
            id: firstId!,
            body: { opens_at: null },
          }).pipe(
            Command.match({
              onSuccess: () => OrderMessage.ClearedTopic(),
              onFailure: () => OrderMessage.Failed(),
            }),
          ),
        );
      }

      const minutesPerTopic = $.model.order === "sequence" ? $.model.minutes : null;

      return $.evolve({ saved: false, error: false }).run(
        UpdateCompetition.make({
          id: competition.id,
          body: { topics_in_sequence: $.model.order === "sequence", minutes_per_topic: minutesPerTopic },
        }).pipe(
          Command.match({
            onSuccess: () => OrderMessage.Succeeded(),
            onFailure: () => OrderMessage.Failed(),
          }),
        ),
      );
    },
    ClearedTopic: ($) => {
      const { competition } = $.props;

      if ($.model.clearingTopicIds.length > 0) {
        const [nextId, ...rest] = $.model.clearingTopicIds;

        return $.evolve({ clearingTopicIds: rest }).run(
          UpdateTopic.make({
            competitionId: competition.id,
            id: nextId!,
            body: { opens_at: null },
          }).pipe(
            Command.match({
              onSuccess: () => OrderMessage.ClearedTopic(),
              onFailure: () => OrderMessage.Failed(),
            }),
          ),
        );
      }

      const minutesPerTopic = $.model.order === "sequence" ? $.model.minutes : null;

      return $.run(
        UpdateCompetition.make({
          id: competition.id,
          body: { topics_in_sequence: $.model.order === "sequence", minutes_per_topic: minutesPerTopic },
        }).pipe(
          Command.match({
            onSuccess: () => OrderMessage.Succeeded(),
            onFailure: () => OrderMessage.Failed(),
          }),
        ),
      );
    },
    Succeeded: ($) => $.evolve({ saved: true, error: false, clearingTopicIds: [] }),
    Failed: ($) => $.evolve({ saved: false, error: true, clearingTopicIds: [] }),
  },
  view: (h, model) => {
    const { competition, topics, canWrite } = h.props;
    const orderId = h.id("order");
    const minutesId = h.id("minutes");
    const minutesPerTopic = model.order === "sequence" ? model.minutes : null;
    const timed = model.order === "all" ? topics.filter((topic) => topic.opens_at) : [];
    const pending = h.isRunning(UpdateCompetition) || h.isRunning(UpdateTopic) || model.clearingTopicIds.length > 0;

    const unchanged =
      (model.order === "sequence") === competition.topics_in_sequence &&
      minutesPerTopic === competition.minutes_per_topic &&
      timed.length === 0;

    return SettingsForm(h, {
      title: "Topics",
      description: "How the topics open for each participant.",
      canWrite,
      saved: model.saved && unchanged,
      error: model.error ? "Couldn't save how the topics open. Try again." : null,
      hint: "Changes apply to everyone right away, also people partway through.",
      disabled: pending || unchanged,
      pending,
      onSubmit: OrderMessage.Submitted(),
      children: [
        h.div.class("flex flex-col gap-3").children(
          h.p.attr("id", orderId).class("text-sm font-medium").children("How do the topics open?"),
          TopicOrderRadio(h, {
            labelledBy: orderId,
            value: model.order,
            disabled: !canWrite,
            onChange: (value) => OrderMessage.UpdatedOrder({ value }),
          }),
        ),
        model.order === "sequence"
          ? h.div.class("flex flex-col gap-1.5").children(
              h.p.attr("id", minutesId).class("text-sm font-medium").children("Time limit per topic"),
              MinutesInput(h, {
                labelledBy: minutesId,
                value: model.minutes,
                disabled: !canWrite,
                onChange: (value) => OrderMessage.UpdatedMinutes({ value }),
              }),
              h.p
                .class("text-sm text-muted-foreground")
                .children("Minutes from when the topic unlocks. Leave it empty for no limit."),
            )
          : null,
        model.order === "separately"
          ? h.p.class("text-sm text-muted-foreground").children(
              "Give each topic its times on the ",
              h.a
                .attr(
                  "href",
                  AppRoute.EventTopics.href({
                    params: { organizationId: competition.organization_id, competitionId: competition.id },
                  }),
                )
                .children("Topics page"),
              ". A topic without its own opening opens with submissions.",
            )
          : null,
        model.order === "all" && timed.length > 0
          ? h.p.class("text-sm text-muted-foreground").children("Saving clears the topics' own opening times.")
          : null,
      ],
    });
  },
});
