import {
  DetectedImageType,
  EXIF_DEPENDENT_RULES,
  mergeWithDefaultRules,
  RECOMMENDED_VALIDATION_RULES,
  type ValidationRule,
  ValidationRuleKey,
  ValidationSeverity,
} from "@blikka/photos/validate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { type Competition, UpdateCompetition } from "@/api/competitions.ts";
import { Card } from "@/components/Card.ts";
import { SaveBar } from "@/components/SaveBar.ts";
import {
  IconAlertTriangle,
  IconAspectRatio,
  IconBolt,
  IconCamera,
  IconCircleX,
  IconClock,
  IconCopy,
  IconInfoCircle,
  IconListNumbers,
  IconPencil,
  IconPhoto,
  type IconRenderer,
} from "@/components/icons.ts";
import { UiButton, UiCheckbox, UiInput, UiSegmentedControl, UiSwitch } from "@/components/ui/kit.ts";
import { toastSuccess } from "@/components/ui/toast.ts";
import { VALIDATION_RULE_DESCRIPTIONS, VALIDATION_RULE_LABELS } from "@/lib/validationMessages.ts";
import {
  clampInt,
  cloneRules,
  disableAllRules,
  FORMAT_OPTIONS,
  groupRules,
  isRecommendedPreset,
  rulesEqual,
  summarizeRules,
  updateRule,
} from "./RulesEditor.logic.ts";

const RULE_ICONS: Readonly<Record<ValidationRuleKey, IconRenderer>> = {
  within_timeframe: IconClock,
  chronological_order: IconListNumbers,
  rapid_fire: IconBolt,
  same_device: IconCamera,
  editing_indicators: IconPencil,
  no_duplicate_photos: IconCopy,
  missing_exif: IconInfoCircle,
  min_resolution: IconAspectRatio,
  allowed_formats: IconPhoto,
};

const RulesEditorMessage = UiSchema.TaggedEnum({
  SyncedServer: {},
  AppliedRecommended: {},
  DisabledAll: {},
  ResetDraft: {},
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

const NUMBER_INPUT_CLASS = "h-7 rounded-md px-2 text-center text-xs tabular-nums";

const renderRuleParameters = (h: Html.H<typeof RulesEditorMessage.Type>, rule: ValidationRule, canWrite: boolean) => {
  if (rule.rule === "within_timeframe") {
    return h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
      h.span.children("Grace period"),
      h.span.class("inline-flex items-center gap-1.5").children(
        UiInput(h, {
          type: "number",
          min: 0,
          max: 180,
          value: String(rule.grace_minutes),
          disabled: !canWrite,
          "aria-label": "Grace period in minutes",
          class: `w-14 ${NUMBER_INPUT_CLASS}`,
          onInput: (value) => RulesEditorMessage.ChangedGraceMinutes({ value }),
        }),
        h.span.class("text-muted-foreground").children("min"),
      ),
    );
  }

  if (rule.rule === "same_device") {
    return h.label.class("flex cursor-pointer items-center gap-2 text-xs text-muted-foreground").children(
      UiCheckbox(h, {
        key: "match-serial-checkbox",
        checked: rule.match_serial,
        disabled: !canWrite,
        "aria-label": "Match camera body serial number",
        onToggle: RulesEditorMessage.ToggledMatchSerial(),
      }),
      "Also match body serial number",
    );
  }

  if (rule.rule === "editing_indicators") {
    return h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
      h.span.children("Max modify delay"),
      h.span.class("inline-flex items-center gap-1.5").children(
        UiInput(h, {
          type: "number",
          min: 1,
          max: 1440,
          value: String(rule.max_modify_delay_minutes),
          disabled: !canWrite,
          "aria-label": "Max modify delay in minutes",
          class: `w-16 ${NUMBER_INPUT_CLASS}`,
          onInput: (value) => RulesEditorMessage.ChangedModifyDelay({ value }),
        }),
        h.span.class("text-muted-foreground").children("min"),
      ),
    );
  }

  if (rule.rule === "min_resolution") {
    return h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
      h.span.children("Min long edge"),
      h.span.class("inline-flex items-center gap-1.5").children(
        UiInput(h, {
          type: "number",
          min: 100,
          max: 20_000,
          step: 100,
          value: String(rule.min_long_edge_px),
          disabled: !canWrite,
          "aria-label": "Minimum long edge in pixels",
          class: `w-18 ${NUMBER_INPUT_CLASS}`,
          onInput: (value) => RulesEditorMessage.ChangedMinResolution({ value }),
        }),
        h.span.class("text-muted-foreground").children("px"),
      ),
    );
  }

  if (rule.rule === "allowed_formats") {
    return h.div.class("flex flex-wrap items-center gap-1.5").children(
      h.span.class("me-1 text-xs text-muted-foreground").children("Formats"),
      ...FORMAT_OPTIONS.map((entry) => {
        const selected = rule.formats.includes(entry.value);

        return UiButton(h, {
          variant: selected ? "solid" : "outline",
          class: "h-7 px-2.5 text-xs",
          disabled: !canWrite || (selected && rule.formats.length <= 1),
          pressed: selected,
          onClick: RulesEditorMessage.ToggledFormat({ format: entry.value }),
          children: entry.label,
        });
      }),
    );
  }

  if (rule.rule === "rapid_fire") {
    return h.label.class("flex items-center gap-2 text-xs text-muted-foreground").children(
      h.span.children("Min gap"),
      h.span.class("inline-flex items-center gap-1.5").children(
        UiInput(h, {
          type: "number",
          min: 1,
          max: 3600,
          value: String(rule.min_gap_seconds),
          disabled: !canWrite,
          "aria-label": "Minimum gap in seconds",
          class: `w-16 ${NUMBER_INPUT_CLASS}`,
          onInput: (value) => RulesEditorMessage.ChangedMinGap({ value }),
        }),
        h.span.class("text-muted-foreground").children("sec"),
      ),
    );
  }

  return null;
};

