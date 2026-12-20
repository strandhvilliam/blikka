import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { Section } from "@/components/Section.ts";
import { UiField, UiInput, UiSegmentedControl } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";

export const digitCounts = [3, 4, 5] as const;

export type DigitCount = (typeof digitCounts)[number];

export type ReferenceMode = "assigned" | "typed";

export const normalizeDigits = (raw: number | null): DigitCount | null =>
  digitCounts.find((count) => count === raw) ?? null;

export const isValidPrefix = (raw: string): boolean => {
  const value = raw.trim().toUpperCase();

  return value === "" || /^[A-Z]{1,5}$/.test(value);
};

export const NumbersSection = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: Competition;
    readonly now: Date;
    readonly prefix: string;
    readonly digits: DigitCount | null;
    readonly mode: ReferenceMode;
    readonly canWrite: boolean;
    readonly onPrefixChange: (value: string) => M;
    readonly onDigitsChange: (value: DigitCount | null) => M;
    readonly onModeChange: (value: ReferenceMode) => M;
  },
) => {
  const opened = hasOpened(opts.competition, opts.now);
  const value = opts.prefix.trim().toUpperCase();
  const valid = isValidPrefix(opts.prefix);
  const modeLabelId = h.id("mode-label");
  const digitsLabelId = h.id("digits-label");

  return Section(h, {
    id: h.id("numbers-heading"),
    title: "Participant numbers",
    description:
      "Every participant has a number. The prefix and digits change how it reads: in the dashboard, on the event page and on what you print.",
    children: [
      h.div.class("flex flex-col gap-3").children(
        h.p.attr("id", modeLabelId).class("text-sm font-medium").children(referenceModeQuestion),
        ChoiceCards(h, {
          idPrefix: h.id("mode-choice"),
          labelledBy: modeLabelId,
          value: opts.mode,
          options: referenceModes,
          disabled: !opts.canWrite || opened,
          onChange: opts.onModeChange,
        }),
        opened
          ? h.p.class("text-sm text-muted-foreground").children("Submissions have opened, so this is fixed.")
          : null,
      ),
      h.div.class("flex flex-col gap-2.5").children(
        h.div.class("flex flex-wrap items-start gap-x-8 gap-y-4").children(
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
              disabled: !opts.canWrite,
              invalid: !valid,
              value: opts.prefix,
              onInput: opts.onPrefixChange,
            }),
          }),
          h.div.attr("data-slot", "field").children(
            h.label.attr("id", digitsLabelId).attr("data-slot", "field-label").children("Digits"),
            UiSegmentedControl<M, "any" | "3" | "4" | "5">(h, {
              "aria-label": "Digits",
              value: opts.digits === null ? "any" : `${opts.digits}`,
              class: "w-fit",
              options: [
                { value: "any", label: "As is" },
                ...digitCounts.map((count) => ({
                  value: `${count}` as const,
                  label: h.span.class("font-mono text-xs").children(String(count)),
                })),
              ],
              onChange: (next) => opts.onDigitsChange(digitCounts.find((count) => String(count) === next) ?? null),
            }),
          ),
        ),
        h.p
          .attr("data-slot", "field-description")
          .children(
            "Shorter numbers start with zeros. Numbers show as ",
            h.span
              .class("font-mono")
              .children(
                formatReference({ reference_prefix: valid ? value || null : null, reference_digits: opts.digits }, 42),
              ),
            ".",
          ),
      ),
    ],
  });
};
