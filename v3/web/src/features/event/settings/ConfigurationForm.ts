import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Competition, type CompetitionUpdate, UpdateCompetition } from "@/api/competitions.ts";
import { type Topic, UpdateTopic } from "@/api/topics.ts";
import { SaveBar } from "@/components/SaveBar.ts";
import { topicOrder } from "@/components/TopicOrder.ts";
import { toastSuccess } from "@/components/ui/toast.ts";
import { NowShared } from "@/lib/now.ts";
import { instantOf, wallClockOf } from "@/lib/timeZone.ts";
import { windowChange, windowState } from "@/lib/window.ts";
import { AppNavigation } from "@/routes/routes.ts";
import { DetailsSection } from "./DetailsSection.ts";
import { isValidPrefix, normalizeDigits, NumbersSection } from "./NumbersSection.ts";
import { OrderSection } from "./OrderSection.ts";
import { SubmissionsSection } from "./SubmissionsSection.ts";
import { syncField } from "./syncField.ts";

const DigitCountSchema = Schema.Literals([3, 4, 5]);
const ReferenceModeSchema = Schema.Literals(["assigned", "typed"]);
const TopicOrderSchema = Schema.Literals(["all", "sequence", "separately"]);

const ConfigurationFormMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedName: { value: Schema.String },
  UpdatedDescription: { value: Schema.String },
  UpdatedTimeZone: { value: Schema.String },
  UpdatedOpens: { value: Schema.String },
  UpdatedCloses: { value: Schema.String },
  UpdatedPrefix: { value: Schema.String },
  UpdatedDigits: { value: Schema.NullOr(DigitCountSchema) },
  UpdatedMode: { value: ReferenceModeSchema },
  UpdatedOrder: { value: TopicOrderSchema },
  UpdatedMinutes: { value: Schema.NullOr(Schema.Number) },
  ClickedByHand: {},
  SucceededByHand: {},
  FailedByHand: { message: Schema.String },
  Discarded: {},
  Submitted: {},
  ClearedTopic: {},
  SucceededSave: { eventSlug: Schema.String },
  FailedSave: { message: Schema.String },
});

const ConfigurationFormModel = Schema.Struct({
  syncedName: Schema.String,
  syncedDescription: Schema.String,
  syncedTimeZone: Schema.String,
  syncedOpens: Schema.String,
  syncedCloses: Schema.String,
  syncedPrefix: Schema.String,
  syncedDigits: Schema.NullOr(DigitCountSchema),
  syncedMode: ReferenceModeSchema,
  syncedOrder: TopicOrderSchema,
  syncedMinutes: Schema.NullOr(Schema.Number),
  name: Schema.String,
  description: Schema.String,
  timeZone: Schema.String,
  opens: Schema.String,
  closes: Schema.String,
  prefix: Schema.String,
  digits: Schema.NullOr(DigitCountSchema),
  mode: ReferenceModeSchema,
  order: TopicOrderSchema,
  minutes: Schema.NullOr(Schema.Number),
  clearingTopicIds: Schema.Array(Schema.String),
  saveError: Schema.NullOr(Schema.String),
  byHandError: Schema.NullOr(Schema.String),
});

type ConfigurationFormState = typeof ConfigurationFormModel.Type;

const initialModel = (competition: Competition, topics: ReadonlyArray<Topic>): ConfigurationFormState => {
  const zone = competition.time_zone;
  const opens = wallClockOf(competition.opens_at, zone);
  const closes = wallClockOf(competition.closes_at, zone);
  const prefix = competition.reference_prefix ?? "";
  const digits = normalizeDigits(competition.reference_digits);
  const mode = competition.reference_mode;
  const order = topicOrder(competition, topics);
  const minutes = competition.minutes_per_topic;

  return {
    syncedName: competition.name,
    syncedDescription: competition.description,
    syncedTimeZone: zone,
    syncedOpens: opens,
    syncedCloses: closes,
    syncedPrefix: prefix,
    syncedDigits: digits,
    syncedMode: mode,
    syncedOrder: order,
    syncedMinutes: minutes,
    name: competition.name,
    description: competition.description,
    timeZone: zone,
    opens,
    closes,
    prefix,
    digits,
    mode,
    order,
    minutes,
    clearingTopicIds: [],
    saveError: null,
    byHandError: null,
  };
};

