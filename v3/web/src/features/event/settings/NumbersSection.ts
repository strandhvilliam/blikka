import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { errorText, trustedJson } from "@/api/client.ts";
import { type Competition, type CompetitionUpdate, UpdateCompetition } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { SettingsForm } from "@/components/Section.ts";
import { UiField, UiInput, UiSegmentedControl } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { NowShared } from "@/lib/now.ts";
import { formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { syncField } from "./syncField.ts";

const digitCounts = [3, 4, 5] as const;

const DigitCountSchema = Schema.Literals([3, 4, 5]);

const ReferenceModeSchema = Schema.Literals(["assigned", "typed"]);

const normalizeDigits = (raw: number | null) => digitCounts.find((count) => count === raw) ?? null;

const NumbersMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  UpdatedPrefix: { value: Schema.String },
  UpdatedDigits: { value: Schema.NullOr(DigitCountSchema) },
  UpdatedMode: { value: ReferenceModeSchema },
  Submitted: {},
  Succeeded: {},
  Failed: { message: Schema.String },
});

export const NumbersSection = Html.component({
  name: "NumbersSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    syncedPrefix: Schema.String,
    syncedDigits: Schema.NullOr(DigitCountSchema),
    syncedMode: ReferenceModeSchema,
    prefix: Schema.String,
    digits: Schema.NullOr(DigitCountSchema),
    mode: ReferenceModeSchema,
    saved: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: NumbersMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: ($) => {
    const prefix = $.props.competition.reference_prefix ?? "";
    const digits = normalizeDigits($.props.competition.reference_digits);
    const mode = $.props.competition.reference_mode;

    return {
      syncedPrefix: prefix,
      syncedDigits: digits,
      syncedMode: mode,
      prefix,
      digits,
      mode,
      saved: false,
      error: null,
    };
  },
  onPropsChange: (props, previous) => {
    if (
      props.competition.reference_prefix !== previous.competition.reference_prefix ||
      props.competition.reference_digits !== previous.competition.reference_digits ||
      props.competition.reference_mode !== previous.competition.reference_mode
    ) {
      return NumbersMessage.SyncedServer();
    }

    return undefined;
  },
  update: {
    SyncedServer: ($) => {
      const [prefix, syncedPrefix] = syncField(
        $.model.prefix,
        $.model.syncedPrefix,
        $.props.competition.reference_prefix ?? "",
      );

      const [digits, syncedDigits] = syncField(
        $.model.digits,
        $.model.syncedDigits,
        normalizeDigits($.props.competition.reference_digits),
      );

      const [mode, syncedMode] = syncField($.model.mode, $.model.syncedMode, $.props.competition.reference_mode);

      return $.evolve({ prefix, syncedPrefix, digits, syncedDigits, mode, syncedMode });
    },
    UpdatedPrefix: ($, { value }) => $.evolve({ prefix: value, error: null }),
    UpdatedDigits: ($, { value }) => ($.props.canWrite ? $.evolve({ digits: value, error: null }) : $.model),
    UpdatedMode: ($, { value }) => $.evolve({ mode: value, error: null }),
    Submitted: ($) => {
      const { competition } = $.props;
      const value = $.model.prefix.trim().toUpperCase();
      const valid = value === "" || /^[A-Z]{1,5}$/.test(value);

      if (!valid) {
        return $.model;
      }

      const body: CompetitionUpdate =
        $.model.mode !== competition.reference_mode
          ? { reference_prefix: value || null, reference_digits: $.model.digits, reference_mode: $.model.mode }
          : { reference_prefix: value || null, reference_digits: $.model.digits };

      return $.evolve({ saved: false, error: null }).run(
        UpdateCompetition.make({ id: competition.id, body }).pipe(
          Command.match({
            onSuccess: () => NumbersMessage.Succeeded(),
            onFailure: (error) =>
              NumbersMessage.Failed({
                message: errorText(
                  error,
                  { CompetitionOpen: "Submissions have opened, so how numbers are given is fixed." },
                  "Couldn't save the number settings. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Succeeded: ($) => $.evolve({ saved: true, error: null }),
    Failed: ($, { message }) => $.evolve({ saved: false, error: message }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);
    const opened = hasOpened(competition, new Date(h.reads.now));
    const value = model.prefix.trim().toUpperCase();
    const valid = value === "" || /^[A-Z]{1,5}$/.test(value);
    const modeLabelId = h.id("mode-label");
    const digitsLabelId = h.id("digits-label");

    const unchanged =
      value === (competition.reference_prefix ?? "") &&
      model.digits === competition.reference_digits &&
      model.mode === competition.reference_mode;

    return SettingsForm(h, {
      title: "Participant numbers",
      description:
        "Every participant has a number. The prefix and digits change how it reads: in the dashboard, on the event page and on what you print.",
      canWrite,
      saved: model.saved && unchanged,
      error: model.error,
      disabled: pending || unchanged || !valid,
      pending,
      onSubmit: NumbersMessage.Submitted(),
      children: [
        h.div.class("flex flex-col gap-3").children(
          h.p.attr("id", modeLabelId).class("text-sm font-medium").children(referenceModeQuestion),
          ChoiceCards(h, {
            idPrefix: h.id("mode-choice"),
            labelledBy: modeLabelId,
            value: model.mode,
            options: referenceModes,
            disabled: !canWrite || opened,
            onChange: (next) => NumbersMessage.UpdatedMode({ value: next }),
          }),
          opened
            ? h.p.class("text-sm text-muted-foreground").children("Submissions have opened, so this is fixed.")
            : null,
        ),
        UiField(h, {
          id: h.id("prefix"),
          label: "Prefix",
          error: valid ? null : "Use 1 to 5 letters, like SW.",
          children: UiInput(h, {
            id: h.id("prefix"),
            autocomplete: "off",
            placeholder: "None",
            maxLength: 5,
            class: "w-28 font-mono uppercase",
            disabled: !canWrite,
            invalid: !valid,
            value: model.prefix,
            onInput: (next) => NumbersMessage.UpdatedPrefix({ value: next }),
          }),
        }),
        h.div.attr("data-slot", "field").children(
          h.label.attr("id", digitsLabelId).attr("data-slot", "field-label").children("Digits"),
          UiSegmentedControl<typeof NumbersMessage.Type, "any" | "3" | "4" | "5">(h, {
            "aria-label": "Digits",
            value: model.digits === null ? "any" : `${model.digits}`,
            class: "w-fit",
            options: [
              { value: "any", label: "As is" },
              ...digitCounts.map((count) => ({
                value: `${count}` as const,
                label: h.span.class("font-mono text-xs").children(String(count)),
              })),
            ],
            onChange: (next) =>
              NumbersMessage.UpdatedDigits({
                value: digitCounts.find((count) => String(count) === next) ?? null,
              }),
          }),
          h.p
            .attr("data-slot", "field-description")
            .children(
              "Shorter numbers start with zeros. Numbers show as ",
              h.span
                .class("font-mono")
                .children(
                  formatReference(
                    { reference_prefix: valid ? value || null : null, reference_digits: model.digits },
                    42,
                  ),
                ),
              ".",
            ),
        ),
      ],
    });
  },
});
