import {
  DetectedImageType,
  mergeWithDefaultRules,
  RECOMMENDED_VALIDATION_RULES,
  ValidationRule,
  ValidationRuleKey,
  ValidationSeverity,
} from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { SettingsForm } from "@/components/Section.ts";
import { UiButton, UiCheckbox, UiInput, UiSegmentedControl, UiSwitch } from "@/components/ui/kit.ts";
import { VALIDATION_RULE_DESCRIPTIONS, VALIDATION_RULE_LABELS } from "@/lib/validationMessages.ts";

const FORMAT_LABELS: ReadonlyArray<{ readonly value: DetectedImageType; readonly label: string }> = [
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/heic", label: "HEIC" },
  { value: "image/png", label: "PNG" },
  { value: "image/webp", label: "WebP" },
];

const clampInt = (raw: string, min: number, max: number, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, parsed));
};

const rulesEqual = (a: ReadonlyArray<ValidationRule>, b: ReadonlyArray<ValidationRule>): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

const ValidationMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  AppliedRecommended: {},
  ToggledRule: { key: ValidationRuleKey, enabled: Schema.Boolean },
  ChangedSeverity: { key: ValidationRuleKey, severity: ValidationSeverity },
  ChangedGraceMinutes: { value: Schema.String },
  ToggledMatchSerial: {},
  ChangedModifyDelay: { value: Schema.String },
  ChangedMinResolution: { value: Schema.String },
  ToggledFormat: { format: DetectedImageType },
  ChangedMinGap: { value: Schema.String },
  Submitted: {},
  Succeeded: {},
  Failed: {},
});

const updateRule = (
  rules: ReadonlyArray<ValidationRule>,
  key: ValidationRuleKey,
  updater: (rule: ValidationRule) => ValidationRule,
): Array<ValidationRule> => rules.map((rule) => (rule.rule === key ? updater(rule) : rule));

