import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { CreateDivision, DeleteDivision, type Division, UpdateDivision } from "@/api/divisions.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import {
  DivisionIconGrid,
  DivisionIconSchema,
  DivisionIconView,
  nextDefaultDivisionIcon,
} from "@/components/divisionIcons.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { DivisionTokenCard, EmptyGroupBanner, GroupSection } from "./GroupCard.ts";

const dialogDescription = "Participants pick a division when they register.";

const DivisionFormMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  SelectedIcon: { icon: DivisionIconSchema },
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
    defaultIcon: DivisionIconSchema,
    current: Schema.optional(trustedJson<Division>()),
  }),
  model: Schema.Struct({
    name: Schema.String,
    icon: DivisionIconSchema,
    failed: Schema.Boolean,
  }),
  message: DivisionFormMessage,
  events: DivisionFormEvents,
}).make({
  init: ($) => ({
    name: $.props.current?.name ?? "",
    icon: $.props.current?.icon ?? $.props.defaultIcon,
    failed: false,
  }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name, failed: false }),
    SelectedIcon: ($, { icon }) => $.evolve({ icon, failed: false }),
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
            body: { name: trimmed, icon: $.model.icon },
          }).pipe(matcher)
        : CreateDivision.make({
            competitionId: $.props.competitionId,
            body: { name: trimmed, icon: $.model.icon },
          }).pipe(matcher);

      return $.evolve({ failed: false }).run(command);
    },
    Saved: ($) => $.evolve({ failed: false }).emit(DivisionFormEvents.Done()),
    Failed: ($) => $.evolve({ failed: true }),
  },
  view: (h, model) => {
    const pending = h.isRunning(CreateDivision) || h.isRunning(UpdateDivision);
    const trimmed = model.name.trim();
    const iconLabelId = h.id("icon-label");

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
        h.div.class("flex flex-col gap-2").children(
          h.span.attr("id", iconLabelId).class("text-sm font-medium").children("Icon"),
          DivisionIconGrid(h, {
            value: model.icon,
            labelledBy: iconLabelId,
            onChange: (icon) => DivisionFormMessage.SelectedIcon({ icon }),
          }),
        ),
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
  SetCreating: { open: Schema.Boolean },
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
    creating: Schema.Boolean,
    active: Schema.NullOr(ActiveDivisionAction),
    deleteError: Schema.NullOr(Schema.String),
  }),
  message: DivisionListMessage,
}).make({
  init: () => ({
    creating: false,
    active: null,
    deleteError: null,
  }),
  update: {
    SetCreating: ($, { open }) => $.evolve({ creating: open }),
    OpenedActive: ($, { kind, entry }) => $.evolve({ active: { kind, entry }, deleteError: null }),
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

    const gridClass =
      divisions.length === 2
        ? "grid grid-cols-1 gap-2.5 sm:grid-cols-2"
        : "grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3";

    return h.div.style({ display: "contents" }).children(
      GroupSection(h, {
        title: "Divisions",
        description: "Every division gets the same topics. Judging and exports can split by them.",
        action:
          canWrite && divisions.length > 0
            ? { label: "Add division", onClick: DivisionListMessage.SetCreating({ open: true }) }
            : undefined,
        children:
          divisions.length === 0
            ? EmptyGroupBanner(h, {
                message:
                  "No divisions yet. Add some, such as phone and camera, to have participants pick one when they register.",
                action: canWrite
                  ? { label: "Add division", onClick: DivisionListMessage.SetCreating({ open: true }) }
                  : undefined,
              })
            : h.div.class(gridClass).children(
                ...divisions.map((entry) =>
                  DivisionTokenCard(h, {
                    key: entry.id,
                    name: entry.name,
                    icon: DivisionIconView(h, entry.icon, { class: "size-[17px]", stroke: 1.75 }),
                    participantsLabel: `${entry.participants} ${entry.participants === 1 ? "participant" : "participants"}`,
                    canWrite,
                    deleteBlocked: entry.participants > 0,
                    onEdit: DivisionListMessage.OpenedActive({ kind: "edit", entry }),
                    onDelete: DivisionListMessage.OpenedActive({ kind: "delete", entry }),
                  }),
                ),
              ),
      }),
      FormDialogView(h, {
        key: "new-division-dialog",
        open: model.creating,
        title: "New division",
        description: dialogDescription,
        onOpenChange: (open) => DivisionListMessage.SetCreating({ open }),
        children: model.creating
          ? DivisionForm(h, {
              key: "new-division-form",
              props: {
                competitionId,
                defaultIcon: nextDefaultDivisionIcon(divisions.map((d) => d.icon)),
              },
              onEmit: {
                Done: () => DivisionListMessage.SetCreating({ open: false }),
              },
            })
          : null,
      }),
      FormDialogView(h, {
        key: "edit-division-dialog",
        open: model.active?.kind === "edit",
        title: "Edit division",
        description: dialogDescription,
        onOpenChange: (open) => DivisionListMessage.SetActiveOpen({ open }),
        children:
          model.active?.kind === "edit"
            ? DivisionForm(h, {
                key: `edit-division-${model.active.entry.id}`,
                props: {
                  competitionId,
                  defaultIcon: model.active.entry.icon,
                  current: model.active.entry,
                },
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
