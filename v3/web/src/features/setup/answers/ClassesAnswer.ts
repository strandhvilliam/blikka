import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import { NumberField } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { type Class, CreateClass, DeleteClass, UpdateClass } from "@/api/classes.ts";
import { ApiError, errorText } from "@/api/client.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { IconPlus, IconX } from "@/components/icons.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const ChoiceSchema = Schema.Literals(["none", "classes"]);

const choices = [
  {
    value: "none" as const,
    label: "No",
    description: "Every participant gets every topic.",
  },
  {
    value: "classes" as const,
    label: "Yes",
    description: "Participants pick a class when they register, and get only its range of topics.",
  },
] as const;

const ClassRowSchema = Schema.Struct({
  key: Schema.String,
  id: Schema.NullOr(Schema.String),
  name: Schema.String,
  firstPosition: Schema.Number,
  topicCount: Schema.Number,
});

type ClassRow = typeof ClassRowSchema.Type;

const ClassNameInputRef = Html.ref("ClassNameInput", "input");

const newClassRow = (topicCount: number, name = ""): ClassRow => ({
  key: crypto.randomUUID(),
  id: null,
  name,
  firstPosition: 1,
  topicCount: Math.max(1, topicCount),
});

const marathonDefaults = (totalTopics: number): ReadonlyArray<ClassRow> => {
  if (totalTopics >= 24) {
    return [newClassRow(8, "8 hours"), newClassRow(24, "24 hours")];
  }

  if (totalTopics > 8) {
    return [newClassRow(8, "8 hours"), newClassRow(totalTopics, `${totalTopics} topics`)];
  }

  if (totalTopics === 8) {
    return [newClassRow(8, "8 hours")];
  }

  return [newClassRow(totalTopics)];
};

const ClassesMessage = UiSchema.TaggedEnum({
  SelectedChoice: { choice: ChoiceSchema },
  RenamedRow: { key: Schema.String, name: Schema.String },
  UpdatedTopicCount: { key: Schema.String, topicCount: Schema.Number },
  AddedAfter: { index: Schema.Number },
  RemovedRow: { key: Schema.String },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  DeletedClass: { id: Schema.String },
  CreatedClass: { key: Schema.String, id: Schema.String },
  UpdatedClass: { id: Schema.String },
  FailedSave: { error: ApiError },
});

const nextClassCommand = (
  competitionId: string,
  existing: ReadonlyArray<Class>,
  kept: ReadonlyArray<ClassRow>,
  maxTopics: number,
  removedIds: ReadonlyArray<string>,
  syncedIds: ReadonlyArray<string>,
) => {
  for (const entry of existing) {
    if (!removedIds.includes(entry.id) && !kept.some((row) => row.id === entry.id)) {
      return DeleteClass.make({ competitionId, id: entry.id }).pipe(
        Command.match({
          onSuccess: () => ClassesMessage.DeletedClass({ id: entry.id }),
          onFailure: (error) => ClassesMessage.FailedSave({ error }),
        }),
      );
    }
  }

  for (const row of kept) {
    const name = row.name.trim();
    const topicCount = Math.max(1, Math.min(maxTopics - row.firstPosition + 1, row.topicCount));

    if (row.id === null) {
      return CreateClass.make({
        competitionId,
        body: {
          name,
          first_position: row.firstPosition,
          topic_count: topicCount,
        },
      }).pipe(
        Command.match({
          onSuccess: (created) => ClassesMessage.CreatedClass({ key: row.key, id: created.id }),
          onFailure: (error) => ClassesMessage.FailedSave({ error }),
        }),
      );
    }

    if (syncedIds.includes(row.id)) {
      continue;
    }

    const before = existing.find((entry) => entry.id === row.id);

    if (!before || before.name !== name || before.topic_count !== topicCount) {
      const id = row.id;

      return UpdateClass.make({
        competitionId,
        id,
        body: { name, topic_count: topicCount },
      }).pipe(
        Command.match({
          onSuccess: () => ClassesMessage.UpdatedClass({ id }),
          onFailure: (error) => ClassesMessage.FailedSave({ error }),
        }),
      );
    }
  }

  return null;
};

