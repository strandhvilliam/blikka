import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText } from "@/api/client.ts";
import { CreateDivision, DeleteDivision, type Division, UpdateDivision } from "@/api/divisions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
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
} from "../NameRows.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const ChoiceSchema = Schema.Literals(["none", "divisions"]);

const choices = [
  {
    value: "none" as const,
    label: "No",
    description: "Everyone competes together.",
  },
  {
    value: "divisions" as const,
    label: "Yes",
    description: "Participants pick a division when they register, and judging and exports can split by it.",
  },
] as const;

const DivisionsMessage = UiSchema.TaggedEnum({
  SelectedChoice: { choice: ChoiceSchema },
  Renamed: { key: Schema.String, name: Schema.String },
  AddedAfter: { index: Schema.Number },
  Removed: { key: Schema.String },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  DeletedDivision: { id: Schema.String },
  CreatedDivision: { key: Schema.String, id: Schema.String },
  UpdatedDivision: { id: Schema.String },
  FailedSave: { error: ApiError },
});

const nextDivisionCommand = (
  competitionId: string,
  existing: ReadonlyArray<Division>,
  kept: ReadonlyArray<NameRow>,
  removedIds: ReadonlyArray<string>,
  syncedIds: ReadonlyArray<string>,
) => {
  for (const entry of existing) {
    if (!removedIds.includes(entry.id) && !kept.some((row) => row.id === entry.id)) {
      return DeleteDivision.make({ competitionId, id: entry.id }).pipe(
        Command.match({
          onSuccess: () => DivisionsMessage.DeletedDivision({ id: entry.id }),
          onFailure: (error) => DivisionsMessage.FailedSave({ error }),
        }),
      );
    }
  }

  for (const row of kept) {
    const name = row.name.trim();

    if (row.id === null) {
      return CreateDivision.make({ competitionId, body: { name } }).pipe(
        Command.match({
          onSuccess: (created) => DivisionsMessage.CreatedDivision({ key: row.key, id: created.id }),
          onFailure: (error) => DivisionsMessage.FailedSave({ error }),
        }),
      );
    }

    if (syncedIds.includes(row.id)) {
      continue;
    }

    const before = existing.find((entry) => entry.id === row.id);

    if (!before || before.name !== name) {
      const id = row.id;

      return UpdateDivision.make({ competitionId, id, body: { name } }).pipe(
        Command.match({
          onSuccess: () => DivisionsMessage.UpdatedDivision({ id }),
          onFailure: (error) => DivisionsMessage.FailedSave({ error }),
        }),
      );
    }
  }

  return null;
};

export const DivisionsAnswer = Html.component({
  name: "DivisionsAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    choice: Schema.NullOr(ChoiceSchema),
    rows: Schema.Array(NameRowSchema),
    focused: Schema.NullOr(Schema.String),
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    removedIds: Schema.Array(Schema.String),
    syncedIds: Schema.Array(Schema.String),
  }),
  message: DivisionsMessage,
  events: StepEvents,
}).make({
  init: ($) => {
    const initial = initNameRows($.props.divisions);

    return {
      choice: $.props.divisions.length > 0 ? "divisions" : null,
      rows: initial.rows,
      focused: initial.focused,
      submitting: false,
      error: null,
      removedIds: [],
      syncedIds: [],
    };
  },
  update: {
    SelectedChoice: ($, { choice }) => $.evolve({ choice }),
    Renamed: ($, { key, name }) => $.evolve({ rows: renameNameRow($.model.rows, key, name) }),
    AddedAfter: ($, { index }) => {
      const next = addNameRowAfter($.model.rows, index);

      return $.evolve({ rows: next.rows, focused: next.focused }).run(...focusNameRow(next.focused));
    },
    Removed: ($, { key }) => {
      const next = removeNameRow($.model.rows, key);

      return $.evolve({ rows: next.rows, focused: next.focused }).run(...focusNameRow(next.focused));
    },
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const kept = $.model.choice === "divisions" ? keptNameRows($.model.rows) : [];

      if ($.model.choice !== "none" && kept.length === 0) {
        return $.model;
      }

      const command = nextDivisionCommand($.props.competition.id, $.props.divisions, kept, $.model.removedIds, []);

      if (!command) {
        return $.emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ submitting: true, error: null, syncedIds: [] }).run(command);
    },
    DeletedDivision: ($, { id }) => {
      const removedIds = [...$.model.removedIds, id];
      const kept = $.model.choice === "divisions" ? keptNameRows($.model.rows) : [];

      const command = nextDivisionCommand(
        $.props.competition.id,
        $.props.divisions,
        kept,
        removedIds,
        $.model.syncedIds,
      );

      if (!command) {
        return $.evolve({ removedIds, submitting: false }).emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ removedIds }).run(command);
    },
    CreatedDivision: ($, { key, id }) => {
      const rows = markNameRowSaved($.model.rows, key, id);
      const syncedIds = [...$.model.syncedIds, id];
      const kept = $.model.choice === "divisions" ? keptNameRows(rows) : [];

      const command = nextDivisionCommand(
        $.props.competition.id,
        $.props.divisions,
        kept,
        $.model.removedIds,
        syncedIds,
      );

      if (!command) {
        return $.evolve({ rows, syncedIds, submitting: false }).emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ rows, syncedIds }).run(command);
    },
    UpdatedDivision: ($, { id }) => {
      const syncedIds = [...$.model.syncedIds, id];
      const kept = $.model.choice === "divisions" ? keptNameRows($.model.rows) : [];

      const command = nextDivisionCommand(
        $.props.competition.id,
        $.props.divisions,
        kept,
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
            CompetitionOpen: "Submissions have opened, so the divisions are fixed.",
            DivisionHasParticipants: "Participants have registered in a division, so it can't be removed.",
          },
          "Couldn't save the divisions. Try again.",
        ),
      }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");
    const { competition, divisions } = h.props;
    const kept = model.choice === "divisions" ? keptNameRows(model.rows) : [];
    const locked = hasOpened(competition);

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: DivisionsMessage.ClickedBack(),
        skip: DivisionsMessage.ClickedSkip(),
      }),
      labelId,
      question: "Do participants pick a division?",
      hint: "Such as phone and camera, with the same topics for everyone. Enter starts the next one.",
      complete: model.choice === "none" || kept.length > 0,
      submitting: model.submitting,
      error: model.error,
      onSubmit: DivisionsMessage.Submitted(),
      children: h.div.class("flex flex-col gap-6").children(
        ChoiceCards(h, {
          idPrefix: h.id("divisions-choice"),
          labelledBy: labelId,
          value: model.choice,
          options: choices,
          disabled: locked && divisions.length > 0,
          onChange: (choice) => DivisionsMessage.SelectedChoice({ choice }),
        }),
        model.choice === "divisions"
          ? h.div
              .attr("role", "group")
              .attr("data-slot", "setup-reveal")
              .attr("aria-labelledby", `${labelId}-divisions`)
              .class("flex flex-col gap-2 border-t border-border pt-6")
              .children(
                h.p.attr("id", `${labelId}-divisions`).class("mb-1 text-sm font-medium").children("Divisions"),
                ...NameRows(h, {
                  rows: model.rows,
                  focused: model.focused,
                  label: "Division",
                  placeholder: "Phone",
                  fixed: locked ? "Submissions have opened, so the divisions are fixed." : false,
                  onRename: (key, name) => DivisionsMessage.Renamed({ key, name }),
                  onAddAfter: (index) => DivisionsMessage.AddedAfter({ index }),
                  onRemove: (key) => DivisionsMessage.Removed({ key }),
                }),
              )
          : null,
      ),
    });
  },
});
