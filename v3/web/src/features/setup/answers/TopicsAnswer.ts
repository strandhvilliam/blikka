import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText } from "@/api/client.ts";
import { CreateTopic, DeleteTopic, type Topic, UpdateTopic } from "@/api/topics.ts";
import { UiButton } from "@/components/ui/kit.ts";
import type { NameRow } from "../NameRows.logic.ts";
import {
  NameRowSchema,
  NameRows,
  addNameRowAfter,
  focusNameRow,
  initNameRows,
  keptNameRows,
  markNameRowSaved,
  removeNameRow,
  renameNameRow,
  replaceNameRows,
} from "../NameRows.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const maxTopics = 100;

const fillNames = (count: number) => Array.from({ length: count }, (_, index) => `Topic ${index + 1}`);

const TopicsMessage = UiSchema.TaggedEnum({
  Renamed: { key: Schema.String, name: Schema.String },
  AddedAfter: { index: Schema.Number },
  Removed: { key: Schema.String },
  QuickFilled: { count: Schema.Number },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  DeletedTopic: { id: Schema.String },
  CreatedTopic: { key: Schema.String, id: Schema.String, position: Schema.Number, wantedPosition: Schema.Number },
  UpdatedTopic: { id: Schema.String },
  FailedSave: { error: ApiError },
});

const nextTopicCommand = (
  competitionId: string,
  existing: ReadonlyArray<Topic>,
  kept: ReadonlyArray<NameRow>,
  removedIds: ReadonlyArray<string>,
  syncedIds: ReadonlyArray<string>,
) => {
  for (const entry of existing) {
    if (!removedIds.includes(entry.id) && !kept.some((row) => row.id === entry.id)) {
      return DeleteTopic.make({ competitionId, id: entry.id }).pipe(
        Command.match({
          onSuccess: () => TopicsMessage.DeletedTopic({ id: entry.id }),
          onFailure: (error) => TopicsMessage.FailedSave({ error }),
        }),
      );
    }
  }

  for (const [index, row] of kept.entries()) {
    const place = index + 1;
    const name = row.name.trim();

    if (row.id === null) {
      return CreateTopic.make({ competitionId, name }).pipe(
        Command.match({
          onSuccess: (created) =>
            TopicsMessage.CreatedTopic({
              key: row.key,
              id: created.id,
              position: created.position,
              wantedPosition: place,
            }),
          onFailure: (error) => TopicsMessage.FailedSave({ error }),
        }),
      );
    }

    if (syncedIds.includes(row.id)) {
      continue;
    }

    const before = existing.find((entry) => entry.id === row.id);

    if (!before || before.name !== name || before.position !== place) {
      const id = row.id;

      return UpdateTopic.make({
        competitionId,
        id,
        body: { name, position: place },
      }).pipe(
        Command.match({
          onSuccess: () => TopicsMessage.UpdatedTopic({ id }),
          onFailure: (error) => TopicsMessage.FailedSave({ error }),
        }),
      );
    }
  }

  return null;
};

