import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import { type EntryChanges, type LiveCompetition, type LiveParticipant, UpdateEntry } from "@/api/live.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { FormError } from "@/components/FormError.ts";
import { IconLock } from "@/components/icons.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { isValidEmail } from "@/lib/email.ts";
import { formatReference } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";

const EntrySheetEmailRef = Html.ref("EntrySheetEmail", "input");

const EntrySheetMessage = UiSchema.TaggedEnum({
  ResetFromParticipant: {},
  OpenChanged: { open: Schema.Boolean },
  FirstNameChanged: { value: Schema.String },
  LastNameChanged: { value: Schema.String },
  EmailChanged: { value: Schema.String },
  ClassChanged: { value: Schema.String },
  DivisionChanged: { value: Schema.String },
  Submitted: {},
  SaveSucceeded: {},
  SaveFailed: { error: trustedJson<ApiError>() },
});

export const EntrySheetEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
});

const EntryGroup = <M>(
  h: Html.H<M>,
  opts: {
    readonly id: string;
    readonly label: string;
    readonly hint?: string | undefined;
    readonly children: UiChild<M>;
  },
) =>
  h.div
    .class("flex flex-col gap-2")
    .children(
      h.span.attr("id", opts.id).class("text-sm font-medium").children(opts.label),
      opts.hint ? h.span.class("-mt-1.5 text-sm text-muted-foreground").children(opts.hint) : null,
      h.div.class("@container").children(opts.children),
    );