export const ClassesAnswer = Html.component({
  name: "ClassesAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    choice: Schema.NullOr(ChoiceSchema),
    rows: Schema.Array(ClassRowSchema),
    focused: Schema.NullOr(Schema.String),
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    removedIds: Schema.Array(Schema.String),
    syncedIds: Schema.Array(Schema.String),
  }),
  message: ClassesMessage,
  events: StepEvents,
}).make({
  init: ($) => {
    const maxTopics = Math.max(1, $.props.topics.length);

    const rows: ReadonlyArray<ClassRow> =
      $.props.classes.length > 0
        ? $.props.classes.map((entry) => ({
            key: entry.id,
            id: entry.id,
            name: entry.name,
            firstPosition: entry.first_position,
            topicCount: entry.topic_count,
          }))
        : $.props.template === "marathon"
          ? marathonDefaults(maxTopics)
          : [newClassRow(maxTopics)];

    return {
      choice: $.props.classes.length > 0 ? "classes" : $.props.template === "marathon" ? "classes" : null,
      rows,
      focused: rows[0]?.key ?? null,
      submitting: false,
      error: null,
      removedIds: [],
      syncedIds: [],
    };
  },
  update: {
    SelectedChoice: ($, { choice }) => $.evolve({ choice }),
    RenamedRow: ($, { key, name }) =>
      $.evolve({ rows: $.model.rows.map((item) => (item.key === key ? { ...item, name } : item)) }),
    UpdatedTopicCount: ($, { key, topicCount }) =>
      $.evolve({ rows: $.model.rows.map((item) => (item.key === key ? { ...item, topicCount } : item)) }),
    AddedAfter: ($, { index }) => {
      const maxTopics = Math.max(1, $.props.topics.length);
      const row = newClassRow(maxTopics);
      const rows = [...$.model.rows.slice(0, index + 1), row, ...$.model.rows.slice(index + 1)];

      return $.evolve({ rows, focused: row.key }).run(
        HtmlCommand.focus(ClassNameInputRef.at(row.key), () => Component.noop),
      );
    },
    RemovedRow: ($, { key }) => {
      const rest = $.model.rows.filter((other) => other.key !== key);

      if (rest.length > 0) {
        return $.evolve({ rows: rest });
      }

      const maxTopics = Math.max(1, $.props.topics.length);
      const row = newClassRow(maxTopics);

      return $.evolve({ rows: [row], focused: row.key }).run(
        HtmlCommand.focus(ClassNameInputRef.at(row.key), () => Component.noop),
      );
    },
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const kept = $.model.choice === "classes" ? $.model.rows.filter((row) => row.name.trim()) : [];

      if ($.model.choice !== "none" && kept.length === 0) {
        return $.model;
      }

      const maxTopics = Math.max(1, $.props.topics.length);

      const command = nextClassCommand(
        $.props.competition.id,
        $.props.classes,
        kept,
        maxTopics,
        $.model.removedIds,
        [],
      );

      if (!command) {
        return $.emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ submitting: true, error: null, syncedIds: [] }).run(command);
    },
    DeletedClass: ($, { id }) => {
      const removedIds = [...$.model.removedIds, id];
      const kept = $.model.choice === "classes" ? $.model.rows.filter((row) => row.name.trim()) : [];
      const maxTopics = Math.max(1, $.props.topics.length);

      const command = nextClassCommand(
        $.props.competition.id,
        $.props.classes,
        kept,
        maxTopics,
        removedIds,
        $.model.syncedIds,
      );

      if (!command) {
        return $.evolve({ removedIds, submitting: false }).emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ removedIds }).run(command);
    },
    CreatedClass: ($, { key, id }) => {
      const rows = $.model.rows.map((item) => (item.key === key ? { ...item, id } : item));
      const syncedIds = [...$.model.syncedIds, id];
      const kept = $.model.choice === "classes" ? rows.filter((row) => row.name.trim()) : [];
      const maxTopics = Math.max(1, $.props.topics.length);

      const command = nextClassCommand(
        $.props.competition.id,
        $.props.classes,
        kept,
        maxTopics,
        $.model.removedIds,
        syncedIds,
      );

      if (!command) {
        return $.evolve({ rows, syncedIds, submitting: false }).emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ rows, syncedIds }).run(command);
    },
    UpdatedClass: ($, { id }) => {
      const syncedIds = [...$.model.syncedIds, id];
      const kept = $.model.choice === "classes" ? $.model.rows.filter((row) => row.name.trim()) : [];
      const maxTopics = Math.max(1, $.props.topics.length);

      const command = nextClassCommand(
        $.props.competition.id,
        $.props.classes,
        kept,
        maxTopics,
        $.model.removedIds,
        syncedIds,
      );

      if (!command) {
        return $.evolve({ syncedIds, submitting: false }).emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ syncedIds }).run(command);
    },
    FailedSave: ($, { error }) =>
      $.evolve({
        submitting: false,
        error: errorText(
          error,
          {
            CompetitionOpen: "Submissions have opened, so the classes are fixed.",
            ClassRangeInvalid: "A class's topics have to be within the event's topics.",
            ClassHasParticipants: "Participants have registered in a class, so it can't be removed.",
          },
          "Couldn't save the classes. Try again.",
        ),
      }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");
    const { competition, classes, topics, template } = h.props;
    const maxTopics = Math.max(1, topics.length);
    const kept = model.choice === "classes" ? model.rows.filter((row) => row.name.trim()) : [];
    const locked = hasOpened(competition);

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: ClassesMessage.ClickedBack(),
        skip: ClassesMessage.ClickedSkip(),
      }),
      labelId,
      question: "Do participants pick a class?",
      hint:
        template === "marathon"
          ? "Set how many topics each class shoots, starting from topic 1. Adjust ranges later under Classes."
          : "Such as 8 hours and 24 hours. Enter starts the next one. Set custom start positions later under Classes.",
      complete: model.choice === "none" || kept.length > 0,
      submitting: model.submitting,
      error: model.error,
      onSubmit: ClassesMessage.Submitted(),
      children: h.div.class("flex flex-col gap-6").children(
        ChoiceCards(h, {
          idPrefix: h.id("classes-choice"),
          labelledBy: labelId,
          value: model.choice,
          options: choices,
          disabled: locked && classes.length > 0,
          onChange: (choice) => ClassesMessage.SelectedChoice({ choice }),
        }),
        model.choice === "classes"
          ? h.div
              .attr("role", "group")
              .attr("data-slot", "setup-reveal")
              .attr("aria-labelledby", `${labelId}-classes`)
              .class("flex flex-col gap-3 border-t border-border pt-6")
              .children(
                h.div
                  .class("flex items-baseline justify-between gap-2")
                  .children(
                    h.p.attr("id", `${labelId}-classes`).class("text-sm font-medium").children("Classes"),
                    h.span
                      .class("font-mono text-xs text-muted-foreground tabular-nums")
                      .children(`Out of ${topics.length} ${topics.length === 1 ? "topic" : "topics"}`),
                  ),
                h.ol.class("flex flex-col gap-2").children(
                  ...model.rows.map((row, index) => {
                    const rowMax = Math.max(1, maxTopics - row.firstPosition + 1);

                    return h.li
                      .key(row.key)
                      .class("flex items-center gap-2")
                      .children(
                        UiInput(h, {
                          "aria-label": `Class ${index + 1}`,
                          autofocus: row.key === model.focused,
                          autocomplete: "off",
                          placeholder: index === 0 ? (template === "marathon" ? "8 hours" : "Youth") : undefined,
                          maxLength: 100,
                          disabled: locked,
                          class: "min-w-0 flex-1",
                          value: row.name,
                          onInput: (name) => ClassesMessage.RenamedRow({ key: row.key, name }),
                        })
                          .ref(ClassNameInputRef.at(row.key))
                          .on(
                            "keydown",
                            ({ key, composing }) =>
                              key === "Enter" && !composing && row.name.trim()
                                ? ClassesMessage.AddedAfter({ index })
                                : undefined,
                            { preventDefault: true },
                          ),
                        h.div.class("flex shrink-0 items-center gap-1.5").children(
                          NumberField(h, {
                            key: `count-${row.key}`,
                            props: {
                              value: row.topicCount,
                              min: 1,
                              max: rowMax,
                              step: 1,
                              disabled: locked,
                            },
                            onEmit: {
                              Updated: ({ value }) =>
                                value !== null
                                  ? ClassesMessage.UpdatedTopicCount({ key: row.key, topicCount: value })
                                  : undefined,
                              Committed: () => undefined,
                            },
                            view: (field) =>
                              field
                                .root(h.div.attr("data-slot", "number-input"))
                                .children(
                                  field
                                    .group(h.div.attr("data-slot", "number-input-group").class("w-20"))
                                    .children(
                                      field.input(
                                        h.input
                                          .attr("data-slot", "number-input-control")
                                          .attr("aria-label", `Topics for class ${index + 1}`),
                                      ),
                                    ),
                                ),
                          }),
                          h.span.class("text-xs text-muted-foreground").children("topics"),
                        ),
                        !locked
                          ? UiButton(h, {
                              variant: "ghost",
                              "aria-label": `Remove class ${index + 1}`,
                              onClick: ClassesMessage.RemovedRow({ key: row.key }),
                              children: IconX(h, { "aria-hidden": true }),
                            })
                          : null,
                      );
                  }),
                ),
                locked
                  ? h.p
                      .class("text-sm text-muted-foreground")
                      .children("Submissions have opened, so the classes are fixed.")
                  : UiButton(h, {
                      variant: "ghost",
                      class: "-ms-2 self-start",
                      onClick: ClassesMessage.AddedAfter({ index: model.rows.length - 1 }),
                      children: [IconPlus(h, { "aria-hidden": true }), "Add class"],
                    }),
              )
          : null,
      ),
    });
  },
});