export const TopicsAnswer = Html.component({
  name: "TopicsAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    rows: Schema.Array(NameRowSchema),
    focused: Schema.NullOr(Schema.String),
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    removedIds: Schema.Array(Schema.String),
    syncedIds: Schema.Array(Schema.String),
  }),
  message: TopicsMessage,
  events: StepEvents,
}).make({
  init: ($) => {
    const initial = initNameRows($.props.topics);

    return {
      rows: initial.rows,
      focused: initial.focused,
      submitting: false,
      error: null,
      removedIds: [],
      syncedIds: [],
    };
  },
  update: {
    Renamed: ($, { key, name }) => $.evolve({ rows: renameNameRow($.model.rows, key, name) }),
    AddedAfter: ($, { index }) => {
      const next = addNameRowAfter($.model.rows, index);

      return $.evolve({ rows: next.rows, focused: next.focused }).run(...focusNameRow(next.focused));
    },
    Removed: ($, { key }) => {
      const next = removeNameRow($.model.rows, key);

      return $.evolve({ rows: next.rows, focused: next.focused }).run(...focusNameRow(next.focused));
    },
    QuickFilled: ($, { count }) => {
      const next = replaceNameRows(fillNames(count));

      return $.evolve({ rows: next.rows, focused: next.focused }).run(...focusNameRow(next.focused));
    },
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const kept = keptNameRows($.model.rows);

      if (kept.length === 0) {
        return $.model;
      }

      const command = nextTopicCommand($.props.competition.id, $.props.topics, kept, $.model.removedIds, []);

      if (!command) {
        return $.emit(StepEvents.Completed({ answers: { ...$.props.saved, topics: kept.length } }));
      }

      return $.evolve({ submitting: true, error: null, syncedIds: [] }).run(command);
    },
    DeletedTopic: ($, { id }) => {
      const removedIds = [...$.model.removedIds, id];
      const kept = keptNameRows($.model.rows);
      const command = nextTopicCommand($.props.competition.id, $.props.topics, kept, removedIds, $.model.syncedIds);

      if (!command) {
        return $.evolve({ submitting: false, removedIds }).emit(
          StepEvents.Completed({ answers: { ...$.props.saved, topics: kept.length } }),
        );
      }

      return $.evolve({ removedIds }).run(command);
    },
    CreatedTopic: ($, { key, id, position, wantedPosition }) => {
      const rows = markNameRowSaved($.model.rows, key, id);

      if (position !== wantedPosition) {
        return $.evolve({ rows }).run(
          UpdateTopic.make({
            competitionId: $.props.competition.id,
            id,
            body: { position: wantedPosition },
          }).pipe(
            Command.match({
              onSuccess: () => TopicsMessage.UpdatedTopic({ id }),
              onFailure: (error) => TopicsMessage.FailedSave({ error }),
            }),
          ),
        );
      }

      const syncedIds = [...$.model.syncedIds, id];
      const kept = keptNameRows(rows);
      const command = nextTopicCommand($.props.competition.id, $.props.topics, kept, $.model.removedIds, syncedIds);

      if (!command) {
        return $.evolve({ rows, syncedIds, submitting: false }).emit(
          StepEvents.Completed({ answers: { ...$.props.saved, topics: kept.length } }),
        );
      }

      return $.evolve({ rows, syncedIds }).run(command);
    },
    UpdatedTopic: ($, { id }) => {
      const syncedIds = [...$.model.syncedIds, id];
      const kept = keptNameRows($.model.rows);
      const command = nextTopicCommand($.props.competition.id, $.props.topics, kept, $.model.removedIds, syncedIds);

      if (!command) {
        return $.evolve({ syncedIds, submitting: false }).emit(
          StepEvents.Completed({ answers: { ...$.props.saved, topics: kept.length } }),
        );
      }

      return $.evolve({ syncedIds }).run(command);
    },
    FailedSave: ($, { error }) =>
      $.evolve({
        submitting: false,
        error: errorText(
          error,
          { CompetitionOpen: "Submissions have opened, so the topics are fixed." },
          "Couldn't save the topics. Try again.",
        ),
      }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");
    const kept = keptNameRows(model.rows);
    const { template, topics } = h.props;

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: TopicsMessage.ClickedBack(),
        skip: TopicsMessage.ClickedSkip(),
      }),
      labelId,
      question: "What will participants photograph?",
      hint:
        template === "marathon"
          ? "List the topics in order, or quick-fill 8 or 24 placeholders and rename them later."
          : "One topic is a single theme. For more, list them in the order participants get them. Enter starts the next one.",
      complete: kept.length > 0,
      submitting: model.submitting,
      error: model.error,
      onSubmit: TopicsMessage.Submitted(),
      children: h.div
        .attr("role", "group")
        .attr("aria-labelledby", labelId)
        .class("flex flex-col gap-3")
        .children(
          template === "marathon" && topics.length === 0
            ? h.div.class("flex flex-wrap items-center gap-2").children(
                h.span.class("text-xs text-muted-foreground").children("Quick fill:"),
                UiButton(h, {
                  variant: "ghost",
                  onClick: TopicsMessage.QuickFilled({ count: 8 }),
                  children: "8 topics",
                }),
                UiButton(h, {
                  variant: "ghost",
                  onClick: TopicsMessage.QuickFilled({ count: 24 }),
                  children: "24 topics",
                }),
              )
            : null,
          h.div.class("flex flex-col gap-2").children(
            ...NameRows(h, {
              rows: model.rows,
              focused: model.focused,
              label: "Topic",
              numbered: true,
              max: maxTopics,
              onRename: (key, name) => TopicsMessage.Renamed({ key, name }),
              onAddAfter: (index) => TopicsMessage.AddedAfter({ index }),
              onRemove: (key) => TopicsMessage.Removed({ key }),
            }),
          ),
        ),
    });
  },
});