export const EntrySheet = Html.component({
  name: "EntrySheet",
  props: Schema.Struct({
    competition: trustedJson<LiveCompetition>(),
    participant: trustedJson<LiveParticipant>(),
    uploaded: Schema.Boolean,
    open: Schema.Boolean,
  }),
  model: Schema.Struct({
    firstName: Schema.String,
    lastName: Schema.String,
    email: Schema.String,
    emailMissed: Schema.Boolean,
    classId: Schema.NullOr(Schema.String),
    divisionId: Schema.NullOr(Schema.String),
    error: Schema.NullOr(trustedJson<ApiError>()),
  }),
  message: EntrySheetMessage,
  events: EntrySheetEvents,
}).make({
  init: ($) => ({
    firstName: $.props.participant.first_name,
    lastName: $.props.participant.last_name,
    email: $.props.participant.email,
    emailMissed: false,
    classId: $.props.participant.class_id,
    divisionId: $.props.participant.division_id,
    error: null,
  }),
  onPropsChange: (props, previous) => {
    if (props.open && !previous.open) {
      return EntrySheetMessage.ResetFromParticipant();
    }

    return undefined;
  },
  update: {
    ResetFromParticipant: ($) =>
      $.evolve({
        firstName: $.props.participant.first_name,
        lastName: $.props.participant.last_name,
        email: $.props.participant.email,
        emailMissed: false,
        classId: $.props.participant.class_id,
        divisionId: $.props.participant.division_id,
        error: null,
      }),
    OpenChanged: ($, { open }) => $.emit(EntrySheetEvents.OpenChanged({ open })),
    FirstNameChanged: ($, { value }) => $.evolve({ firstName: value }),
    LastNameChanged: ($, { value }) => $.evolve({ lastName: value }),
    EmailChanged: ($, { value }) => $.evolve({ email: value, emailMissed: false }),
    ClassChanged: ($, { value }) => $.evolve({ classId: value }),
    DivisionChanged: ($, { value }) => $.evolve({ divisionId: value }),
    Submitted: ($) => {
      const { competition, participant, uploaded } = $.props;
      const byOrganizer = participant.added_in_advance;
      const emailOpen = !participant.signed_in && !byOrganizer;
      const classOpen = !uploaded && !byOrganizer;

      if (emailOpen && !isValidEmail($.model.email)) {
        return $.evolve({ emailMissed: true }).run(HtmlCommand.focus(EntrySheetEmailRef, () => Component.noop));
      }

      const changes: EntryChanges = {};

      if ($.model.firstName.trim() !== participant.first_name) {
        changes.first_name = $.model.firstName.trim();
      }

      if ($.model.lastName.trim() !== participant.last_name) {
        changes.last_name = $.model.lastName.trim();
      }

      if (emailOpen && $.model.email.trim().toLowerCase() !== participant.email) {
        changes.email = $.model.email.trim();
      }

      if (classOpen && $.model.classId && $.model.classId !== participant.class_id) {
        changes.class_id = $.model.classId;
      }

      if (!byOrganizer && $.model.divisionId && $.model.divisionId !== participant.division_id) {
        changes.division_id = $.model.divisionId;
      }

      if (Object.keys(changes).length === 0) {
        return $.model;
      }

      return $.evolve({ error: null }).run(
        UpdateEntry.make({
          competitionId: competition.id,
          participantId: participant.id,
          changes,
        }).pipe(
          Command.match({
            onSuccess: () => EntrySheetMessage.SaveSucceeded(),
            onFailure: (error) => EntrySheetMessage.SaveFailed({ error }),
          }),
        ),
      );
    },
    SaveSucceeded: ($) => $.evolve({ error: null }).emit(EntrySheetEvents.OpenChanged({ open: false })),
    SaveFailed: ($, { error }) => $.evolve({ error }),
  },
  view: (h, model) => {
    const { competition, participant, uploaded, open } = h.props;
    const byOrganizer = participant.added_in_advance;
    const emailOpen = !participant.signed_in && !byOrganizer;
    const emailInvalid = emailOpen && model.emailMissed && !isValidEmail(model.email);
    const classOpen = !uploaded && !byOrganizer;
    const saving = h.isRunning(UpdateEntry);

    const changed =
      model.firstName.trim() !== participant.first_name ||
      model.lastName.trim() !== participant.last_name ||
      (emailOpen && model.email.trim().toLowerCase() !== participant.email) ||
      (classOpen && Boolean(model.classId) && model.classId !== participant.class_id) ||
      (!byOrganizer && Boolean(model.divisionId) && model.divisionId !== participant.division_id);

    const inClass = competition.classes.find((c) => c.id === participant.class_id);
    const division = competition.divisions.find((d) => d.id === participant.division_id);

    const locked: Array<{
      readonly label: string;
      readonly value: UiChild<typeof EntrySheetMessage.Type>;
      readonly note: string;
    }> = [
      {
        label: m.live_your_number(),
        value: h.span.class("font-mono").children(formatReference(competition, participant.reference)),
        note: m.live_entry_number_fixed(),
      },
    ];

    if (!emailOpen) {
      locked.push({
        label: m.live_entry_email(),
        value: participant.email,
        note: participant.signed_in ? m.live_entry_email_from_account() : m.live_entry_set_by_organizer(),
      });
    }

    if (inClass && !classOpen) {
      locked.push({
        label: m.live_entry_class(),
        value: inClass.name,
        note: byOrganizer ? m.live_entry_set_by_organizer() : m.live_entry_class_fixed(),
      });
    }

    if (division && byOrganizer) {
      locked.push({
        label: m.live_entry_division(),
        value: division.name,
        note: m.live_entry_set_by_organizer(),
      });
    }

    let emailField = h.div.attr("data-slot", "field");

    if (emailInvalid) {
      emailField = emailField.attr("data-invalid", "");
    }

    const errorMessage = model.error
      ? errorText(
          model.error,
          {
            EntryLocked: m.live_entry_refused_locked(),
            AlreadyRegistered: m.live_entry_refused_email_in_use(),
            RegistrationClosed: m.live_entry_refused_closed(),
            ClassNotFound: m.live_entry_refused_class_gone(),
            DivisionNotFound: m.live_entry_refused_division_gone(),
          },
          m.live_entry_save_failed(),
        )
      : null;

    return SheetView(h, {
      key: "entry-edit-sheet",
      open,
      onOpenChange: (next) => EntrySheetMessage.OpenChanged({ open: next }),
      title: m.live_entry_yours(),
      children: h.form
        .attr("novalidate", "")
        .class("flex min-h-0 flex-1 flex-col")
        .on("submit", EntrySheetMessage.Submitted())
        .children(
          h.div.class("-mx-5 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-6").children(
            h.div.attr("data-slot", "field").children(
              h.label.attr("data-slot", "field-label").children(m.live_entry_first_name()),
              UiInput(h, {
                autocomplete: "given-name",
                required: true,
                maxLength: 100,
                class: "h-12 text-base",
                value: model.firstName,
                onInput: (value) => EntrySheetMessage.FirstNameChanged({ value }),
              }).attrs({ autocapitalize: "words", autocorrect: "off" }),
            ),
            h.div.attr("data-slot", "field").children(
              h.label.attr("data-slot", "field-label").children(m.live_entry_last_name()),
              UiInput(h, {
                autocomplete: "family-name",
                required: true,
                maxLength: 100,
                class: "h-12 text-base",
                value: model.lastName,
                onInput: (value) => EntrySheetMessage.LastNameChanged({ value }),
              }).attrs({ autocapitalize: "words", autocorrect: "off" }),
            ),
            emailOpen
              ? emailField.children(
                  h.label.attr("data-slot", "field-label").children(m.live_entry_email()),
                  UiInput(h, {
                    type: "email",
                    autocomplete: "email",
                    required: true,
                    invalid: emailInvalid,
                    maxLength: 254,
                    class: "h-12 text-base",
                    value: model.email,
                    onInput: (value) => EntrySheetMessage.EmailChanged({ value }),
                  })
                    .ref(EntrySheetEmailRef)
                    .attr("spellcheck", "false"),
                  emailInvalid
                    ? h.p.attr("data-slot", "field-error").attr("role", "alert").children(m.live_entry_email_invalid())
                    : null,
                )
              : null,
            inClass && classOpen
              ? EntryGroup(h, {
                  id: "entry-sheet-class",
                  label: m.live_entry_class(),
                  hint: m.live_entry_class_until_upload(),
                  children: ChoiceCards(h, {
                    idPrefix: "entry-sheet-class",
                    labelledBy: "entry-sheet-class",
                    value: model.classId,
                    onChange: (value) => EntrySheetMessage.ClassChanged({ value }),
                    options: competition.classes.map((c) => ({
                      value: c.id,
                      label: c.name,
                      description: c.description ?? undefined,
                    })),
                  }),
                })
              : null,
            division && !byOrganizer
              ? EntryGroup(h, {
                  id: "entry-sheet-division",
                  label: m.live_entry_division(),
                  children: ChoiceCards(h, {
                    idPrefix: "entry-sheet-division",
                    labelledBy: "entry-sheet-division",
                    value: model.divisionId,
                    onChange: (value) => EntrySheetMessage.DivisionChanged({ value }),
                    options: competition.divisions.map((d) => ({ value: d.id, label: d.name })),
                  }),
                })
              : null,
            h.dl.class("flex flex-col divide-y divide-border rounded-2xl bg-muted").children(
              ...locked.map((row) =>
                h.div
                  .key(row.label)
                  .class("flex items-start gap-3 px-4 py-3")
                  .children(
                    h.div
                      .class("flex min-w-0 flex-1 flex-col gap-0.5")
                      .children(
                        h.dt.class("text-sm text-muted-foreground").children(row.label),
                        h.dd.class("font-medium wrap-anywhere").children(row.value),
                        h.dd.class("text-sm text-pretty text-muted-foreground").children(row.note),
                      ),
                    IconLock(h, { size: 15, class: "mt-0.5 shrink-0 text-muted-foreground" }),
                  ),
              ),
            ),
          ),
          h.div
            .class(
              "relative flex flex-col gap-2 bg-background pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-linear-to-t before:from-background",
            )
            .children(
              FormError(h, errorMessage),
              h.div.class("grid grid-cols-2 gap-3").children(
                h.button
                  .attr("type", "button")
                  .attr("data-slot", "drawer-close")
                  .class("h-12 rounded-full bg-transparent text-base")
                  .on("click", EntrySheetMessage.OpenChanged({ open: false }))
                  .children(m.live_cancel()),
                UiButton(h, {
                  type: "submit",
                  variant: "solid",
                  "data-entry-next": true,
                  class: "h-12 rounded-full text-base",
                  disabled:
                    !changed ||
                    model.firstName.trim() === "" ||
                    model.lastName.trim() === "" ||
                    (emailOpen && model.email.trim() === ""),
                  pending: saving,
                  children: saving ? m.live_entry_saving() : m.live_entry_save(),
                }),
              ),
            ),
        ),
    });
  },
});
