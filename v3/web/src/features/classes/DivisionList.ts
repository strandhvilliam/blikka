import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { CreateDivision, DeleteDivision, type Division, UpdateDivision } from "@/api/divisions.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconPlus } from "@/components/icons.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { GroupRow, ListHeader } from "./GroupRow.ts";

const dialogDescription = "Participants pick a division when they register.";

const DivisionFormMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  Submitted: {},
  Saved: {},
  Failed: {},
});

const DivisionFormEvents = UiSchema.TaggedEnum({
  Done: {},
});

const DivisionForm = Html.component({
  name: "DivisionForm",
  props: Schema.Struct({
    competitionId: Schema.String,
    current: Schema.optional(trustedJson<Division>()),
  }),
  model: Schema.Struct({
    name: Schema.String,
    failed: Schema.Boolean,
  }),
  message: DivisionFormMessage,
  events: DivisionFormEvents,
}).make({
  init: ($) => ({
    name: $.props.current?.name ?? "",
    failed: false,
  }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name, failed: false }),
    Submitted: ($) => {
      const trimmed = $.model.name.trim();

      if (!trimmed) {
        return $.model;
      }

      const matcher = Command.match({
        onSuccess: () => DivisionFormMessage.Saved(),
        onFailure: () => DivisionFormMessage.Failed(),
      });

      const command = $.props.current
        ? UpdateDivision.make({
            competitionId: $.props.competitionId,
            id: $.props.current.id,
            body: { name: trimmed },
          }).pipe(matcher)
        : CreateDivision.make({
            competitionId: $.props.competitionId,
            body: { name: trimmed },
          }).pipe(matcher);

      return $.evolve({ failed: false }).run(command);
    },
    Saved: ($) => $.evolve({ failed: false }).emit(DivisionFormEvents.Done()),
    Failed: ($) => $.evolve({ failed: true }),
  },
  view: (h, model) => {
    const pending = h.isRunning(CreateDivision) || h.isRunning(UpdateDivision);
    const trimmed = model.name.trim();

    return h.form
      .class("flex flex-col gap-6")
      .on("submit", DivisionFormMessage.Submitted())
      .children(
        UiField(h, {
          label: "Name",
          children: UiInput(h, {
            autofocus: true,
            autocomplete: "off",
            placeholder: "Phone",
            required: true,
            maxLength: 100,
            value: model.name,
            onInput: (name) => DivisionFormMessage.UpdatedName({ name }),
          }),
        }),
        FormError(h, model.failed ? "Couldn't save the division. Try again." : null, "-mt-2"),
        UiButton(h, {
          type: "submit",
          variant: "solid",
          class: "self-end",
          disabled: pending || !trimmed,
          pending,
          children: h.props.current ? "Save" : "Add division",
        }),
      );
  },
});

const ActiveDivisionAction = Schema.Struct({
  kind: Schema.Literals(["edit", "delete"]),
  entry: trustedJson<Division>(),
});

const DivisionListMessage = UiSchema.TaggedEnum({
  SetMenuOpen: { id: Schema.String, open: Schema.Boolean },
  OpenedActive: { kind: Schema.Literals(["edit", "delete"]), entry: trustedJson<Division>() },
  SetActiveOpen: { open: Schema.Boolean },
  ConfirmedDelete: {},
  Deleted: {},
  FailedDelete: { message: Schema.String },
});

