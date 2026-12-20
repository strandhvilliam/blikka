import {
  DEFAULT_DISABLED_VALIDATION_RULES,
  type DetectedImageType,
  EXIF_DEPENDENT_RULES,
  RECOMMENDED_VALIDATION_RULES,
  type ValidationRule,
  type ValidationRuleKey,
} from "@blikka/photos/validate";

export type RuleGroupId = "timing" | "authenticity" | "files";

export type RuleGroupSpec = {
  readonly id: RuleGroupId;
  readonly title: string;
  readonly keys: ReadonlyArray<ValidationRuleKey>;
};

export const RULE_GROUPS: ReadonlyArray<RuleGroupSpec> = [
  {
    id: "timing",
    title: "Timing & order",
    keys: ["within_timeframe", "chronological_order", "rapid_fire"],
  },
  {
    id: "authenticity",
    title: "Authenticity & camera",
    keys: ["same_device", "editing_indicators", "no_duplicate_photos"],
  },
  {
    id: "files",
    title: "Files & metadata",
    keys: ["missing_exif", "min_resolution", "allowed_formats"],
  },
];

export const FORMAT_OPTIONS: ReadonlyArray<{ readonly value: DetectedImageType; readonly label: string }> = [
  { value: "image/jpeg", label: "JPEG" },
  { value: "image/heic", label: "HEIC" },
  { value: "image/png", label: "PNG" },
  { value: "image/webp", label: "WebP" },
];

export const clampInt = (raw: string, min: number, max: number, fallback: number): number => {
  const parsed = Number.parseInt(raw, 10);

  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, parsed));
};

export const rulesEqual = (a: ReadonlyArray<ValidationRule>, b: ReadonlyArray<ValidationRule>): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

export const updateRule = (
  rules: ReadonlyArray<ValidationRule>,
  key: ValidationRuleKey,
  updater: (rule: ValidationRule) => ValidationRule,
): Array<ValidationRule> => rules.map((rule) => (rule.rule === key ? updater(rule) : rule));

export const cloneRules = (rules: ReadonlyArray<ValidationRule>) =>
  rules.map((rule) => (rule.rule === "allowed_formats" ? { ...rule, formats: [...rule.formats] } : { ...rule }));

export const disableAllRules = (rules: ReadonlyArray<ValidationRule>): Array<ValidationRule> =>
  rules.map((rule) =>
    rule.rule === "allowed_formats"
      ? { ...rule, enabled: false, formats: [...rule.formats] }
      : { ...rule, enabled: false },
  );

export const isRecommendedPreset = (rules: ReadonlyArray<ValidationRule>): boolean =>
  rulesEqual(rules, RECOMMENDED_VALIDATION_RULES);

export const isAllDisabled = (rules: ReadonlyArray<ValidationRule>): boolean => rules.every((rule) => !rule.enabled);

export const defaultDisabledRules = (): Array<ValidationRule> => cloneRules(DEFAULT_DISABLED_VALIDATION_RULES);

export type RulesSummary = {
  readonly total: number;
  readonly enabled: number;
  readonly warning: number;
  readonly blocking: number;
  readonly hasActiveExifRules: boolean;
  readonly missingExifEnabled: boolean;
};

export const summarizeRules = (rules: ReadonlyArray<ValidationRule>): RulesSummary => {
  let enabled = 0;
  let warning = 0;
  let blocking = 0;
  let hasActiveExifRules = false;
  let missingExifEnabled = false;

  for (const rule of rules) {
    if (!rule.enabled) {
      continue;
    }

    enabled += 1;

    if (rule.severity === "error") {
      blocking += 1;
    } else {
      warning += 1;
    }

    if (EXIF_DEPENDENT_RULES.has(rule.rule)) {
      hasActiveExifRules = true;
    }

    if (rule.rule === "missing_exif") {
      missingExifEnabled = true;
    }
  }

  return {
    total: rules.length,
    enabled,
    warning,
    blocking,
    hasActiveExifRules,
    missingExifEnabled,
  };
};

export const groupRules = (
  rules: ReadonlyArray<ValidationRule>,
): ReadonlyArray<{
  readonly spec: RuleGroupSpec;
  readonly rules: ReadonlyArray<ValidationRule>;
  readonly activeCount: number;
}> => {
  const byKey = new Map<ValidationRuleKey, ValidationRule>(rules.map((rule) => [rule.rule, rule]));

  return RULE_GROUPS.map((spec) => {
    const groupItems: Array<ValidationRule> = [];

    for (const key of spec.keys) {
      const rule = byKey.get(key);

      if (rule !== undefined) {
        groupItems.push(rule);
      }
    }

    return {
      spec,
      rules: groupItems,
      activeCount: groupItems.filter((rule) => rule.enabled).length,
    };
  });
};
