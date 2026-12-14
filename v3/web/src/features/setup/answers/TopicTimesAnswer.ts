import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { type Topic, UpdateTopic } from "@/api/topics.ts";
import { WallClockInput } from "@/components/WallClockInput.ts";
import { position } from "@/lib/format.ts";
import { instantOf, wallClockOf, zoneName } from "@/lib/timeZone.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const TopicTimeEntrySchema = Schema.Struct({
  topicId: Schema.String,
  opens: Schema.String,
  closes: Schema.String,
});

type TopicTimeEntry = typeof TopicTimeEntrySchema.Type;

const sameInstant = (a: string | null | undefined, b: string | null) =>
  (a ? new Date(a).getTime() : null) === (b ? new Date(b).getTime() : null);

const TopicTimesMessage = UiSchema.TaggedEnum({
  UpdatedOpens: { topicId: Schema.String, opens: Schema.String },
  UpdatedCloses: { topicId: Schema.String, closes: Schema.String },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  SavedTopic: { id: Schema.String },
  FailedSave: {},
});

const entryFor = (entries: ReadonlyArray<TopicTimeEntry>, topic: Topic, zone: string): TopicTimeEntry =>
  entries.find((entry) => entry.topicId === topic.id) ?? {
    topicId: topic.id,
    opens: wallClockOf(topic.opens_at, zone),
    closes: wallClockOf(topic.closes_at, zone),
  };

const updateEntry = (
  entries: ReadonlyArray<TopicTimeEntry>,
  topic: Topic,
  zone: string,
  change: { readonly opens?: string; readonly closes?: string },
): ReadonlyArray<TopicTimeEntry> => {
  const current = entryFor(entries, topic, zone);

  const updated: TopicTimeEntry = {
    topicId: topic.id,
    opens: change.opens ?? current.opens,
    closes: change.closes ?? current.closes,
  };

  return entries.some((entry) => entry.topicId === topic.id)
    ? entries.map((entry) => (entry.topicId === topic.id ? updated : entry))
    : [...entries, updated];
};

const nextChangedTopic = (
  topics: ReadonlyArray<Topic>,
  entries: ReadonlyArray<TopicTimeEntry>,
  zone: string,
  savedIds: ReadonlyArray<string>,
) => {
  for (const topic of topics) {
    if (savedIds.includes(topic.id)) {
      continue;
    }

    const row = entryFor(entries, topic, zone);
    const opens_at = instantOf(row.opens, zone);
    const closes_at = instantOf(row.closes, zone);

    if (!sameInstant(topic.opens_at, opens_at) || !sameInstant(topic.closes_at, closes_at)) {
      return { id: topic.id, opens_at, closes_at };
    }
  }

  return null;
};

export const TopicTimesAnswer = Html.component({
  name: "TopicTimesAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    entries: Schema.Array(TopicTimeEntrySchema),
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    savedIds: Schema.Array(Schema.String),
  }),
  message: TopicTimesMessage,
  events: StepEvents,
}).make({
  init: ($) => {
    const zone = $.props.competition.time_zone;

    return {
      entries: $.props.topics.map((topic) => ({
        topicId: topic.id,
        opens: wallClockOf(topic.opens_at, zone),
        closes: wallClockOf(topic.closes_at, zone),
      })),
      submitting: false,
      error: null,
      savedIds: [],
    };
  },
  update: {
    UpdatedOpens: ($, { topicId, opens }) => {
      const topic = $.props.topics.find((item) => item.id === topicId);

      if (!topic) {
        return $.model;
      }

      return $.evolve({
        entries: updateEntry($.model.entries, topic, $.props.competition.time_zone, { opens }),
      });
    },
    UpdatedCloses: ($, { topicId, closes }) => {
      const topic = $.props.topics.find((item) => item.id === topicId);

      if (!topic) {
        return $.model;
      }

      return $.evolve({
        entries: updateEntry($.model.entries, topic, $.props.competition.time_zone, { closes }),
      });
    },
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const zone = $.props.competition.time_zone;

      for (const topic of $.props.topics) {
        const row = entryFor($.model.entries, topic, zone);
        const opensAt = instantOf(row.opens, zone);
        const closesAt = instantOf(row.closes, zone);

        if (opensAt && closesAt && new Date(closesAt) <= new Date(opensAt)) {
          return $.evolve({ error: "A topic has to close after it opens." });
        }
      }

      const next = nextChangedTopic($.props.topics, $.model.entries, zone, []);

      if (!next) {
        return $.emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ submitting: true, error: null, savedIds: [] }).run(
        UpdateTopic.make({
          competitionId: $.props.competition.id,
          id: next.id,
          body: { opens_at: next.opens_at, closes_at: next.closes_at },
        }).pipe(
          Command.match({
            onSuccess: () => TopicTimesMessage.SavedTopic({ id: next.id }),
            onFailure: () => TopicTimesMessage.FailedSave(),
          }),
        ),
      );
    },
    SavedTopic: ($, { id }) => {
      const savedIds = [...$.model.savedIds, id];
      const next = nextChangedTopic($.props.topics, $.model.entries, $.props.competition.time_zone, savedIds);

      if (!next) {
        return $.evolve({ savedIds, submitting: false }).emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ savedIds }).run(
        UpdateTopic.make({
          competitionId: $.props.competition.id,
          id: next.id,
          body: { opens_at: next.opens_at, closes_at: next.closes_at },
        }).pipe(
          Command.match({
            onSuccess: () => TopicTimesMessage.SavedTopic({ id: next.id }),
            onFailure: () => TopicTimesMessage.FailedSave(),
          }),
        ),
      );
    },
    FailedSave: ($) => $.evolve({ submitting: false, error: "Couldn't save the times. Try again." }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");
    const zone = h.props.competition.time_zone;

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: TopicTimesMessage.ClickedBack(),
        skip: TopicTimesMessage.ClickedSkip(),
      }),
      labelId,
      question: "When does each topic open?",
      hint: `In ${zoneName(zone)}. A topic without times opens and closes with submissions. You can change them later on the Topics page.`,
      complete: true,
      submitting: model.submitting,
      error: model.error,
      onSubmit: TopicTimesMessage.Submitted(),
      children: h.ol
        .attr("aria-labelledby", labelId)
        .class("flex flex-col")
        .children(
          ...h.props.topics.map((topic, index) => {
            const row = entryFor(model.entries, topic, zone);

            return h.li
              .key(topic.id)
              .class("flex flex-col gap-3 border-t border-border py-5 last:border-b")
              .children(
                h.p
                  .class("font-medium wrap-anywhere")
                  .children(
                    h.span
                      .class("me-3 font-mono text-xs text-muted-foreground tabular-nums")
                      .children(position(index + 1)),
                    topic.name,
                  ),
                h.div.class("grid gap-4 @lg:grid-cols-2").children(
                  WallClockInput(h, {
                    label: "Opens",
                    of: topic.name,
                    value: row.opens,
                    onChange: (opens) => TopicTimesMessage.UpdatedOpens({ topicId: topic.id, opens }),
                  }),
                  WallClockInput(h, {
                    label: "Closes",
                    of: topic.name,
                    value: row.closes,
                    onChange: (closes) => TopicTimesMessage.UpdatedCloses({ topicId: topic.id, closes }),
                  }),
                ),
              );
          }),
        ),
    });
  },
});