export const DivisionList = Html.component({
  name: "DivisionList",
  props: Schema.Struct({
    competitionId: Schema.String,
    divisions: trustedJson<ReadonlyArray<Division>>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    openMenuId: Schema.NullOr(Schema.String),
    active: Schema.NullOr(ActiveDivisionAction),
    deleteError: Schema.NullOr(Schema.String),
  }),
  message: DivisionListMessage,
}).make({
  init: () => ({
    openMenuId: null,
    active: null,
    deleteError: null,
  }),
  update: {
    SetMenuOpen: ($, { id, open }) =>
      $.evolve({ openMenuId: open ? id : $.model.openMenuId === id ? null : $.model.openMenuId }),
    OpenedActive: ($, { kind, entry }) => $.evolve({ openMenuId: null, active: { kind, entry }, deleteError: null }),
    SetActiveOpen: ($, { open }) => (open ? $.model : $.evolve({ active: null, deleteError: null })),
    ConfirmedDelete: ($) => {
      if ($.model.active?.kind !== "delete") {
        return $.model;
      }

      return $.evolve({ deleteError: null }).run(
        DeleteDivision.make({ competitionId: $.props.competitionId, id: $.model.active.entry.id }).pipe(
          Command.match({
            onSuccess: () => DivisionListMessage.Deleted(),
            onFailure: (cause) =>
              DivisionListMessage.FailedDelete({
                message: errorText(
                  cause,
                  { DivisionHasParticipants: "Participants have registered in this division, so it can't be deleted." },
                  "Couldn't delete the division. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Deleted: ($) => $.evolve({ active: null, deleteError: null }),
    FailedDelete: ($, { message }) => $.evolve({ deleteError: message }),
  },
  view: (h, model) => {
    const { competitionId, divisions, canWrite } = h.props;

    if (divisions.length === 0) {
      return h.p
        .class("px-5 py-4 text-sm text-muted-foreground")
        .children(
          "No divisions yet. Add some, such as phone and camera, to have participants pick one when they register.",
        );
    }

    return h.div.style({ display: "contents" }).children(
      h.ul.class("flex flex-col divide-y divide-border").children(
        ListHeader(h, { name: "Division", canWrite }),
        ...divisions.map((entry) =>
          GroupRow(h, {
            key: entry.id,
            entry,
            canWrite,
            editLabel: "Rename",
            menuOpen: model.openMenuId === entry.id,
            onMenuOpenChange: (open) => DivisionListMessage.SetMenuOpen({ id: entry.id, open }),
            onEdit: DivisionListMessage.OpenedActive({ kind: "edit", entry }),
            onDelete: DivisionListMessage.OpenedActive({ kind: "delete", entry }),
          }),
        ),
      ),
      FormDialogView(h, {
        key: "edit-division-dialog",
        open: model.active?.kind === "edit",
        title: "Rename division",
        description: dialogDescription,
        onOpenChange: (open) => DivisionListMessage.SetActiveOpen({ open }),
        children:
          model.active?.kind === "edit"
            ? DivisionForm(h, {
                key: `edit-division-${model.active.entry.id}`,
                props: { competitionId, current: model.active.entry },
                onEmit: {
                  Done: () => DivisionListMessage.SetActiveOpen({ open: false }),
                },
              })
            : null,
      }),
      ConfirmDialogView(h, {
        key: "delete-division-dialog",
        open: model.active?.kind === "delete",
        title: model.active ? `Delete ${model.active.entry.name}?` : "",
        description: "Participants can no longer pick it.",
        action: "Delete division",
        pending: h.isRunning(DeleteDivision),
        error: model.deleteError,
        onOpenChange: (open) => DivisionListMessage.SetActiveOpen({ open }),
        onConfirm: DivisionListMessage.ConfirmedDelete(),
      }),
    );
  },
});

const NewDivisionMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
});

export const NewDivision = Html.component({
  name: "NewDivision",
  props: Schema.Struct({
    competitionId: Schema.String,
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
  }),
  message: NewDivisionMessage,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
  },
  view: (h, model) =>
    h.div.style({ display: "contents" }).children(
      UiButton(h, {
        class: "ps-3 pe-3.5",
        onClick: NewDivisionMessage.SetOpen({ open: true }),
        children: [IconPlus(h), "New division"],
      }),
      FormDialogView(h, {
        key: "new-division-dialog",
        open: model.open,
        title: "New division",
        description: dialogDescription,
        onOpenChange: (open) => NewDivisionMessage.SetOpen({ open }),
        children: model.open
          ? DivisionForm(h, {
              key: "new-division-form",
              props: { competitionId: h.props.competitionId },
              onEmit: {
                Done: () => NewDivisionMessage.SetOpen({ open: false }),
              },
            })
          : null,
      }),
    ),
});
