import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { type BodyOf, errorText, trustedJson } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { CreateParticipant } from "@/api/participants.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { ReferenceInput } from "@/components/ReferenceInput.ts";
import { UiButton, UiField, UiInput } from "@/components/ui/kit.ts";
import { parseReference } from "@/lib/reference.ts";

type Group = { readonly id: string; readonly name: string };

const LATER = "later";

const AddParticipantMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  ChangedFirstName: { value: Schema.String },
  ChangedLastName: { value: Schema.String },
  ChangedEmail: { value: Schema.String },
  ChangedNumber: { value: Schema.String },
  ChangedClass: { value: Schema.String },
  ChangedDivision: { value: Schema.String },
  SetClassOpen: { open: Schema.Boolean },
  SetDivisionOpen: { open: Schema.Boolean },
  Submitted: {},
  Created: {},
  FailedCreate: { message: Schema.String },
});

const AddParticipantModelSchema = Schema.Struct({
  open: Schema.Boolean,
  firstName: Schema.String,
  lastName: Schema.String,
  email: Schema.String,
  number: Schema.String,
  classId: Schema.String,
  divisionId: Schema.String,
  classOpen: Schema.Boolean,
  divisionOpen: Schema.Boolean,
  error: Schema.NullOr(Schema.String),
});

type AddParticipantModel = typeof AddParticipantModelSchema.Type;

const emptyForm: Omit<AddParticipantModel, "open"> = {
  firstName: "",
  lastName: "",
  email: "",
  number: "",
  classId: LATER,
  divisionId: LATER,
  classOpen: false,
  divisionOpen: false,
  error: null,
};

// Class or division for someone added in advance. Left open, they pick it when they register.
const GroupSelect = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly label: string;
    readonly items: ReadonlyArray<Group>;
    readonly value: string;
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => M;
    readonly onValueChange: (value: string) => M;
  },
) => {
  const options = [
    { value: LATER, label: "They pick when they register" },
    ...opts.items.map((item) => ({ value: item.id, label: item.name })),
  ];

  return UiField(h, {
    label: opts.label,
    children: Select(h, {
      key: opts.key,
      props: {
        open: opts.open,
        sideOffset: 6,
        items: options,
        value: opts.value,
      },
      onEmit: {
        RequestedOpen: () => opts.onOpenChange(true),
        RequestedClose: () => opts.onOpenChange(false),
        Picked: ({ value }) => {
          const picked = Array.isArray(value) ? value[0] : value;

          return opts.onValueChange(picked ?? LATER);
        },
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select
            .trigger(h.button.attr("data-slot", "select-trigger"))
            .children(select.value(h.span.attr("data-slot", "select-value"))),
          select.mounted
            ? select
                .positioner(
                  h.div.style({
                    margin: "0",
                    border: "0",
                    padding: "0",
                    background: "transparent",
                    overflow: "visible",
                  }),
                )
                .children(
                  select.popup(h.div.attr("data-slot", "select-content")).children(
                    ...options.map((option) =>
                      select.item({ element: h.div.attr("data-slot", "select-item"), value: option.value }).children(
                        select.itemText(h.div).children(option.label),
                        select.itemIndicator({
                          element: h.span.attr("data-slot", "select-item-indicator"),
                          value: option.value,
                        }),
                      ),
                    ),
                  ),
                )
            : null,
        ),
    }),
  });
};

