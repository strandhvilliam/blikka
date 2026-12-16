import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiError, errorText } from "@/api/client.ts";
import { type CompetitionUpdate, UpdateCompetition } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { UiField, UiInput, UiSegmentedControl } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { SetupFrame } from "../SetupFrame.ts";
import { StepEvents, StepPropsSchema, framePropsFor } from "./stepProps.ts";

const ReferenceModeSchema = Schema.Literals(["assigned", "typed"]);
const DigitCountSchema = Schema.Literals([3, 4, 5]);
const digitCounts = [3, 4, 5] as const;

const NumbersMessage = UiSchema.TaggedEnum({
  SelectedMode: { mode: ReferenceModeSchema },
  UpdatedPrefix: { prefix: Schema.String },
  SelectedDigits: { digits: Schema.NullOr(DigitCountSchema) },
  ClickedBack: {},
  ClickedSkip: {},
  Submitted: {},
  Saved: {},
  FailedSave: { error: ApiError },
});

export const NumbersAnswer = Html.component({
  name: "NumbersAnswer",
  props: StepPropsSchema,
  model: Schema.Struct({
    mode: ReferenceModeSchema,
    prefix: Schema.String,
    digits: Schema.NullOr(DigitCountSchema),
    submitting: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: NumbersMessage,
  events: StepEvents,
}).make({
  init: ($) => ({
    mode: $.props.competition.reference_mode,
    prefix: $.props.competition.reference_prefix ?? "",
    digits: digitCounts.find((count) => count === $.props.competition.reference_digits) ?? null,
    submitting: false,
    error: null,
  }),
  update: {
    SelectedMode: ($, { mode }) => $.evolve({ mode }),
    UpdatedPrefix: ($, { prefix }) => $.evolve({ prefix }),
    SelectedDigits: ($, { digits }) => $.evolve({ digits }),
    ClickedBack: ($) => $.emit(StepEvents.RequestedBack()),
    ClickedSkip: ($) => $.emit(StepEvents.RequestedSkip()),
    Submitted: ($) => {
      if ($.model.submitting) {
        return $.model;
      }

      const normalizedPrefix = $.model.prefix.trim().toUpperCase();
      const validPrefix = normalizedPrefix === "" || /^[A-Z]{1,5}$/.test(normalizedPrefix);

      if (!validPrefix) {
        return $.model;
      }

      const prefixValue = normalizedPrefix || null;
      const body: CompetitionUpdate = {};
      let changed = false;

      if ($.model.mode !== $.props.competition.reference_mode) {
        body.reference_mode = $.model.mode;
        changed = true;
      }

      if (prefixValue !== $.props.competition.reference_prefix) {
        body.reference_prefix = prefixValue;
        changed = true;
      }

      if ($.model.mode === "assigned" && $.model.digits !== $.props.competition.reference_digits) {
        body.reference_digits = $.model.digits;
        changed = true;
      }

      if (!changed) {
        return $.emit(StepEvents.Completed({ answers: null }));
      }

      return $.evolve({ submitting: true, error: null }).run(
        UpdateCompetition.make({ id: $.props.competition.id, body }).pipe(
          Command.match({
            onSuccess: () => NumbersMessage.Saved(),
            onFailure: (error) => NumbersMessage.FailedSave({ error }),
          }),
        ),
      );
    },
    Saved: ($) => $.evolve({ submitting: false }).emit(StepEvents.Completed({ answers: null })),
    FailedSave: ($, { error }) =>
      $.evolve({
        submitting: false,
        error: errorText(
          error,
          { CompetitionOpen: "Submissions have opened, so this is fixed." },
          "Couldn't save how numbers are given. Try again.",
        ),
      }),
  },
  view: (h, model) => {
    const labelId = h.id("heading");
    const digitsLabel = h.id("digits");
    const prefixId = h.id("prefix");
    const opened = hasOpened(h.props.competition);
    const normalizedPrefix = model.prefix.trim().toUpperCase();
    const validPrefix = normalizedPrefix === "" || /^[A-Z]{1,5}$/.test(normalizedPrefix);
    const previewPrefix = validPrefix ? normalizedPrefix || null : null;

    return SetupFrame(h, {
      ...framePropsFor(h.props.frame, {
        back: NumbersMessage.ClickedBack(),
        skip: NumbersMessage.ClickedSkip(),
      }),
      labelId,
      question: referenceModeQuestion,
      hint: "Everyone gets a participant number. You can change the format later in Configuration.",
      complete: validPrefix,
      submitting: model.submitting,
      error: model.error,
      onSubmit: NumbersMessage.Submitted(),
      children: h.div.class("flex flex-col gap-6").children(
        h.div.class("flex flex-col gap-3").children(
          ChoiceCards(h, {
            idPrefix: h.id("reference-mode"),
            labelledBy: labelId,
            value: model.mode,
            options: referenceModes,
            disabled: opened,
            onChange: (mode) => NumbersMessage.SelectedMode({ mode }),
          }),
          opened
            ? h.p.class("text-sm text-muted-foreground").children("Submissions have opened, so this is fixed.")
            : null,
        ),
        h.div
          .key(model.mode)
          .attr("data-slot", "setup-reveal")
          .class("flex flex-col gap-5")
          .children(
            UiField(h, {
              id: prefixId,
              label: "Prefix (optional)",
              description: validPrefix
                ? model.mode === "assigned"
                  ? "Letters added before each number, like SW-1."
                  : "Printed on your cards or bibs? Shown before the field so participants only type the number."
                : undefined,
              error: validPrefix ? undefined : "Use 1 to 5 letters, like SW.",
              children: UiInput(h, {
                id: prefixId,
                autocomplete: "off",
                placeholder: "e.g. SW",
                maxLength: 5,
                invalid: !validPrefix,
                class: "w-28 font-mono uppercase",
                value: model.prefix,
                onInput: (prefix) => NumbersMessage.UpdatedPrefix({ prefix }),
              }),
            }),
            model.mode === "assigned"
              ? h.div.attr("data-slot", "field").children(
                  h.label.attr("id", digitsLabel).attr("data-slot", "field-label").children("Digits"),
                  UiSegmentedControl(h, {
                    "aria-labelledby": digitsLabel,
                    value: String(model.digits ?? "any"),
                    class: "w-fit",
                    options: [
                      { value: "any", label: "As is" },
                      ...digitCounts.map((count) => ({
                        value: String(count),
                        label: h.span.class("font-mono text-xs").children(String(count)),
                      })),
                    ],
                    onChange: (value) =>
                      NumbersMessage.SelectedDigits({
                        digits: digitCounts.find((count) => String(count) === value) ?? null,
                      }),
                  }),
                  h.p
                    .attr("data-slot", "field-description")
                    .children(
                      "Shorter numbers start with zeros. Numbers show as ",
                      h.span
                        .class("font-mono")
                        .children(
                          formatReference({ reference_prefix: previewPrefix, reference_digits: model.digits }, 42),
                        ),
                      ".",
                    ),
                )
              : null,
          ),
      ),
    });
  },
});