const buildCompetitionUpdate = (model: ConfigurationFormState, competition: Competition): CompetitionUpdate => {
  const body: CompetitionUpdate = {};
  const trimmedName = model.name.trim();
  const trimmedDesc = model.description.trim();

  if (trimmedName !== competition.name) {
    body.name = trimmedName;
  }

  if (trimmedDesc !== competition.description) {
    body.description = trimmedDesc;
  }

  if (model.timeZone !== competition.time_zone) {
    body.time_zone = model.timeZone;
  }

  const serverOpens = wallClockOf(competition.opens_at, competition.time_zone);
  const serverCloses = wallClockOf(competition.closes_at, competition.time_zone);

  if (model.opens !== serverOpens || model.closes !== serverCloses) {
    body.opens_at = instantOf(model.opens, model.timeZone);
    body.closes_at = instantOf(model.closes, model.timeZone);
  }

  const prefixValue = model.prefix.trim().toUpperCase();

  if (prefixValue !== (competition.reference_prefix ?? "")) {
    body.reference_prefix = prefixValue || null;
  }

  if (model.digits !== normalizeDigits(competition.reference_digits)) {
    body.reference_digits = model.digits;
  }

  if (model.mode !== competition.reference_mode) {
    body.reference_mode = model.mode;
  }

  const minutesPerTopic = model.order === "sequence" ? model.minutes : null;

  if ((model.order === "sequence") !== competition.topics_in_sequence) {
    body.topics_in_sequence = model.order === "sequence";
  }

  if (minutesPerTopic !== competition.minutes_per_topic) {
    body.minutes_per_topic = minutesPerTopic;
  }

  return body;
};

const saveErrorMatcher = {
  onSuccess: (updated: Competition) => ConfigurationFormMessage.SucceededSave({ eventSlug: updated.slug }),
  onFailure: (error: Parameters<typeof errorText>[0]) =>
    ConfigurationFormMessage.FailedSave({
      message: errorText(
        error,
        {
          CompetitionNameTaken: "That name is taken. Try another.",
          CompetitionWindowInvalid: "Submissions have to close after they open.",
          CompetitionOpen: "Submissions have opened, so how numbers are given is fixed.",
        },
        "Couldn't save the changes. Try again.",
      ),
    }),
};