export const AddParticipant = Html.component({
  name: "AddParticipant",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    classes: trustedJson<ReadonlyArray<Group>>(),
    divisions: trustedJson<ReadonlyArray<Group>>(),
  }),
  model: AddParticipantModelSchema,
  message: AddParticipantMessage,
}).make({
  init: () => ({ open: false, ...emptyForm }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open, ...emptyForm }),
    ChangedFirstName: ($, { value }) => $.evolve({ firstName: value, error: null }),
    ChangedLastName: ($, { value }) => $.evolve({ lastName: value, error: null }),
    ChangedEmail: ($, { value }) => $.evolve({ email: value, error: null }),
    ChangedNumber: ($, { value }) => $.evolve({ number: value, error: null }),
    ChangedClass: ($, { value }) => $.evolve({ classId: value, classOpen: false, error: null }),
    ChangedDivision: ($, { value }) => $.evolve({ divisionId: value, divisionOpen: false, error: null }),
    SetClassOpen: ($, { open }) => $.evolve({ classOpen: open }),
    SetDivisionOpen: ($, { open }) => $.evolve({ divisionOpen: open }),
    Submitted: ($) => {
      const { competition } = $.props;
      const reference = parseReference(competition.reference_prefix, $.model.number);

      const body: Omit<BodyOf<"participants.create">, "competition_id"> = {
        first_name: $.model.firstName.trim(),
        last_name: $.model.lastName.trim(),
        email: $.model.email.trim(),
        class_id: $.model.classId === LATER ? null : $.model.classId,
        division_id: $.model.divisionId === LATER ? null : $.model.divisionId,
      };

      if (reference !== null) {
        body.reference = reference;
      }

      return $.evolve({ error: null }).run(
        CreateParticipant.make({ competitionId: competition.id, body }).pipe(
          Command.match({
            onSuccess: () => AddParticipantMessage.Created(),
            onFailure: (error) =>
              AddParticipantMessage.FailedCreate({
                message: errorText(
                  error,
                  {
                    AlreadyRegistered: "Someone in this event already has that email.",
                    ReferenceTaken: "Someone in this event already has that number.",
                    ReferenceRequired: "Give them the number on their card.",
                  },
                  "Couldn't add them. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Created: ($) => $.evolve({ open: false, ...emptyForm }),
    FailedCreate: ($, { message }) => $.evolve({ error: message }),
  },
  view: (h, model) => {
    const { competition, classes, divisions } = h.props;
    const typed = competition.reference_mode === "typed";
    const reference = parseReference(competition.reference_prefix, model.number);
    const badNumber = model.number !== "" && reference === null;
    const pending = h.isRunning(CreateParticipant);

    return h.div.style({ display: "contents" }).children(
      UiButton(h, {
        onClick: AddParticipantMessage.SetOpen({ open: true }),
        children: "Add participant",
      }),
      FormDialogView(h, {
        key: "add-participant-dialog",
        open: model.open,
        title: "Add participant",
        description:
          "For people who have a ticket or card before the event. They show as Not registered until they register with this email and number.",
        onOpenChange: (open) => AddParticipantMessage.SetOpen({ open }),
        children: h.form
          .class("flex flex-col gap-6")
          .on("submit", AddParticipantMessage.Submitted())
          .children(
            h.div.class("grid grid-cols-2 gap-3").children(
              UiField(h, {
                label: "First name",
                children: UiInput(h, {
                  autofocus: true,
                  autocomplete: "off",
                  required: true,
                  maxLength: 100,
                  value: model.firstName,
                  onInput: (value) => AddParticipantMessage.ChangedFirstName({ value }),
                }),
              }),
              UiField(h, {
                label: "Last name",
                children: UiInput(h, {
                  autocomplete: "off",
                  required: true,
                  maxLength: 100,
                  value: model.lastName,
                  onInput: (value) => AddParticipantMessage.ChangedLastName({ value }),
                }),
              }),
            ),
            UiField(h, {
              label: "Email",
              children: UiInput(h, {
                type: "email",
                autocomplete: "off",
                required: true,
                maxLength: 254,
                value: model.email,
                onInput: (value) => AddParticipantMessage.ChangedEmail({ value }),
              }),
            }),
            UiField(h, {
              label: `Participant number${typed ? "" : " (optional)"}`,
              error: badNumber ? "Numbers start at 1." : undefined,
              description: badNumber
                ? undefined
                : typed
                  ? "The number on the card or ticket you give them."
                  : "Leave it empty to give them the next one.",
              children: ReferenceInput(h, {
                prefix: competition.reference_prefix,
                value: model.number,
                required: typed,
                onChange: (value) => AddParticipantMessage.ChangedNumber({ value }),
              }),
            }),
            classes.length > 0
              ? GroupSelect(h, {
                  key: "add-participant-class",
                  label: "Class",
                  items: classes,
                  value: model.classId,
                  open: model.classOpen,
                  onOpenChange: (open) => AddParticipantMessage.SetClassOpen({ open }),
                  onValueChange: (value) => AddParticipantMessage.ChangedClass({ value }),
                })
              : null,
            divisions.length > 0
              ? GroupSelect(h, {
                  key: "add-participant-division",
                  label: "Division",
                  items: divisions,
                  value: model.divisionId,
                  open: model.divisionOpen,
                  onOpenChange: (open) => AddParticipantMessage.SetDivisionOpen({ open }),
                  onValueChange: (value) => AddParticipantMessage.ChangedDivision({ value }),
                })
              : null,
            FormError(h, model.error),
            UiButton(h, {
              type: "submit",
              variant: "solid",
              class: "self-end",
              pending,
              disabled:
                pending ||
                !model.firstName.trim() ||
                !model.lastName.trim() ||
                !model.email.trim() ||
                (typed ? reference === null : badNumber),
              children: "Add participant",
            }),
          ),
      }),
    );
  },
});
