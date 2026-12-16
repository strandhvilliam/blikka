import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText } from "@/api/client.ts";
import { CreateDivision, DeleteDivision, type Division, UpdateDivision } from "@/api/divisions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import {
  type DivisionIcon,
  DivisionIconPopover,
  DivisionIconSchema,
  nextDefaultDivisionIcon,
} from "@/components/divisionIcons.ts";
import { IconPlus, IconX } from "@/components/icons.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { NameRowInputRef, focusNameRow } from "../NameRows.ts";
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

const DivisionRowSchema = Schema.Struct({
  key: Schema.String,
  id: Schema.NullOr(Schema.String),
  name: Schema.String,
  icon: DivisionIconSchema,
});

type DivisionRow = typeof DivisionRowSchema.Type;

const newDivisionRow = (used: ReadonlyArray<DivisionIcon>): DivisionRow => ({
  key: crypto.randomUUID(),
  id: null,
  name: "",
  icon: nextDefaultDivisionIcon(used),
});

const initDivisionRows = (existing: ReadonlyArray<Division>) => {
  const rows: ReadonlyArray<DivisionRow> =
    existing.length > 0
      ? existing.map((entry) => ({ key: entry.id, id: entry.id, name: entry.name, icon: entry.icon }))
      : [newDivisionRow([])];

  return {
    rows,
    focused: rows[0]?.key ?? null,
  };
};

const keptDivisionRows = (rows: ReadonlyArray<DivisionRow>): ReadonlyArray<DivisionRow> =>
  rows.filter((row) => row.name.trim());

const DivisionsMessage = UiSchema.TaggedEnum({
  SelectedChoice: { choice: ChoiceSchema },
  Renamed: { key: Schema.String, name: Schema.String },
  SetIconMenuOpen: { key: Schema.String, open: Schema.Boolean },
  PickedIcon: { key: Schema.String, icon: DivisionIconSchema },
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
  kept: ReadonlyArray<DivisionRow>,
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
      return CreateDivision.make({ competitionId, body: { name, icon: row.icon } }).pipe(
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

    if (!before || before.name !== name || before.icon !== row.icon) {
      const id = row.id;

      return UpdateDivision.make({ competitionId, id, body: { name, icon: row.icon } }).pipe(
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
    rows: Schema.Array(DivisionRowSchema),
    focused: Schema.NullOr(Schema.String),
    openIconKey: Schema.NullOr(Schema.String),
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
    removedIds: Schema.Array(Schema.String),
    syncedIds: Schema.Array(Schema.String),
  }),
  message: DivisionsMessage,
  events: StepEvents,
}).make({
  init: ($) => {
    const initial = initDivisionRows($.props.divisions);

    return {
      choice: $.props.divisions.length > 0 ? "divisions" : null,
      rows: initial.rows,
      focused: initial.focused,
      openIconKey: null,
      submitting: false,
      error: null,
      removedIds: [],
      syncedIds: [],
    };
  },
  update: {
    SelectedChoice: ($, { choice }) => $.evolve({ choice }),
    Renamed: ($, { key, name }) =>
      $.evolve({ rows: $.model.rows.map((row) => (row.key === key ? { ...row, name } : row)) }),
    SetIconMenuOpen: ($, { key, open }) =>
      $.evolve({ openIconKey: open ? key : $.model.openIconKey === key ? null : $.model.openIconKey }),
    PickedIcon: ($, { key, icon }) =>
      $.evolve({
        rows: $.model.rows.map((row) => (row.key === key ? { ...row, icon } : row)),
        openIconKey: null,
      }),
    AddedAfter: ($, { index }) => {
      const row = newDivisionRow($.model.rows.map((entry) => entry.icon));
      const rows = [...$.model.rows.slice(0, index + 1), row, ...$.model.rows.slice(index + 1)];

      return $.evolve({ rows, focused: row.key, openIconKey: null }).run(...focusNameRow(row.key));
    },
    Removed: ($, { key }) => {
      const rest = $.model.rows.filter((other) => other.key !== key);

      if (rest.length > 0) {
        return $.evolve({
          rows: rest,
          focused: null,
          openIconKey: $.model.openIconKey === key ? null : $.model.openIconKey,
        });
      }

      const row = newDivisionRow([]);

      return $.evolve({ rows: [row], focused: row.key, openIconKey: null }).run(...focusNameRow(row.key));
    },
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const kept = $.model.choice === "divisions" ? keptDivisionRows($.model.rows) : [];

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
      const kept = $.model.choice === "divisions" ? keptDivisionRows($.model.rows) : [];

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
      const rows = $.model.rows.map((row) => (row.key === key ? { ...row, id } : row));
      const syncedIds = [...$.model.syncedIds, id];
      const kept = $.model.choice === "divisions" ? keptDivisionRows(rows) : [];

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
      const kept = $.model.choice === "divisions" ? keptDivisionRows($.model.rows) : [];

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
    const kept = model.choice === "divisions" ? keptDivisionRows(model.rows) : [];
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
                h.ol.class("flex flex-col gap-2").children(
                  ...model.rows.map((row, index) =>
                    h.li
                      .key(row.key)
                      .class("flex items-center gap-2")
                      .children(
                        DivisionIconPopover(h, {
                          key: `division-icon-${row.key}`,
                          value: row.icon,
                          open: model.openIconKey === row.key,
                          disabled: locked,
                          ariaLabel: `Icon for division ${index + 1}`,
                          onOpenChange: (open) => DivisionsMessage.SetIconMenuOpen({ key: row.key, open }),
                          onChange: (icon) => DivisionsMessage.PickedIcon({ key: row.key, icon }),
                        }),
                        UiInput(h, {
                          "aria-label": `Division ${index + 1}`,
                          autofocus: row.key === model.focused,
                          autocomplete: "off",
                          placeholder: index === 0 ? "Phone" : undefined,
                          maxLength: 100,
                          disabled: locked,
                          class: "min-w-0 flex-1",
                          value: row.name,
                          onInput: (name) => DivisionsMessage.Renamed({ key: row.key, name }),
                        })
                          .ref(NameRowInputRef.at(row.key))
                          .on(
                            "keydown",
                            ({ key, composing }) =>
                              key === "Enter" && !composing && row.name.trim()
                                ? DivisionsMessage.AddedAfter({ index })
                                : undefined,
                            { preventDefault: true },
                          ),
                        !locked
                          ? UiButton(h, {
                              variant: "ghost",
                              "aria-label": `Remove division ${index + 1}`,
                              onClick: DivisionsMessage.Removed({ key: row.key }),
                              children: IconX(h, { "aria-hidden": true }),
                            })
                          : null,
                      ),
                  ),
                ),
                locked
                  ? h.p
                      .class("text-sm text-muted-foreground")
                      .children("Submissions have opened, so the divisions are fixed.")
                  : UiButton(h, {
                      variant: "ghost",
                      class: "-ms-2 self-start",
                      onClick: DivisionsMessage.AddedAfter({ index: model.rows.length - 1 }),
                      children: [IconPlus(h, { "aria-hidden": true }), "Add division"],
                    }),
              )
          : null,
      ),
    });
  },
});