export const RulesEditor = Html.component({
  name: "RulesEditor",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    rules: trustedJson<ReadonlyArray<ValidationRule>>(),
    error: Schema.Boolean,
  }),
  message: RulesEditorMessage,
}).make({
  init: ($) => ({
    rules: mergeWithDefaultRules($.props.competition.validation_rules),
    error: false,
  }),
  onPropsChange: (props, previous) =>
    !rulesEqual(props.competition.validation_rules, previous.competition.validation_rules)
      ? RulesEditorMessage.SyncedServer()
      : undefined,
  update: {
    SyncedServer: ($) => $.evolve({ rules: mergeWithDefaultRules($.props.competition.validation_rules) }),
    AppliedRecommended: ($) => $.evolve({ rules: cloneRules(RECOMMENDED_VALIDATION_RULES), error: false }),
    DisabledAll: ($) => $.evolve({ rules: disableAllRules($.model.rules), error: false }),
    ResetDraft: ($) =>
      $.evolve({
        rules: mergeWithDefaultRules($.props.competition.validation_rules),
        error: false,
      }),
    ToggledRule: ($, { key, enabled }) =>
      $.evolve({
        rules: updateRule($.model.rules, key, (rule) => ({ ...rule, enabled })),
        error: false,
      }),
    ChangedSeverity: ($, { key, severity }) =>
      $.evolve({
        rules: updateRule($.model.rules, key, (rule) => (rule.rule === "missing_exif" ? rule : { ...rule, severity })),
        error: false,
      }),
    ChangedGraceMinutes: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "within_timeframe", (rule) =>
          rule.rule === "within_timeframe"
            ? { ...rule, grace_minutes: clampInt(value, 0, 180, rule.grace_minutes) }
            : rule,
        ),
        error: false,
      }),
    ToggledMatchSerial: ($) =>
      $.evolve({
        rules: updateRule($.model.rules, "same_device", (rule) =>
          rule.rule === "same_device" ? { ...rule, match_serial: !rule.match_serial } : rule,
        ),
        error: false,
      }),
    ChangedModifyDelay: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "editing_indicators", (rule) =>
          rule.rule === "editing_indicators"
            ? { ...rule, max_modify_delay_minutes: clampInt(value, 1, 1440, rule.max_modify_delay_minutes) }
            : rule,
        ),
        error: false,
      }),
    ChangedMinResolution: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "min_resolution", (rule) =>
          rule.rule === "min_resolution"
            ? { ...rule, min_long_edge_px: clampInt(value, 100, 20_000, rule.min_long_edge_px) }
            : rule,
        ),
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
        error: false,
      }),
    ChangedMinGap: ($, { value }) =>
      $.evolve({
        rules: updateRule($.model.rules, "rapid_fire", (rule) =>
          rule.rule === "rapid_fire"
            ? { ...rule, min_gap_seconds: clampInt(value, 1, 3600, rule.min_gap_seconds) }
            : rule,
        ),
        error: false,
      }),
    Submitted: ($) =>
      $.evolve({ error: false }).run(
        UpdateCompetition.make({
          id: $.props.competition.id,
          body: {
            validation_rules: cloneRules($.model.rules),
          },
        }).pipe(
          Command.match({
            onSuccess: () => RulesEditorMessage.Succeeded(),
            onFailure: () => RulesEditorMessage.Failed(),
          }),
        ),
      ),
    Succeeded: ($) =>
      $.evolve({ error: false }).run(toastSuccess("Rules saved", "Existing submissions are being re-checked.")),
    Failed: ($) => $.evolve({ error: true }),
  },
  view: (h, model) => {
    const { competition, canWrite } = h.props;
    const pending = h.isRunning(UpdateCompetition);
    const serverRules = mergeWithDefaultRules(competition.validation_rules);
    const dirty = !rulesEqual(model.rules, serverRules);
    const showSaveBar = canWrite && (dirty || model.error);
    const summary = summarizeRules(model.rules);
    const groups = groupRules(model.rules);
    const matchesRecommended = isRecommendedPreset(model.rules);

    return h.form
      .class("flex flex-col gap-7 pb-16")
      .on("submit", RulesEditorMessage.Submitted())
      .children(
        // Summary & preset strip
        h.div
          .class("flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3")
          .children(
            h.div
              .class("flex flex-wrap items-center gap-x-3.5 gap-y-2")
              .children(
                h.div
                  .class("flex items-baseline gap-1.5")
                  .children(
                    h.span
                      .class("font-mono text-sm font-semibold tabular-nums tracking-tight text-foreground")
                      .children(`${summary.enabled} / ${summary.total}`),
                    h.span
                      .class("text-sm text-muted-foreground")
                      .children(summary.enabled === 1 ? "rule active" : "rules active"),
                  ),
                summary.enabled > 0
                  ? h.div
                      .class("flex flex-wrap items-center gap-1.5")
                      .children(
                        summary.warning > 0
                          ? h.span
                              .class(
                                "inline-flex items-center gap-1.5 rounded-full bg-golden-hour/14 px-2 py-0.5 text-xs font-medium text-golden-hour-ink",
                              )
                              .children(IconAlertTriangle(h, { size: 12, stroke: 2.25 }), `${summary.warning} warn`)
                          : null,
                        summary.blocking > 0
                          ? h.span
                              .class(
                                "inline-flex items-center gap-1.5 rounded-full bg-burn/12 px-2 py-0.5 text-xs font-medium text-burn",
                              )
                              .children(IconCircleX(h, { size: 12, stroke: 2.25 }), `${summary.blocking} block upload`)
                          : null,
                      )
                  : null,
              ),
            canWrite
              ? h.div.class("flex flex-wrap items-center gap-2").children(
                  summary.enabled > 0
                    ? UiButton(h, {
                        variant: "ghost",
                        class: "h-8 text-xs text-muted-foreground",
                        disabled: pending,
                        onClick: RulesEditorMessage.DisabledAll(),
                        children: "Turn all off",
                      })
                    : null,
                  UiButton(h, {
                    variant: "outline",
                    class: "h-8 text-xs",
                    disabled: pending || matchesRecommended,
                    onClick: RulesEditorMessage.AppliedRecommended(),
                    children: "Use recommended",
                  }),
                )
              : null,
          ),

        // Grouped rules
        ...groups.map(({ spec, rules, activeCount }) =>
          h.section
            .key(spec.id)
            .class("flex flex-col gap-3")
            .children(
              h.div
                .class("flex items-baseline justify-between gap-4")
                .children(
                  h.h2.class("text-sm font-semibold text-foreground").children(spec.title),
                  h.span
                    .class("shrink-0 font-mono text-xs text-muted-foreground tabular-nums")
                    .children(`${activeCount} / ${rules.length}`),
                ),
              Card(h, {
                class: "overflow-hidden",
                children: h.ul.class("divide-y divide-border").children(
                  ...rules.map((rule) => {
                    const label = VALIDATION_RULE_LABELS[rule.rule];
                    const description = VALIDATION_RULE_DESCRIPTIONS[rule.rule];
                    const Icon = RULE_ICONS[rule.rule];
                    const needsExif = EXIF_DEPENDENT_RULES.has(rule.rule);
                    const paramsView = renderRuleParameters(h, rule, canWrite);

                    const suggestMissingExif =
                      rule.rule === "missing_exif" && !rule.enabled && summary.hasActiveExifRules;

                    let controlsDrawer = h.div.class(
                      `grid transition-[grid-template-rows,opacity] duration-200 ease-(--ease-snappy) motion-reduce:transition-[opacity] motion-reduce:duration-120 ${
                        rule.enabled ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                      }`,
                    );

                    if (!rule.enabled) {
                      controlsDrawer = controlsDrawer.attr("aria-hidden", "true").attr("inert", "");
                    }

                    return h.li
                      .key(rule.rule)
                      .class(`flex flex-col px-5 py-4 transition-colors ${rule.enabled ? "bg-card" : "bg-card/60"}`)
                      .children(
                        h.div.class("flex items-start gap-3.5").children(
                          h.span
                            .attr("aria-hidden", "true")
                            .class(
                              `mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border transition-colors ${
                                rule.enabled
                                  ? "border-border bg-page text-foreground"
                                  : "border-transparent bg-muted/60 text-muted-foreground"
                              }`,
                            )
                            .children(Icon(h, { size: 16, stroke: 1.9 })),
                          h.div
                            .class("flex min-w-0 flex-1 flex-col gap-1")
                            .children(
                              h.div
                                .class("flex flex-wrap items-center gap-2")
                                .children(
                                  h.span
                                    .class(
                                      `text-sm font-medium ${rule.enabled ? "text-foreground" : "text-muted-foreground"}`,
                                    )
                                    .children(label),
                                  needsExif
                                    ? h.span
                                        .class(
                                          "rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wide text-muted-foreground",
                                        )
                                        .children("EXIF")
                                    : null,
                                  rule.enabled
                                    ? rule.severity === "error"
                                      ? h.span
                                          .class(
                                            "rounded-full bg-burn/12 px-2 py-0.5 text-[11px] font-medium text-burn",
                                          )
                                          .children("Blocks upload")
                                      : h.span
                                          .class(
                                            "rounded-full bg-golden-hour/14 px-2 py-0.5 text-[11px] font-medium text-golden-hour-ink",
                                          )
                                          .children("Warns")
                                    : null,
                                ),
                              h.p.class("text-xs leading-relaxed text-muted-foreground").children(description),
                              suggestMissingExif
                                ? h.p
                                    .class("mt-0.5 text-xs text-golden-hour-ink")
                                    .children(
                                      "Recommended while EXIF checks are active so missing camera metadata is flagged.",
                                    )
                                : null,
                            ),
                          h.div.class("shrink-0 pt-0.5").children(
                            UiSwitch(h, {
                              checked: rule.enabled,
                              disabled: !canWrite || pending,
                              "aria-label": label,
                              onToggle: (enabled) => RulesEditorMessage.ToggledRule({ key: rule.rule, enabled }),
                            }),
                          ),
                        ),
                        controlsDrawer.children(
                          h.div.class("min-h-0 overflow-hidden").children(
                            h.div
                              .class(
                                `flex flex-wrap items-center gap-x-4 gap-y-2 pt-3.5 pb-0.5 transition-transform duration-200 ease-(--ease-snappy) motion-reduce:transition-none sm:ps-[2.875rem] ${
                                  rule.enabled ? "translate-y-0" : "-translate-y-1 motion-reduce:translate-y-0"
                                }`,
                              )
                              .children(
                                rule.rule === "missing_exif"
                                  ? h.span
                                      .class("inline-flex items-center gap-1.5 text-xs text-muted-foreground")
                                      .children(
                                        IconInfoCircle(h, { size: 14, class: "shrink-0" }),
                                        "Warning only — never blocks upload",
                                      )
                                  : UiSegmentedControl(h, {
                                      key: `severity-${rule.rule}`,
                                      value: rule.severity,
                                      disabled: !canWrite || pending,
                                      "aria-label": `${label} severity`,
                                      class: "h-7",
                                      itemClass: "px-2.5 text-xs",
                                      options: [
                                        { value: "warning", label: "Warn" },
                                        { value: "error", label: "Block upload" },
                                      ],
                                      onChange: (severity) =>
                                        RulesEditorMessage.ChangedSeverity({ key: rule.rule, severity }),
                                    }),
                                paramsView !== null
                                  ? h.span.attr("aria-hidden", "true").class("hidden h-4 w-px bg-border sm:block")
                                  : null,
                                paramsView,
                              ),
                          ),
                        ),
                      );
                  }),
                ),
              }),
            ),
        ),

        canWrite
          ? SaveBar(h, {
              open: showSaveBar,
              canSave: dirty,
              pending,
              error: model.error ? "Couldn't save rules. Try again." : null,
              onDiscard: RulesEditorMessage.ResetDraft(),
            })
          : null,
      );
  },
});
