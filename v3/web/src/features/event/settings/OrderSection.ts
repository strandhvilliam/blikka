import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { type Topic, UpdateTopic } from "@/api/topics.ts";
import { SettingsForm } from "@/components/Section.ts";
import { MinutesInput, TopicOrderRadio, topicOrder } from "@/components/TopicOrder.ts";
import { AppRoute } from "@/routes/routes.ts";
import { syncField } from "./syncField.ts";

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
