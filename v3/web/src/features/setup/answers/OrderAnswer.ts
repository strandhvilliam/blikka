import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { UpdateCompetition } from "@/api/competitions.ts";
import { type Topic, UpdateTopic } from "@/api/topics.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, TopicOrderSchema, framePropsFor } from "./stepProps.ts";

const gantt = <M>(h: Html.H<M>, bars: ReadonlyArray<readonly [x: number, width: number, time?: string]>) =>
  h.svg
    .attrs({ viewBox: "0 0 104 48", fill: "currentColor" })
    .class("h-12 w-26")
    .children(
      ...bars.map(([x, width, time], row) => {
        let rect = h.rect.attrs({
          x: String(x),
          y: String(row * 13),
          width: String(width),
          height: "6",
          rx: "1",
        });

        if (row === 0) {
          rect = rect.attr("data-accent", "");
        }

        return h.g.key(String(row)).children(
          time
            ? h.svgText
                .attrs({
                  x: String(x + width + 3),
                  y: String(row * 13 + 5.5),
                  "font-size": "7",
                  "font-family": "var(--ui-font-mono)",
                  "fill-opacity": "0.55",
                })
                .children(time)
            : null,
          rect,
        );
      }),
    );

const orderOptions = <M>(h: Html.H<M>) =>
  [
    {
      value: "all" as const,
      label: "All at once",
      description: "Every topic opens together, and participants shoot them in any order.",
      art: gantt(h, [
        [0, 104],
        [0, 104],
        [0, 104],
        [0, 104],
      ]),
    },
    {
      value: "sequence" as const,
      label: "One after another",
      description: "The next topic unlocks when the previous one is done.",
      art: gantt(h, [
        [0, 26],
        [26, 26],
        [52, 26],
        [78, 26],
      ]),
    },
    {
      value: "separately" as const,
      label: "On a schedule",
      description: "Each topic opens and closes at its own time.",
      art: gantt(h, [
        [0, 12, "10:00"],
        [20, 12, "12:00"],
        [40, 12, "14:00"],
        [60, 12, "16:00"],
      ]),
    },
  ] as const;

const OrderMessage = UiSchema.TaggedEnum({
  SelectedOrder: { order: TopicOrderSchema },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  UpdatedCompetition: {},
  ClearedTopic: { id: Schema.String },
  FailedSave: {},
});

const nextTimedTopic = (topics: ReadonlyArray<Topic>, clearedIds: ReadonlyArray<string>): Topic | undefined =>
  topics.find((topic) => Boolean(topic.opens_at) && !clearedIds.includes(topic.id));

const clearTopicCommand = (competitionId: string, topicId: string) =>
  UpdateTopic.make({
    competitionId,
    id: topicId,
    body: { opens_at: null },
  }).pipe(
    Command.match({
      onSuccess: () => OrderMessage.ClearedTopic({ id: topicId }),
      onFailure: () => OrderMessage.FailedSave(),
    }),
  );

export const OrderAnswer = Html.component({
  name: "OrderAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    order: TopicOrderSchema,
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    clearedTopicIds: Schema.Array(Schema.String),
  }),
  message: OrderMessage,
  events: StepEvents,
}).make({
  init: ($) => ({
    order: $.props.saved.order,
    submitting: false,
    error: null,
    clearedTopicIds: [],
  }),
  update: {
    SelectedOrder: ($, { order }) => $.evolve({ order }),
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const inSequence = $.model.order === "sequence";

      if (inSequence !== $.props.competition.topics_in_sequence) {
        return $.evolve({ submitting: true, error: null }).run(
          UpdateCompetition.make({
            id: $.props.competition.id,
            body: { topics_in_sequence: inSequence, minutes_per_topic: null },
          }).pipe(
            Command.match({
              onSuccess: () => OrderMessage.UpdatedCompetition(),
              onFailure: () => OrderMessage.FailedSave(),
            }),
          ),
        );
      }

      if ($.model.order === "all") {
        const timed = nextTimedTopic($.props.topics, $.model.clearedTopicIds);

        if (timed) {
          return $.evolve({ submitting: true, error: null }).run(clearTopicCommand($.props.competition.id, timed.id));
        }
      }

      return $.emit(StepEvents.Completed({ answers: { topics: $.props.topics.length, order: $.model.order } }));
    },
    UpdatedCompetition: ($) => {
      if ($.model.order === "all") {
        const timed = nextTimedTopic($.props.topics, $.model.clearedTopicIds);

        if (timed) {
          return $.run(clearTopicCommand($.props.competition.id, timed.id));
        }
      }

      return $.evolve({ submitting: false }).emit(
        StepEvents.Completed({ answers: { topics: $.props.topics.length, order: $.model.order } }),
      );
    },
    ClearedTopic: ($, { id }) => {
      const clearedTopicIds = [...$.model.clearedTopicIds, id];
      const next = nextTimedTopic($.props.topics, clearedTopicIds);

      if (next) {
        return $.evolve({ clearedTopicIds }).run(clearTopicCommand($.props.competition.id, next.id));
      }

      return $.evolve({ clearedTopicIds, submitting: false }).emit(
        StepEvents.Completed({ answers: { topics: $.props.topics.length, order: $.model.order } }),
      );
    },
    FailedSave: ($) => $.evolve({ submitting: false, error: "Couldn't save how the topics open. Try again." }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: OrderMessage.ClickedBack(),
        skip: OrderMessage.ClickedSkip(),
      }),
      labelId,
      question: "How do the topics open?",
      hint: "You can change it later in Configuration.",
      complete: true,
      submitting: model.submitting,
      error: model.error,
      onSubmit: OrderMessage.Submitted(),
      children: ChoiceCards(h, {
        idPrefix: h.id("order"),
        labelledBy: labelId,
        value: model.order,
        options: orderOptions(h),
        onChange: (order) => OrderMessage.SelectedOrder({ order }),
      }),
    });
  },
});