export const ConfigurationForm = Html.component({
  name: "ConfigurationForm",
  props: Schema.Struct({
    orgSlug: Schema.String,
    competition: trustedJson<Competition>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    canWrite: Schema.Boolean,
  }),
  model: ConfigurationFormModel,
  message: ConfigurationFormMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: ($) => initialModel($.props.competition, $.props.topics),
  onPropsChange: (props, previous) => {
    if (
      props.competition.name !== previous.competition.name ||
      props.competition.description !== previous.competition.description ||
      props.competition.time_zone !== previous.competition.time_zone ||
      props.competition.opens_at !== previous.competition.opens_at ||
      props.competition.closes_at !== previous.competition.closes_at ||
      props.competition.reference_prefix !== previous.competition.reference_prefix ||
      props.competition.reference_digits !== previous.competition.reference_digits ||
      props.competition.reference_mode !== previous.competition.reference_mode ||
      props.competition.topics_in_sequence !== previous.competition.topics_in_sequence ||
      props.competition.minutes_per_topic !== previous.competition.minutes_per_topic ||
      topicOrder(props.competition, props.topics) !== topicOrder(previous.competition, previous.topics)
    ) {
      return ConfigurationFormMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const { competition, topics } = $.props;
      const zone = competition.time_zone;

      const [name, syncedName] = syncField($.model.name, $.model.syncedName, competition.name);

      const [description, syncedDescription] = syncField(
        $.model.description,
        $.model.syncedDescription,
        competition.description,
      );

      const [timeZone, syncedTimeZone] = syncField($.model.timeZone, $.model.syncedTimeZone, zone);

      const [opens, syncedOpens] = syncField(
        $.model.opens,
        $.model.syncedOpens,
        wallClockOf(competition.opens_at, zone),
      );

      const [closes, syncedCloses] = syncField(
        $.model.closes,
        $.model.syncedCloses,
        wallClockOf(competition.closes_at, zone),
      );

      const [prefix, syncedPrefix] = syncField(
        $.model.prefix,
        $.model.syncedPrefix,
        competition.reference_prefix ?? "",
      );

      const [digits, syncedDigits] = syncField(
        $.model.digits,
        $.model.syncedDigits,
        normalizeDigits(competition.reference_digits),
      );

      const [mode, syncedMode] = syncField($.model.mode, $.model.syncedMode, competition.reference_mode);

      const [order, syncedOrder] = syncField($.model.order, $.model.syncedOrder, topicOrder(competition, topics));

      const [minutes, syncedMinutes] = syncField($.model.minutes, $.model.syncedMinutes, competition.minutes_per_topic);

      return $.evolve({
        name,
        syncedName,
        description,
        syncedDescription,
        timeZone,
        syncedTimeZone,
        opens,
        syncedOpens,
        closes,
        syncedCloses,
        prefix,
        syncedPrefix,
        digits,
        syncedDigits,
        mode,
        syncedMode,
        order,
        syncedOrder,
        minutes,
        syncedMinutes,
      });
    },
    UpdatedName: ($, { value }) => $.evolve({ name: value, saveError: null }),
    UpdatedDescription: ($, { value }) => $.evolve({ description: value, saveError: null }),
    UpdatedTimeZone: ($, { value }) => $.evolve({ timeZone: value, saveError: null }),
    UpdatedOpens: ($, { value }) => $.evolve({ opens: value, saveError: null }),
    UpdatedCloses: ($, { value }) => $.evolve({ closes: value, saveError: null }),
    UpdatedPrefix: ($, { value }) => $.evolve({ prefix: value, saveError: null }),
    UpdatedDigits: ($, { value }) => ($.props.canWrite ? $.evolve({ digits: value, saveError: null }) : $.model),
    UpdatedMode: ($, { value }) => $.evolve({ mode: value, saveError: null }),
    UpdatedOrder: ($, { value }) => $.evolve({ order: value, saveError: null }),
    UpdatedMinutes: ($, { value }) => $.evolve({ minutes: value, saveError: null }),
    ClickedByHand: ($) => {
      const state = windowState($.props.competition, new Date($.reads.now));

      return $.evolve({ byHandError: null }).run(
        UpdateCompetition.make({ id: $.props.competition.id, body: windowChange[state]() }).pipe(
          Command.match({
            onSuccess: () => ConfigurationFormMessage.SucceededByHand(),
            onFailure: (error) =>
              ConfigurationFormMessage.FailedByHand({
                message: errorText(
                  error,
                  { CompetitionWindowInvalid: "Submissions have to close after they open." },
                  "Couldn't update submissions. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    SucceededByHand: ($) => $.evolve({ byHandError: null }),
    FailedByHand: ($, { message }) => $.evolve({ byHandError: message }),
    Discarded: ($) => $.set(initialModel($.props.competition, $.props.topics)),
    Submitted: ($) => {
      const { competition, topics, canWrite } = $.props;

      if (!canWrite || !$.model.name.trim() || !isValidPrefix($.model.prefix)) {
        return $.model;
      }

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

        return $.evolve({ saveError: null, clearingTopicIds: rest }).run(
          UpdateTopic.make({
            competitionId: competition.id,
            id: firstId!,
            body: { opens_at: null },
          }).pipe(
            Command.match({
              onSuccess: () => ConfigurationFormMessage.ClearedTopic(),
              onFailure: () =>
                ConfigurationFormMessage.FailedSave({ message: "Couldn't save the changes. Try again." }),
            }),
          ),
        );
      }

      const body = buildCompetitionUpdate($.model, competition);

      if (Object.keys(body).length === 0) {
        return $.model;
      }

      return $.evolve({ saveError: null }).run(
        UpdateCompetition.make({ id: competition.id, body }).pipe(Command.match(saveErrorMatcher)),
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
              onSuccess: () => ConfigurationFormMessage.ClearedTopic(),
              onFailure: () =>
                ConfigurationFormMessage.FailedSave({ message: "Couldn't save the changes. Try again." }),
            }),
          ),
        );
      }

      const body = buildCompetitionUpdate($.model, competition);

      if (Object.keys(body).length === 0) {
        return $.evolve({ saveError: null, clearingTopicIds: [] }).run(toastSuccess("Changes saved"));
      }

      return $.run(UpdateCompetition.make({ id: competition.id, body }).pipe(Command.match(saveErrorMatcher)));
    },
    SucceededSave: ($, { eventSlug }) => {
      const next = $.evolve({ saveError: null, clearingTopicIds: [] });

      if (eventSlug !== $.props.competition.slug) {
        return next.run(
          toastSuccess("Changes saved"),
          AppNavigation.EventConfiguration.replace({
            params: { orgSlug: $.props.orgSlug, eventSlug },
          }).pipe(Command.asNoop),
        );
      }

      return next.run(toastSuccess("Changes saved"));
    },
    FailedSave: ($, { message }) => $.evolve({ saveError: message, clearingTopicIds: [] }),
  },
  view: (h, model) => {
    const { competition, topics, canWrite } = h.props;
    const now = new Date(h.reads.now);
    const pending = h.isRunning(UpdateCompetition) || h.isRunning(UpdateTopic) || model.clearingTopicIds.length > 0;
    const timedToClear = model.order === "all" ? topics.filter((topic) => topic.opens_at) : [];
    const body = buildCompetitionUpdate(model, competition);
    const dirty = Object.keys(body).length > 0 || timedToClear.length > 0;
    const canSave = dirty && Boolean(model.name.trim()) && isValidPrefix(model.prefix);
    const showSaveBar = canWrite && (dirty || model.saveError !== null);

    return h.form
      .on("submit", ConfigurationFormMessage.Submitted())
      .class("flex flex-col gap-8 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-0")
      .children(
        DetailsSection(h, {
          name: model.name,
          description: model.description,
          timeZone: model.timeZone,
          canWrite,
          onNameChange: (value) => ConfigurationFormMessage.UpdatedName({ value }),
          onDescriptionChange: (value) => ConfigurationFormMessage.UpdatedDescription({ value }),
          onTimeZoneChange: (value) => ConfigurationFormMessage.UpdatedTimeZone({ value }),
        }),
        SubmissionsSection(h, {
          competition,
          now,
          timeZone: model.timeZone,
          opens: model.opens,
          closes: model.closes,
          canWrite,
          pending,
          byHandError: model.byHandError,
          onOpensChange: (value) => ConfigurationFormMessage.UpdatedOpens({ value }),
          onClosesChange: (value) => ConfigurationFormMessage.UpdatedCloses({ value }),
          onByHandClick: ConfigurationFormMessage.ClickedByHand(),
        }),
        NumbersSection(h, {
          competition,
          now,
          prefix: model.prefix,
          digits: model.digits,
          mode: model.mode,
          canWrite,
          onPrefixChange: (value) => ConfigurationFormMessage.UpdatedPrefix({ value }),
          onDigitsChange: (value) => ConfigurationFormMessage.UpdatedDigits({ value }),
          onModeChange: (value) => ConfigurationFormMessage.UpdatedMode({ value }),
        }),
        OrderSection(h, {
          orgSlug: h.props.orgSlug,
          competition,
          topics,
          order: model.order,
          minutes: model.minutes,
          canWrite,
          onOrderChange: (value) => ConfigurationFormMessage.UpdatedOrder({ value }),
          onMinutesChange: (value) => ConfigurationFormMessage.UpdatedMinutes({ value }),
        }),
        canWrite
          ? SaveBar(h, {
              open: showSaveBar,
              canSave,
              pending,
              error: model.saveError,
              onDiscard: ConfigurationFormMessage.Discarded(),
            })
          : null,
      );
  },
});