export const ValidationSection = Html.component({
  name: "ValidationSection",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    rules: trustedJson<ReadonlyArray<ValidationRule>>(),
    saved: Schema.Boolean,
    error: Schema.Boolean,
  }),
  message: ValidationMessage,
}).make({
  init: ($) => ({
    rules: mergeWithDefaultRules($.props.competition.validation_rules),
    saved: false,
    error: false,
  }),
  onPropsChange: (props, previous) =>
    !rulesEqual(props.competition.validation_rules, previous.competition.validation_rules)
      ? ValidationMessage.SyncedServer()
      : undefined,
  update: {
    SyncedServer: ($) => $.evolve({ rules: mergeWithDefaultRules($.props.competition.validation_rules) }),
    AppliedRecommended: ($) => $.evolve({ rules: [...RECOMMENDED_VALIDATION_RULES], saved: false, error: false }),
    ToggledRule: ($, { key, enabled }) =>
      $.evolve({
        rules: updateRule($.model.rules, key, (rule) => ({ ...rule, enabled })),
        saved: false,
        error: false,
      }),
    ChangedSeverity: ($, { key, severity }) =>
      $.evolve({
        rules: updateRule($.model.rules, key, (rule) => (rule.rule === "missing_exif" ? rule : { ...rule, severity })),
        saved: false,
        error: false,
      }),
    ChangedGraceMinutes: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "within_timeframe", (rule) =>
          rule.rule === "within_timeframe"
            ? { ...rule, grace_minutes: clampInt(value, 0, 180, rule.grace_minutes) }
            : rule,
        ),
        saved: false,
        error: false,
      }),
    ToggledMatchSerial: ($) =>
      $.evolve({
        rules: updateRule($.model.rules, "same_device", (rule) =>
          rule.rule === "same_device" ? { ...rule, match_serial: !rule.match_serial } : rule,
        ),
        saved: false,
        error: false,
      }),
    ChangedModifyDelay: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "editing_indicators", (rule) =>
          rule.rule === "editing_indicators"
            ? { ...rule, max_modify_delay_minutes: clampInt(value, 1, 1440, rule.max_modify_delay_minutes) }
            : rule,
        ),
        saved: false,
        error: false,
      }),
    ChangedMinResolution: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "min_resolution", (rule) =>
          rule.rule === "min_resolution"
            ? { ...rule, min_long_edge_px: clampInt(value, 100, 20_000, rule.min_long_edge_px) }
            : rule,
        ),
        saved: false,
        error: false,
      }),
    ToggledFormat: ($, { format }) =>
      $.evolve({
        rules: updateRule($.model.rules, "allowed_formats", (rule) => {
          if (rule.rule !== "allowed_formats") {
            return rule;
          }

          const has = rule.formats.includes(format);

          if (has && rule.formats.length <= 1) {
            return rule;
          }

          const nextFormats = has ? rule.formats.filter((entry) => entry !== format) : [...rule.formats, format];

          return { ...rule, formats: nextFormats };
        }),
        saved: false,
        error: false,
      }),
    ChangedMinGap: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "rapid_fire", (rule) =>
          rule.rule === "rapid_fire"
            ? { ...rule, min_gap_seconds: clampInt(value, 1, 3600, rule.min_gap_seconds) }
            : rule,
        ),
        saved: false,
        error: false,
      }),
    Submitted: ($) =>
      $.evolve({ saved: false, error: false }).run(
        UpdateCompetition.make({
          id: $.props.competition.id,
          body: {
            validation_rules: $.model.rules.map((rule) =>
              rule.rule === "allowed_formats" ? { ...rule, formats: [...rule.formats] } : { ...rule },
            ),
          },
        }).pipe(
          Command.match({
            onSuccess: () => ValidationMessage.Succeeded(),
            onFailure: () => ValidationMessage.Failed(),
          }),
        ),
      ),
    Succeeded: ($) => $.evolve({ saved: true, error: false }),
    Failed: ($) => $.evolve({ saved: false, error: true }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);
    const serverRules = mergeWithDefaultRules(competition.validation_rules);
    const unchanged = rulesEqual(model.rules, serverRules);
    const enabledCount = model.rules.filter((rule) => rule.enabled).length;

    return SettingsForm(h, {
      title: "Photo checks",
      description:
        "Checks run on the participant's device before upload and again when photos commit. Saving re-checks existing submissions.",
      aside: canWrite
        ? UiButton(h, {
            disabled: pending,
            onClick: ValidationMessage.AppliedRecommended(),
            children: "Use recommended",
          })
        : undefined,
      canWrite,
      saved: model.saved && unchanged,
      error: model.error ? "Couldn't save photo checks. Try again." : null,
      hint: enabledCount === 0 ? "No checks active." : `${enabledCount} checks active.`,
      disabled: pending || unchanged,
      pending,
      onSubmit: ValidationMessage.Submitted(),
      children: h.ul.class("divide-y divide-border rounded-lg border border-border").children(
        ...model.rules.map((rule) => {
          const label = VALIDATION_RULE_LABELS[rule.rule];
          const description = VALIDATION_RULE_DESCRIPTIONS[rule.rule];

          return h.li
            .key(rule.rule)
            .class("flex flex-col gap-3 p-4")
            .children(
              h.div.class("flex items-start justify-between gap-4").children(
                h.div
                  .class("flex min-w-0 flex-col gap-0.5")
                  .children(
                    h.span.class("text-sm font-medium").children(label),
                    h.span.class("text-xs text-muted-foreground").children(description),
                  ),
                UiSwitch(h, {
                  checked: rule.enabled,
                  disabled: !canWrite || pending,
                  "aria-label": label,
                  onToggle: (enabled) => ValidationMessage.ToggledRule({ key: rule.rule, enabled }),
                }),
              ),
              rule.enabled
                ? h.div.class("flex flex-wrap items-center gap-3 pt-1").children(
                    rule.rule === "missing_exif"
                      ? h.span
                          .class("rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground")
                          .children("Warning only · never blocks upload")
                      : UiSegmentedControl(h, {
                          key: `severity-${rule.rule}`,
                          value: rule.severity,
                          "aria-label": `${label} severity`,
                          options: [
                            { value: "warning", label: "Warn" },
                            { value: "error", label: "Block before upload" },
                          ],
                          onChange: (severity) =>
                            canWrite
                              ? ValidationMessage.ChangedSeverity({ key: rule.rule, severity })
                              : ValidationMessage.SyncedServer(),
                        }),
                    rule.rule === "within_timeframe"
                      ? h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
                          "Grace (min)",
                          UiInput(h, {
                            type: "number",
                            value: String(rule.grace_minutes),
                            disabled: !canWrite,
                            class: "h-8 w-20 text-xs",
                            onInput: (value) => ValidationMessage.ChangedGraceMinutes({ value }),
                          }),
                        )
                      : null,
                    rule.rule === "same_device"
                      ? h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
                          UiCheckbox(h, {
                            key: "match-serial-checkbox",
                            checked: rule.match_serial,
                            disabled: !canWrite,
                            "aria-label": "Match camera body serial number",
                            onToggle: ValidationMessage.ToggledMatchSerial(),
                          }),
                          "Match body serial number",
                        )
                      : null,
                    rule.rule === "editing_indicators"
                      ? h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
                          "Max modify delay (min)",
                          UiInput(h, {
                            type: "number",
                            value: String(rule.max_modify_delay_minutes),
                            disabled: !canWrite,
                            class: "h-8 w-20 text-xs",
                            onInput: (value) => ValidationMessage.ChangedModifyDelay({ value }),
                          }),
                        )
                      : null,
                    rule.rule === "min_resolution"
                      ? h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
                          "Min long edge (px)",
                          UiInput(h, {
                            type: "number",
                            value: String(rule.min_long_edge_px),
                            disabled: !canWrite,
                            class: "h-8 w-24 text-xs",
                            onInput: (value) => ValidationMessage.ChangedMinResolution({ value }),
                          }),
                        )
                      : null,
                    rule.rule === "allowed_formats"
                      ? h.div.class("flex flex-wrap items-center gap-2").children(
                          ...FORMAT_LABELS.map((entry) => {
                            const selected = rule.formats.includes(entry.value);

                            return UiButton(h, {
                              variant: selected ? "solid" : "outline",
                              class: "h-7 px-2.5 text-xs",
                              disabled: !canWrite || (selected && rule.formats.length <= 1),
                              pressed: selected,
                              onClick: ValidationMessage.ToggledFormat({ format: entry.value }),
                              children: entry.label,
                            });
                          }),
                        )
                      : null,
                    rule.rule === "rapid_fire"
                      ? h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
                          "Min gap (sec)",
                          UiInput(h, {
                            type: "number",
                            value: String(rule.min_gap_seconds),
                            disabled: !canWrite,
                            class: "h-8 w-20 text-xs",
                            onInput: (value) => ValidationMessage.ChangedMinGap({ value }),
                          }),
                        )
                      : null,
                  )
                : null,
            );
        }),
      ),
    });
  },
});
