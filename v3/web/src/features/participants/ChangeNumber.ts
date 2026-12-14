import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Participant, UpdateParticipant } from "@/api/participants.ts";
import { ReferenceInput } from "@/components/ReferenceInput.ts";
import { UiButton, UiField } from "@/components/ui/kit.ts";
import { formatReference, parseReference, type ReferenceFormat } from "@/lib/reference.ts";

const ChangeNumberMessage = UiSchema.TaggedEnum({
  ChangedText: { value: Schema.String },
  ResetForParticipant: { reference: Schema.Number },
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const ChangeNumberEvents = UiSchema.TaggedEnum({
  Done: {},
});

export const ChangeNumberForm = Html.component({
  name: "ChangeNumberForm",
  props: Schema.Struct({
    participant: trustedJson<Participant>(),
    format: trustedJson<ReferenceFormat>(),
  }),
  model: Schema.Struct({
    text: Schema.String,
    error: Schema.NullOr(Schema.String),
  }),
  message: ChangeNumberMessage,
  events: ChangeNumberEvents,
}).make({
  init: ($) => ({
    text: String($.props.participant.reference),
    error: null,
  }),
  onPropsChange: (next, previous) =>
    next.participant.id !== previous.participant.id || next.participant.reference !== previous.participant.reference
      ? ChangeNumberMessage.ResetForParticipant({ reference: next.participant.reference })
      : undefined,
  update: {
    ChangedText: ($, { value }) => $.evolve({ text: value, error: null }),
    ResetForParticipant: ($, { reference }) => $.evolve({ text: String(reference), error: null }),
    Submitted: ($) => {
      const { participant, format } = $.props;
      const reference = parseReference(format.reference_prefix, $.model.text);

      if (reference === null) {
        return $.model;
      }

      return $.evolve({ error: null }).run(
        UpdateParticipant.make({
          competitionId: participant.competition_id,
          id: participant.id,
          reference,
        }).pipe(
          Command.match({
            onSuccess: () => ChangeNumberMessage.Succeeded(),
            onFailure: (error) =>
              ChangeNumberMessage.Failed({
                message: errorText(
                  error,
                  { ReferenceTaken: `Another participant has ${formatReference(format, reference)}.` },
                  "Couldn't change the number. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) => $.emit(ChangeNumberEvents.Done()),
    Failed: ($, { message }) => $.evolve({ error: message }),
  },
  view: (h, model) => {
    const { participant, format } = h.props;
    const prefix = format.reference_prefix;
    const reference = parseReference(prefix, model.text);
    const badNumber = model.text !== "" && reference === null;
    const pending = h.isRunning(UpdateParticipant);

    return h.form
      .class("flex flex-col gap-6")
      .on("submit", ChangeNumberMessage.Submitted())
      .children(
        UiField(h, {
          label: "Participant number",
          error: model.error ?? (badNumber ? "Numbers start at 1." : undefined),
          children: ReferenceInput(h, {
            autoFocus: true,
            prefix,
            value: model.text,
            onChange: (value) => ChangeNumberMessage.ChangedText({ value }),
          }),
        }),
        UiButton(h, {
          type: "submit",
          variant: "solid",
          class: "self-end",
          pending,
          disabled: pending || reference === null || reference === participant.reference,
          children: "Save",
        }),
      );
  },
});
