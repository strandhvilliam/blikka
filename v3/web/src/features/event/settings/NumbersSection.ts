import type * as Html from "effect/ui/html/Html";
import type { Competition } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.ts";
import { IconLock } from "@/components/icons.ts";
import { Section } from "@/components/Section.ts";
import { UiField, UiInput, UiSegmentedControl } from "@/components/ui/kit.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { formatReference } from "@/lib/reference.ts";

export const digitCounts = [3, 4, 5] as const;

export type DigitCount = (typeof digitCounts)[number];

export type ReferenceMode = "assigned" | "typed";

const assignmentOptions = [
  {
    value: "assigned",
    label: "Assigned automatically",
    description: "Sequential numbers (1, 2, 3) on registration.",
  },
  {
    value: "typed",
    label: "Entered by participant",
    description: "From a bib, card, or ticket handed out at check-in.",
  },
] as const;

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

  const preview = formatReference(
    { reference_prefix: valid ? value || null : null, reference_digits: opts.digits },
    42,
  );

  return Section(h, {
    id: h.id("numbers-heading"),
    title: "Participant numbers",
    description: "How participant numbers are assigned and formatted.",
    children: [
      h.div.class("flex flex-col gap-2.5").children(
        h.div
          .class("flex flex-wrap items-center justify-between gap-2")
          .children(
            h.p.attr("id", modeLabelId).class("text-sm font-medium").children("Assignment"),
            opened
              ? h.span
                  .class("inline-flex items-center gap-1.5 text-xs text-muted-foreground")
                  .children(IconLock(h, { size: 13 }), "Locked once submissions open")
              : null,
          ),
        ChoiceCards(h, {
          idPrefix: h.id("mode-choice"),
          labelledBy: modeLabelId,
          value: opts.mode,
          options: assignmentOptions,
          disabled: !opts.canWrite || opened,
          onChange: opts.onModeChange,
        }),
      ),
      h.div.class("flex flex-col gap-2").children(
        h.div.class("flex flex-wrap items-end gap-x-6 gap-y-4").children(
          UiField(h, {
            id: h.id("prefix"),
            label: "Prefix",
            children: UiInput(h, {
              id: h.id("prefix"),
              autocomplete: "off",
              placeholder: "None",
              maxLength: 5,
              class: "w-24 font-mono uppercase",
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
                { value: "any", label: "None" },
                ...digitCounts.map((count) => ({
                  value: `${count}` as const,
                  label: h.span.class("font-mono text-xs").children(String(count)),
                })),
              ],
              onChange: (next) => opts.onDigitsChange(digitCounts.find((count) => String(count) === next) ?? null),
            }),
          ),
          h.div
            .class("flex h-9 items-center")
            .children(
              h.output
                .attr("aria-label", `Example participant number ${preview}`)
                .class(
                  "inline-flex h-7 items-center overflow-hidden rounded-md border border-foreground/15 font-mono leading-none tabular-nums",
                )
                .children(
                  h.span
                    .attr("aria-hidden", "true")
                    .class(
                      "flex h-full items-center border-r border-foreground/15 bg-foreground/[0.04] px-2 text-[0.6875rem] tracking-wider text-muted-foreground uppercase",
                    )
                    .children("No."),
                  h.span.class("px-2.5 text-sm font-semibold").children(preview),
                ),
            ),
        ),
        valid ? null : h.p.class("text-xs text-destructive").children("Prefix must be 1 to 5 letters, like SW."),
      ),
    ],
  });
};
