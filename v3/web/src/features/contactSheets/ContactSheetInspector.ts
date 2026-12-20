import {
  CONTACT_SHEET_PRESETS,
  type ComputedContactSheetLayout,
  type ContactSheetCellAspect,
  type ContactSheetConfig,
  type ContactSheetCropAnchor,
  type ContactSheetFitMode,
  type ContactSheetFontFamily,
  type ContactSheetHorizontalAlign,
  type ContactSheetPaperColor,
  type ContactSheetPreset,
  type ContactSheetSponsorCellPosition,
  type ContactSheetSponsorPlacement,
  type ContactSheetVerticalAlign,
  DEFAULT_CONTACT_SHEET_CONFIG,
  FONT_WEIGHT_OPTIONS,
  PAPER_PALETTE_LIST,
  PAPER_PALETTES,
} from "@blikka/photos/contactSheet";
import type * as Html from "effect/ui/html/Html";
import { RadioGroup } from "effect/ui/kit";
import type { CompetitionContactSheetsSummary } from "@/api/contactSheets.ts";
import { IconArrowBackUp, IconCheck, IconMinus, IconPlus } from "@/components/icons.ts";
import { UiButton, UiInput, UiSwitch } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { CompactSelect, type CompactSelectOption } from "./CompactSelect.ts";
import { isConfigDirty, parseClampedInt } from "./ContactSheetsPage.logic.ts";

const HORIZONTAL_ALIGNS: ReadonlyArray<ContactSheetHorizontalAlign> = ["left", "center", "right"];
const VERTICAL_ALIGNS: ReadonlyArray<ContactSheetVerticalAlign> = ["top", "center", "bottom"];

const PRESET_SELECT_OPTIONS: ReadonlyArray<CompactSelectOption> = CONTACT_SHEET_PRESETS.map((preset) => ({
  value: preset.value,
  label: preset.label,
  meta: preset.value === "custom" ? "Custom px" : `${preset.baseWidth}×${preset.baseHeight}`,
}));

const WEIGHT_SELECT_OPTIONS: ReadonlyArray<CompactSelectOption> = FONT_WEIGHT_OPTIONS.map((entry) => ({
  value: String(entry.value),
  label: entry.label,
  meta: String(entry.value),
}));

const SPONSOR_CELL_POSITION_OPTIONS: ReadonlyArray<CompactSelectOption> = [
  { value: "bottom-right", label: "Bottom right" },
  { value: "bottom-left", label: "Bottom left" },
  { value: "top-right", label: "Top right" },
  { value: "top-left", label: "Top left" },
  { value: "center", label: "Center" },
];

const HORIZONTAL_ALIGN_LABELS: Readonly<Record<ContactSheetHorizontalAlign, string>> = {
  left: "left",
  center: "",
  right: "right",
};

const VERTICAL_ALIGN_LABELS: Readonly<Record<ContactSheetVerticalAlign, string>> = {
  top: "Top",
  center: "",
  bottom: "Bottom",
};

const alignmentLabel = (x: ContactSheetHorizontalAlign, y: ContactSheetVerticalAlign): string => {
  if (x === "center" && y === "center") {
    return "Center";
  }

  const yPart = VERTICAL_ALIGN_LABELS[y];
  const xPart = HORIZONTAL_ALIGN_LABELS[x];

  if (yPart === "") {
    return x === "left" ? "Left" : "Right";
  }

  if (xPart === "") {
    return yPart;
  }

  return `${yPart} ${xPart}`;
};

const SectionHeading = <M>(h: Html.H<M>, title: string, right?: UiChild<M>) =>
  h.div
    .class("flex items-center justify-between gap-2")
    .children(
      h.h3.class("text-[10px] font-semibold tracking-[0.06em] text-muted-foreground uppercase").children(title),
      right ?? null,
    );

const OrientationIcon = <M>(h: Html.H<M>, kind: "landscape" | "portrait") =>
  h.svg
    .attr("viewBox", "0 0 16 16")
    .attr("width", "13")
    .attr("height", "13")
    .attr("fill", "none")
    .attr("stroke", "currentColor")
    .attr("stroke-width", "1.5")
    .attr("aria-hidden", "true")
    .children(
      kind === "landscape"
        ? h.rect.attr("x", "2").attr("y", "4.25").attr("width", "12").attr("height", "7.5").attr("rx", "1.5")
        : h.rect.attr("x", "4.25").attr("y", "2").attr("width", "7.5").attr("height", "12").attr("rx", "1.5"),
    );

const FramingIcon = <M>(h: Html.H<M>, mode: ContactSheetFitMode) => {
  if (mode === "fill") {
    return h.svg
      .attr("viewBox", "0 0 14 14")
      .attr("width", "12")
      .attr("height", "12")
      .attr("fill", "none")
      .attr("aria-hidden", "true")
      .children(
        h.rect
          .attr("x", "1.75")
          .attr("y", "1.75")
          .attr("width", "10.5")
          .attr("height", "10.5")
          .attr("rx", "2")
          .attr("fill", "currentColor")
          .attr("fill-opacity", "0.24")
          .attr("stroke", "currentColor")
          .attr("stroke-width", "1.35"),
      );
  }

  if (mode === "mat") {
    return h.svg
      .attr("viewBox", "0 0 14 14")
      .attr("width", "12")
      .attr("height", "12")
      .attr("fill", "none")
      .attr("stroke", "currentColor")
      .attr("aria-hidden", "true")
      .children(
        h.rect
          .attr("x", "1.5")
          .attr("y", "1.5")
          .attr("width", "11")
          .attr("height", "11")
          .attr("rx", "2")
          .attr("stroke-width", "1.25"),
        h.rect
          .attr("x", "4")
          .attr("y", "4")
          .attr("width", "6")
          .attr("height", "6")
          .attr("rx", "0.75")
          .attr("fill", "currentColor")
          .attr("fill-opacity", "0.28")
          .attr("stroke-width", "1"),
      );
  }

  return h.svg
    .attr("viewBox", "0 0 14 14")
    .attr("width", "12")
    .attr("height", "12")
    .attr("fill", "none")
    .attr("stroke", "currentColor")
    .attr("aria-hidden", "true")
    .children(
      h.rect
        .attr("x", "1.5")
        .attr("y", "1.5")
        .attr("width", "11")
        .attr("height", "11")
        .attr("rx", "2")
        .attr("stroke-opacity", "0.45")
        .attr("stroke-dasharray", "2 1.5")
        .attr("stroke-width", "1.1"),
      h.rect
        .attr("x", "3.25")
        .attr("y", "4.5")
        .attr("width", "7.5")
        .attr("height", "5")
        .attr("rx", "0.85")
        .attr("fill", "currentColor")
        .attr("fill-opacity", "0.24")
        .attr("stroke-width", "1.2"),
    );
};

const StudioSegmentedControl = <M, T extends string>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly value: T;
    readonly disabled: boolean;
    readonly compact?: boolean | undefined;
    readonly "aria-label": string;
    readonly options: ReadonlyArray<{ readonly value: T; readonly label: UiChild<M> }>;
    readonly onChange: (value: T) => M;
  },
) => {
  const count = opts.options.length;

  const activeIndex = Math.max(
    0,
    opts.options.findIndex((option) => option.value === opts.value),
  );

  return RadioGroup(h, {
    key: opts.key,
    props: {
      value: opts.value,
      disabled: opts.disabled,
      items: opts.options.map((option) => ({ value: option.value })),
    },
    onEmit: {
      Picked: ({ value }: { readonly value: string }) => {
        if (opts.disabled) {
          return undefined;
        }

        const matched = opts.options.find((option) => option.value === value);

        return matched ? opts.onChange(matched.value) : undefined;
      },
    },
    view: (group) => {
      let rootEl = h.div
        .attr("data-slot", "cs-segmented")
        .attr("aria-label", opts["aria-label"])
        .style({ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` });

      if (opts.compact) {
        rootEl = rootEl.attr("data-compact", "");
      }

      if (opts.disabled) {
        rootEl = rootEl.attr("data-disabled", "");
      }

      return group.root(rootEl).children(
        h.span
          .key("thumb")
          .attr("aria-hidden", "true")
          .attr("data-slot", "cs-segment-thumb")
          .style({
            width: `calc((100% - 4px) / ${count})`,
            transform: `translateX(${activeIndex * 100}%)`,
          }),
        ...opts.options.map((option) =>
          group
            .radio({
              element: h.button.key(option.value).attr("data-slot", "cs-segment-item"),
              value: option.value,
            })
            .children(option.label),
        ),
      );
    },
  });
};

const InlineSliderRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly id: string;
    readonly label: string;
    readonly value: number;
    readonly defaultValue: number;
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly unit: string;
    readonly formatInput?: ((value: number) => string) | undefined;
    readonly disabled: boolean;
    readonly onInput: (value: number) => M;
    readonly onTextInput: (raw: string) => M;
  },
) => {
  const pct = Math.max(0, Math.min(100, ((opts.value - opts.min) / Math.max(0.001, opts.max - opts.min)) * 100));
  const formatted = opts.formatInput ? opts.formatInput(opts.value) : String(opts.value);

  return h.div.class("grid grid-cols-[4.25rem_minmax(0,1fr)_4rem] items-center gap-2").children(
    h.label
      .attr("for", opts.id)
      .attr("title", `Double-click slider to reset to ${opts.defaultValue}${opts.unit}`)
      .class("truncate text-xs text-muted-foreground")
      .children(opts.label),
    h.input
      .attr("id", opts.id)
      .attr("data-slot", "cs-slider")
      .attr("type", "range")
      .attr("min", String(opts.min))
      .attr("max", String(opts.max))
      .attr("step", String(opts.step))
      .disabled(opts.disabled)
      .value(String(opts.value))
      .style({ "--slider-pct": `${pct.toFixed(2)}%` })
      .on("dblclick", opts.onInput(opts.defaultValue))
      .on("input", ({ value }) => {
        const parsed = Number.parseFloat(value);

        return opts.onInput(Number.isFinite(parsed) ? parsed : opts.value);
      }),
    h.div
      .attr("data-slot", "cs-unit-field")
      .class(
        "flex h-7 items-center gap-0.5 rounded-lg border border-border/80 bg-page/70 px-1.5 transition-colors focus-within:border-foreground/45",
      )
      .children(
        h.input
          .attr("data-slot", "cs-num-input")
          .attr("type", "number")
          .attr("aria-label", `${opts.label} (${opts.unit})`)
          .attr("min", String(opts.min))
          .attr("max", String(opts.max))
          .attr("step", String(opts.step))
          .disabled(opts.disabled)
          .value(formatted)
          .class(
            "w-full min-w-0 bg-transparent text-right font-mono text-[11px] text-foreground tabular-nums outline-none",
          )
          .on("input", ({ value }) => opts.onTextInput(value)),
        h.span.class("shrink-0 text-[10px] text-muted-foreground select-none").children(opts.unit),
      ),
  );
};

const AutoStepperRow = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly autoLabel: string;
    readonly isAuto: boolean;
    readonly displayValue: number;
    readonly decreaseLabel: string;
    readonly increaseLabel: string;
    readonly decreaseDisabled: boolean;
    readonly increaseDisabled: boolean;
    readonly disabled: boolean;
    readonly onAuto: M;
    readonly onStep: (delta: -1 | 1) => M;
  },
) =>
  h.div.class("flex items-center justify-between gap-2").children(
    h.span.class("text-xs text-muted-foreground").children(opts.label),
    h.div.class("flex items-center gap-1.5").children(
      h.button
        .attr("type", "button")
        .attr("data-slot", "cs-auto-toggle")
        .attr("aria-pressed", opts.isAuto ? "true" : "false")
        .disabled(opts.disabled)
        .on("click", opts.onAuto)
        .class(
          `h-7 cursor-pointer rounded-lg border px-2 text-[11px] font-medium disabled:cursor-not-allowed disabled:opacity-45 ${
            opts.isAuto
              ? "border-foreground bg-foreground text-background"
              : "border-border/80 bg-page/70 text-muted-foreground"
          }`,
        )
        .children(opts.autoLabel),
      h.div.class("inline-flex h-7 items-center rounded-lg border border-border/80 bg-page/70 p-0.5").children(
        h.button
          .attr("type", "button")
          .attr("data-slot", "cs-stepper")
          .attr("aria-label", opts.decreaseLabel)
          .disabled(opts.disabled || opts.decreaseDisabled)
          .on("click", opts.onStep(-1))
          .class(
            "grid size-5.5 cursor-pointer place-items-center rounded-md text-muted-foreground disabled:cursor-not-allowed disabled:opacity-35",
          )
          .children(IconMinus(h, { size: 11 })),
        h.span
          .class(
            `w-7 text-center font-mono text-[11px] tabular-nums select-none ${
              opts.isAuto ? "text-muted-foreground" : "font-medium text-foreground"
            }`,
          )
          .children(String(opts.displayValue)),
        h.button
          .attr("type", "button")
          .attr("data-slot", "cs-stepper")
          .attr("aria-label", opts.increaseLabel)
          .disabled(opts.disabled || opts.increaseDisabled)
          .on("click", opts.onStep(1))
          .class(
            "grid size-5.5 cursor-pointer place-items-center rounded-md text-muted-foreground disabled:cursor-not-allowed disabled:opacity-35",
          )
          .children(IconPlus(h, { size: 11 })),
      ),
    ),
  );

const AlignmentMatrix = <M>(
  h: Html.H<M>,
  opts: {
    readonly x: ContactSheetHorizontalAlign;
    readonly y: ContactSheetVerticalAlign;
    readonly disabled: boolean;
    readonly onChange: (x: ContactSheetHorizontalAlign, y: ContactSheetVerticalAlign) => M;
  },
) =>
  h.div
    .attr("role", "group")
    .attr("aria-label", "Photo alignment")
    .attr("data-slot", "cs-align-matrix")
    .class(
      "grid size-[4.25rem] shrink-0 grid-cols-3 grid-rows-3 gap-0.5 rounded-xl border border-border/80 bg-muted/75 p-1",
    )
    .children(
      ...VERTICAL_ALIGNS.flatMap((yPos) =>
        HORIZONTAL_ALIGNS.map((xPos) => {
          const active = opts.x === xPos && opts.y === yPos;

          return h.button
            .key(`align-${xPos}-${yPos}`)
            .attr("type", "button")
            .attr("data-slot", "cs-align-cell")
            .attr("aria-pressed", active ? "true" : "false")
            .attr("aria-label", `Align ${alignmentLabel(xPos, yPos).toLowerCase()}`)
            .disabled(opts.disabled)
            .on("click", opts.onChange(xPos, yPos))
            .class(
              `grid cursor-pointer place-items-center rounded-[5px] disabled:cursor-not-allowed disabled:opacity-45 ${
                active ? "bg-card shadow-xs ring-1 ring-foreground/10" : ""
              }`,
            )
            .children(
              active
                ? h.span.class("size-2 rounded-[2px] bg-foreground")
                : h.span.attr("data-slot", "cs-align-dot").class("size-1 rounded-full bg-muted-foreground/45"),
            );
        }),
      ),
    );

export type ContactSheetInspectorOptions<M> = {
  readonly config: ContactSheetConfig;
  readonly layout: ComputedContactSheetLayout;
  readonly frameCount: number;
  readonly sponsorCount: number;
  readonly sponsorsHref: string;
  readonly dirty: boolean;
  readonly canWrite: boolean;
  readonly saving: boolean;
  readonly generating: boolean;
  readonly summary: CompetitionContactSheetsSummary | null;
  readonly onSetColumns: (columns: number | null) => M;
  readonly onStepColumns: (delta: -1 | 1) => M;
  readonly onSetMaxPhotos: (maxPhotos: number | null) => M;
  readonly onStepMaxPhotos: (delta: -1 | 1) => M;
  readonly onSelectPreset: (preset: ContactSheetPreset) => M;
  readonly onSetOrientation: (landscape: boolean) => M;
  readonly onChangeCustomWidth: (value: string) => M;
  readonly onChangeCustomHeight: (value: string) => M;
  readonly onSelectPaper: (paper: ContactSheetPaperColor) => M;
  readonly onChangeMargin: (value: number) => M;
  readonly onChangeGap: (value: number) => M;
  readonly onChangeCornerRadius: (value: number) => M;
  readonly onChangeFitMode: (mode: ContactSheetFitMode) => M;
  readonly onChangeCellAspect: (aspect: ContactSheetCellAspect) => M;
  readonly onChangeCropAnchor: (anchor: ContactSheetCropAnchor) => M;
  readonly onChangeFitAlign: (x: ContactSheetHorizontalAlign, y: ContactSheetVerticalAlign) => M;
  readonly onChangeLabelFontFamily: (family: ContactSheetFontFamily) => M;
  readonly onChangeLabelFontSize: (size: number) => M;
  readonly onChangeLabelFontWeight: (weight: number) => M;
  readonly onChangeReferenceFontFamily: (family: ContactSheetFontFamily) => M;
  readonly onChangeReferenceFontSize: (size: number) => M;
  readonly onChangeReferenceFontWeight: (weight: number) => M;
  readonly onToggleLabels: (checked: boolean) => M;
  readonly onToggleReference: (checked: boolean) => M;
  readonly onChangeSponsorPlacement: (placement: ContactSheetSponsorPlacement) => M;
  readonly onChangeSponsorCellPosition: (position: ContactSheetSponsorCellPosition) => M;
  readonly onReset: M;
  readonly onResetDefaults: M;
  readonly onSave: M;
  readonly onGenerateAll: M;
  readonly onUpdateStale: M;
  readonly onRetryFailed: M;
};

export const ContactSheetInspector = <M>(h: Html.H<M>, opts: ContactSheetInspectorOptions<M>) => {
  const { config, layout, summary, canWrite } = opts;
  const activePalette = PAPER_PALETTES[config.paper];
  const isSquare = config.preset === "square_1x1";
  const isPortrait = layout.sheetHeight > layout.sheetWidth;
  const isAtDefaults = !isConfigDirty(config, DEFAULT_CONTACT_SHEET_CONFIG);
  const readOnly = !canWrite;

  const totalEligible = summary?.total_eligible ?? 0;
  const ready = summary?.ready ?? 0;
  const inFlight = (summary?.pending ?? 0) + (summary?.rendering ?? 0);
  const stale = summary?.stale ?? 0;
  const failed = summary?.failed ?? 0;
  const currentReady = Math.max(0, ready - stale);
  const segmentCount = Math.min(24, Math.max(1, totalEligible));
  const filledSegments = totalEligible > 0 ? Math.round((currentReady / totalEligible) * segmentCount) : 0;

  const allCurrentReady =
    totalEligible > 0 && currentReady >= totalEligible && inFlight === 0 && failed === 0 && stale === 0 && !opts.dirty;

  return h.aside
    .attr("aria-label", "Contact sheet properties")
    .attr("data-contact-sheet-inspector", "")
    .class(
      "flex flex-col border-t border-border bg-sheet lg:h-full lg:min-h-0 lg:overflow-hidden lg:rounded-2xl lg:border-0 lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
    )
    .children(
      h.div.class("flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border/75 px-4").children(
        h.div
          .class("flex min-w-0 items-center gap-2")
          .children(
            h.h2.class("text-[13px] font-semibold tracking-[-0.01em] text-foreground").children("Properties"),
            opts.dirty && canWrite
              ? h.span
                  .key("unsaved-pill")
                  .attr("data-slot", "cs-reveal")
                  .class(
                    "inline-flex items-center gap-1 rounded-full bg-golden-hour/12 px-1.5 py-0.5 text-[10px] font-medium text-golden-hour-ink",
                  )
                  .children(h.span.class("size-1.5 rounded-full bg-golden-hour"), "Unsaved")
              : null,
          ),
        canWrite
          ? h.div.class("flex items-center gap-1").children(
              opts.dirty
                ? UiButton(h, {
                    variant: "ghost",
                    class: "h-6.5 px-2 text-[11px] text-muted-foreground hover:text-foreground",
                    disabled: opts.saving,
                    onClick: opts.onReset,
                    children: "Revert",
                  })
                : null,
              h.button
                .attr("type", "button")
                .attr("data-slot", "cs-icon-btn")
                .attr("title", "Reset to classic defaults")
                .attr("aria-label", "Reset to classic defaults")
                .disabled(isAtDefaults || opts.saving)
                .on("click", opts.onResetDefaults)
                .class(
                  "grid size-6.5 cursor-pointer place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35",
                )
                .children(IconArrowBackUp(h, { size: 13 })),
            )
          : null,
      ),
      h.div.class("flex min-h-0 flex-1 flex-col divide-y divide-border/70 overflow-y-auto").children(
        h.section.class("flex flex-col gap-3 px-4 py-3.5").children(
          SectionHeading(h, "Sheet"),
          h.div.class("flex items-center justify-between gap-2.5").children(
            h.span.class("w-14 shrink-0 text-xs text-muted-foreground").children("Format"),
            h.div.class("flex min-w-0 flex-1 items-center gap-1.5").children(
              h.div.class("min-w-0 flex-1").children(
                CompactSelect(h, {
                  key: "cs-preset-select",
                  props: {
                    options: PRESET_SELECT_OPTIONS,
                    value: config.preset,
                    disabled: readOnly,
                    ariaLabel: "Sheet format",
                    contentClass: "min-w-52",
                  },
                  onEmit: {
                    Changed: ({ value }) => {
                      const matched = CONTACT_SHEET_PRESETS.find((preset) => preset.value === value);

                      return matched ? opts.onSelectPreset(matched.value) : undefined;
                    },
                  },
                }),
              ),
              h.div
                .attr("role", "group")
                .attr("aria-label", "Sheet orientation")
                .class("inline-flex h-7.5 shrink-0 items-center rounded-lg border border-border/80 bg-muted p-0.5")
                .children(
                  h.button
                    .attr("type", "button")
                    .attr("data-slot", "cs-orient-btn")
                    .attr("aria-label", "Landscape orientation")
                    .attr("aria-pressed", !isPortrait ? "true" : "false")
                    .attr("title", isSquare ? "Square sheets are 1:1" : "Landscape")
                    .disabled(readOnly || isSquare)
                    .on("click", opts.onSetOrientation(true))
                    .class(
                      `grid size-6 cursor-pointer place-items-center rounded-md disabled:cursor-not-allowed disabled:opacity-40 ${
                        !isPortrait && !isSquare
                          ? "bg-card text-foreground shadow-xs ring-1 ring-foreground/10"
                          : "text-muted-foreground"
                      }`,
                    )
                    .children(OrientationIcon(h, "landscape")),
                  h.button
                    .attr("type", "button")
                    .attr("data-slot", "cs-orient-btn")
                    .attr("aria-label", "Portrait orientation")
                    .attr("aria-pressed", isPortrait ? "true" : "false")
                    .attr("title", isSquare ? "Square sheets are 1:1" : "Portrait")
                    .disabled(readOnly || isSquare)
                    .on("click", opts.onSetOrientation(false))
                    .class(
                      `grid size-6 cursor-pointer place-items-center rounded-md disabled:cursor-not-allowed disabled:opacity-40 ${
                        isPortrait && !isSquare
                          ? "bg-card text-foreground shadow-xs ring-1 ring-foreground/10"
                          : "text-muted-foreground"
                      }`,
                    )
                    .children(OrientationIcon(h, "portrait")),
                ),
            ),
          ),
          config.preset === "custom"
            ? h.div
                .key("cs-custom-dims")
                .attr("data-slot", "cs-reveal")
                .class("flex items-center gap-2.5")
                .children(
                  h.span.class("w-14 shrink-0 text-xs text-muted-foreground").children("Size"),
                  h.div.class("grid min-w-0 flex-1 grid-cols-2 gap-1.5").children(
                    h.div.class("relative flex items-center").children(
                      h.label
                        .attr("for", "cs-custom-width")
                        .class(
                          "pointer-events-none absolute left-2 font-mono text-[10px] font-medium text-muted-foreground",
                        )
                        .children("W"),
                      UiInput(h, {
                        id: "cs-custom-width",
                        type: "number",
                        min: 400,
                        max: 8000,
                        step: 10,
                        disabled: readOnly,
                        value: String(config.custom_width),
                        class: "h-7.5 ps-6 pe-2 text-right font-mono text-[11px] tabular-nums",
                        onInput: opts.onChangeCustomWidth,
                      }),
                    ),
                    h.div.class("relative flex items-center").children(
                      h.label
                        .attr("for", "cs-custom-height")
                        .class(
                          "pointer-events-none absolute left-2 font-mono text-[10px] font-medium text-muted-foreground",
                        )
                        .children("H"),
                      UiInput(h, {
                        id: "cs-custom-height",
                        type: "number",
                        min: 400,
                        max: 8000,
                        step: 10,
                        disabled: readOnly,
                        value: String(config.custom_height),
                        class: "h-7.5 ps-6 pe-2 text-right font-mono text-[11px] tabular-nums",
                        onInput: opts.onChangeCustomHeight,
                      }),
                    ),
                  ),
                )
            : null,
          h.div.class("flex items-center justify-between gap-2").children(
            h.div
              .class("flex min-w-0 items-baseline gap-1.5")
              .children(
                h.span.class("text-xs text-muted-foreground").children("Paper"),
                h.span.class("truncate text-[11px] text-muted-foreground/75").children(activePalette.label),
              ),
            h.div
              .attr("role", "radiogroup")
              .attr("aria-label", "Paper color")
              .class("flex shrink-0 items-center gap-2")
              .children(
                ...PAPER_PALETTE_LIST.map((swatch) => {
                  const selected = config.paper === swatch.value;

                  return h.button
                    .key(swatch.value)
                    .attr("type", "button")
                    .attr("data-slot", "cs-swatch")
                    .attr("role", "radio")
                    .attr("aria-checked", selected ? "true" : "false")
                    .attr("aria-label", swatch.label)
                    .attr("title", swatch.label)
                    .disabled(readOnly)
                    .on("click", opts.onSelectPaper(swatch.value))
                    .class(
                      `grid size-5.5 cursor-pointer place-items-center rounded-full border disabled:cursor-not-allowed disabled:opacity-50 ${
                        selected
                          ? "border-foreground ring-2 ring-foreground/20 ring-offset-2 ring-offset-sheet"
                          : "border-foreground/25"
                      }`,
                    )
                    .style({ backgroundColor: swatch.fill })
                    .children(
                      selected
                        ? h.span
                            .key(`check-${swatch.value}`)
                            .attr("data-slot", "cs-swatch-check")
                            .children(
                              IconCheck(h, {
                                size: 11,
                                stroke: 2.9,
                                class: swatch.isDark ? "text-white" : "text-black",
                              }),
                            )
                        : null,
                    );
                }),
              ),
          ),
        ),
        h.section.class("flex flex-col gap-2.5 px-4 py-3.5").children(
          SectionHeading(h, "Grid"),
          AutoStepperRow(h, {
            label: "Columns",
            autoLabel: "Auto",
            isAuto: config.columns === null,
            displayValue: config.columns ?? layout.cols,
            decreaseLabel: "Decrease columns",
            increaseLabel: "Increase columns",
            decreaseDisabled: config.columns !== null && config.columns <= 1,
            increaseDisabled: config.columns !== null && config.columns >= 8,
            disabled: readOnly,
            onAuto: opts.onSetColumns(null),
            onStep: opts.onStepColumns,
          }),
          AutoStepperRow(h, {
            label: "Per sheet",
            autoLabel: "All",
            isAuto: config.max_photos === null,
            displayValue: config.max_photos ?? opts.frameCount,
            decreaseLabel: "Decrease photos per sheet",
            increaseLabel: "Increase photos per sheet",
            decreaseDisabled: config.max_photos !== null && config.max_photos <= 1,
            increaseDisabled: config.max_photos !== null && config.max_photos >= 64,
            disabled: readOnly,
            onAuto: opts.onSetMaxPhotos(null),
            onStep: opts.onStepMaxPhotos,
          }),
        ),
        h.section.class("flex flex-col gap-2.5 px-4 py-3.5").children(
          SectionHeading(h, "Spacing"),
          InlineSliderRow(h, {
            id: "cs-margin",
            label: "Margin",
            value: config.margin,
            defaultValue: DEFAULT_CONTACT_SHEET_CONFIG.margin,
            min: 0,
            max: 240,
            step: 4,
            unit: "px",
            disabled: readOnly,
            onInput: opts.onChangeMargin,
            onTextInput: (raw) => opts.onChangeMargin(parseClampedInt(raw, config.margin, 0, 300)),
          }),
          InlineSliderRow(h, {
            id: "cs-gap",
            label: "Gap",
            value: config.gap,
            defaultValue: DEFAULT_CONTACT_SHEET_CONFIG.gap,
            min: 0,
            max: 120,
            step: 2,
            unit: "px",
            disabled: readOnly,
            onInput: opts.onChangeGap,
            onTextInput: (raw) => opts.onChangeGap(parseClampedInt(raw, config.gap, 0, 160)),
          }),
          InlineSliderRow(h, {
            id: "cs-corners",
            label: "Corners",
            value: config.corner_radius,
            defaultValue: DEFAULT_CONTACT_SHEET_CONFIG.corner_radius,
            min: 0,
            max: 48,
            step: 2,
            unit: "px",
            disabled: readOnly,
            onInput: opts.onChangeCornerRadius,
            onTextInput: (raw) => opts.onChangeCornerRadius(parseClampedInt(raw, config.corner_radius, 0, 64)),
          }),
        ),
        h.section.class("flex flex-col gap-3 px-4 py-3.5").children(
          SectionHeading(h, "Photos"),
          h.div.class("flex flex-col gap-1.5").children(
            StudioSegmentedControl(h, {
              key: "cs-fit-mode",
              "aria-label": "Photo framing",
              value: config.fit_mode,
              disabled: readOnly,
              options: [
                {
                  value: "fit",
                  label: h.span.class("inline-flex items-center gap-1.5").children(FramingIcon(h, "fit"), "Fit"),
                },
                {
                  value: "fill",
                  label: h.span.class("inline-flex items-center gap-1.5").children(FramingIcon(h, "fill"), "Fill"),
                },
                {
                  value: "mat",
                  label: h.span.class("inline-flex items-center gap-1.5").children(FramingIcon(h, "mat"), "Frame"),
                },
              ],
              onChange: opts.onChangeFitMode,
            }),
          ),
          h.div.class("grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2").children(
            h.span.class("text-xs text-muted-foreground").children("Cell ratio"),
            StudioSegmentedControl(h, {
              key: "cs-cell-aspect",
              "aria-label": "Cell aspect ratio",
              value: config.cell_aspect,
              disabled: readOnly,
              compact: true,
              options: [
                { value: "auto", label: "Auto" },
                { value: "square", label: "1:1" },
                { value: "photo_3x2", label: "3:2" },
                { value: "portrait_4x5", label: "4:5" },
              ],
              onChange: opts.onChangeCellAspect,
            }),
          ),
          config.fit_mode === "fill"
            ? h.div
                .key("cs-crop-focus")
                .attr("data-slot", "cs-reveal")
                .class("grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2")
                .children(
                  h.span.class("text-xs text-muted-foreground").children("Crop focus"),
                  StudioSegmentedControl(h, {
                    key: "cs-crop-anchor",
                    "aria-label": "Crop focus",
                    value: config.crop_anchor,
                    disabled: readOnly,
                    compact: true,
                    options: [
                      { value: "top", label: "Top" },
                      { value: "center", label: "Center" },
                      { value: "bottom", label: "Bottom" },
                    ],
                    onChange: opts.onChangeCropAnchor,
                  }),
                )
            : h.div
                .key("cs-fit-align")
                .attr("data-slot", "cs-reveal")
                .class("flex items-center justify-between gap-3")
                .children(
                  h.div
                    .class("flex flex-col gap-0.5")
                    .children(
                      h.span.class("text-xs text-muted-foreground").children("Alignment"),
                      h.span
                        .class("text-[11px] font-medium text-foreground")
                        .children(alignmentLabel(config.fit_align_x, config.fit_align_y)),
                    ),
                  AlignmentMatrix(h, {
                    x: config.fit_align_x,
                    y: config.fit_align_y,
                    disabled: readOnly,
                    onChange: opts.onChangeFitAlign,
                  }),
                ),
        ),
        h.section.class("flex flex-col gap-3 px-4 py-3.5").children(
          SectionHeading(h, "Labels"),
          h.div.class("flex flex-col gap-2").children(
            h.div.class("flex items-center justify-between gap-3").children(
              h.label
                .attr("for", "cs-show-labels")
                .class("text-xs font-medium text-foreground")
                .children("Topic names"),
              UiSwitch(h, {
                id: "cs-show-labels",
                checked: config.show_labels,
                disabled: readOnly,
                "aria-label": "Show topic names",
                onToggle: opts.onToggleLabels,
              }),
            ),
            config.show_labels
              ? h.div
                  .key("typo-topics-fields")
                  .attr("data-slot", "cs-reveal")
                  .class("flex flex-col gap-2 rounded-xl bg-page/75 p-2.5 ring-1 ring-border/65")
                  .children(
                    h.div.class("grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2").children(
                      StudioSegmentedControl(h, {
                        key: "cs-label-font-family",
                        "aria-label": "Topic font family",
                        value: config.label_font_family,
                        disabled: readOnly,
                        compact: true,
                        options: [
                          { value: "sans", label: "Sans" },
                          { value: "mono", label: "Mono" },
                        ],
                        onChange: opts.onChangeLabelFontFamily,
                      }),
                      CompactSelect(h, {
                        key: "cs-label-weight",
                        props: {
                          options: WEIGHT_SELECT_OPTIONS,
                          value: String(config.label_font_weight),
                          disabled: readOnly,
                          ariaLabel: "Topic font weight",
                          contentClass: "min-w-36",
                        },
                        onEmit: {
                          Changed: ({ value }) => {
                            const parsed = Number.parseInt(value, 10);

                            return Number.isFinite(parsed) ? opts.onChangeLabelFontWeight(parsed) : undefined;
                          },
                        },
                      }),
                    ),
                    InlineSliderRow(h, {
                      id: "cs-label-font-size",
                      label: "Size",
                      value: config.label_font_size,
                      defaultValue: DEFAULT_CONTACT_SHEET_CONFIG.label_font_size,
                      min: 4,
                      max: 18,
                      step: 0.5,
                      unit: "pt",
                      formatInput: (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1)),
                      disabled: readOnly,
                      onInput: opts.onChangeLabelFontSize,
                      onTextInput: (raw) => {
                        const parsed = Number.parseFloat(raw);

                        return opts.onChangeLabelFontSize(Number.isFinite(parsed) ? parsed : config.label_font_size);
                      },
                    }),
                  )
              : null,
          ),
          h.div.class("flex flex-col gap-2").children(
            h.div.class("flex items-center justify-between gap-3").children(
              h.label
                .attr("for", "cs-show-reference")
                .class("text-xs font-medium text-foreground")
                .children("Reference number"),
              UiSwitch(h, {
                id: "cs-show-reference",
                checked: config.show_reference,
                disabled: readOnly,
                "aria-label": "Show participant number",
                onToggle: opts.onToggleReference,
              }),
            ),
            config.show_reference
              ? h.div
                  .key("typo-reference-fields")
                  .attr("data-slot", "cs-reveal")
                  .class("flex flex-col gap-2 rounded-xl bg-page/75 p-2.5 ring-1 ring-border/65")
                  .children(
                    h.div.class("grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-2").children(
                      StudioSegmentedControl(h, {
                        key: "cs-reference-font-family",
                        "aria-label": "Reference font family",
                        value: config.reference_font_family,
                        disabled: readOnly,
                        compact: true,
                        options: [
                          { value: "sans", label: "Sans" },
                          { value: "mono", label: "Mono" },
                        ],
                        onChange: opts.onChangeReferenceFontFamily,
                      }),
                      CompactSelect(h, {
                        key: "cs-reference-weight",
                        props: {
                          options: WEIGHT_SELECT_OPTIONS,
                          value: String(config.reference_font_weight),
                          disabled: readOnly,
                          ariaLabel: "Reference font weight",
                          contentClass: "min-w-36",
                        },
                        onEmit: {
                          Changed: ({ value }) => {
                            const parsed = Number.parseInt(value, 10);

                            return Number.isFinite(parsed) ? opts.onChangeReferenceFontWeight(parsed) : undefined;
                          },
                        },
                      }),
                    ),
                    InlineSliderRow(h, {
                      id: "cs-reference-font-size",
                      label: "Size",
                      value: config.reference_font_size,
                      defaultValue: DEFAULT_CONTACT_SHEET_CONFIG.reference_font_size,
                      min: 12,
                      max: 64,
                      step: 1,
                      unit: "pt",
                      formatInput: (v) => String(Math.round(v)),
                      disabled: readOnly,
                      onInput: opts.onChangeReferenceFontSize,
                      onTextInput: (raw) =>
                        opts.onChangeReferenceFontSize(parseClampedInt(raw, config.reference_font_size, 12, 64)),
                    }),
                  )
              : null,
          ),
        ),
        h.section.class("flex flex-col gap-3 px-4 py-3.5").children(
          SectionHeading(
            h,
            "Sponsors",
            h.a
              .attr("href", opts.sponsorsHref)
              .class("text-[11px] font-medium text-muted-foreground no-underline hover:text-foreground")
              .children("Manage"),
          ),
          StudioSegmentedControl(h, {
            key: "cs-sponsor-placement",
            "aria-label": "Sponsor placement",
            value: config.sponsor_placement,
            disabled: readOnly,
            compact: true,
            options: [
              { value: "none", label: "Off" },
              { value: "footer", label: "Footer" },
              { value: "cell", label: "Grid cell" },
            ],
            onChange: opts.onChangeSponsorPlacement,
          }),
          config.sponsor_placement === "cell"
            ? h.div
                .key("cs-sponsor-cell-pos")
                .attr("data-slot", "cs-reveal")
                .class("flex items-center justify-between gap-2.5")
                .children(
                  h.span.class("w-14 shrink-0 text-xs text-muted-foreground").children("Cell"),
                  h.div.class("min-w-0 flex-1").children(
                    CompactSelect(h, {
                      key: "cs-sponsor-cell-select",
                      props: {
                        options: SPONSOR_CELL_POSITION_OPTIONS,
                        value: config.sponsor_cell_position,
                        disabled: readOnly,
                        ariaLabel: "Sponsor cell position",
                        contentClass: "min-w-40",
                      },
                      onEmit: {
                        Changed: ({ value }) => {
                          if (
                            value === "bottom-right" ||
                            value === "bottom-left" ||
                            value === "top-right" ||
                            value === "top-left" ||
                            value === "center"
                          ) {
                            return opts.onChangeSponsorCellPosition(value);
                          }

                          return undefined;
                        },
                      },
                    }),
                  ),
                )
            : null,
          h.p
            .class("text-[11px] leading-snug text-muted-foreground")
            .children(
              opts.sponsorCount > 0
                ? `${opts.sponsorCount} ${opts.sponsorCount === 1 ? "sponsor" : "sponsors"} enabled for contact sheets.`
                : "No sponsors with logos are enabled for contact sheets yet.",
            ),
        ),
      ),
      h.div.class("flex shrink-0 flex-col gap-2.5 border-t border-border/75 bg-sheet px-4 py-3.5").children(
        summary !== null
          ? h.div.class("flex flex-col gap-1.5").children(
              h.div
                .class("flex items-baseline justify-between gap-2 text-[11px]")
                .children(
                  h.span.class("font-medium text-foreground").children("Generated PDFs"),
                  h.span
                    .class("font-mono text-[10.5px] text-muted-foreground tabular-nums")
                    .children(
                      totalEligible === 0
                        ? "No submissions yet"
                        : `${currentReady} / ${totalEligible} current${inFlight > 0 ? ` · ${inFlight} rendering` : ""}${stale > 0 ? ` · ${stale} outdated` : ""}${failed > 0 ? ` · ${failed} failed` : ""}`,
                    ),
                ),
              totalEligible > 0
                ? h.ol
                    .attr("aria-label", "Contact sheet generation progress")
                    .class("flex items-center gap-1")
                    .children(
                      ...Array.from({ length: segmentCount }, (_, index) =>
                        h.li
                          .key(String(index))
                          .class(
                            `h-1 flex-1 rounded-full ${
                              index < filledSegments
                                ? allCurrentReady
                                  ? "bg-leaf"
                                  : "bg-foreground"
                                : "bg-foreground/12"
                            }`,
                          ),
                      ),
                    )
                : null,
            )
          : null,
        canWrite
          ? h.div.class("flex flex-col gap-2").children(
              stale > 0 && !opts.dirty
                ? UiButton(h, {
                    variant: "outline",
                    class: "h-8 w-full text-xs",
                    disabled: opts.generating || inFlight > 0,
                    onClick: opts.onUpdateStale,
                    children: `Update ${stale} outdated`,
                  })
                : null,
              failed > 0
                ? UiButton(h, {
                    variant: "outline",
                    class: "h-8 w-full text-xs",
                    disabled: opts.generating || inFlight > 0,
                    onClick: opts.onRetryFailed,
                    children: `Retry ${failed} failed`,
                  })
                : null,
              totalEligible > 0
                ? opts.dirty
                  ? h.div.class("grid grid-cols-[auto_1fr] gap-2").children(
                      UiButton(h, {
                        variant: "outline",
                        class: "h-8.5 px-3 text-xs",
                        pending: opts.saving,
                        disabled: opts.generating,
                        onClick: opts.onSave,
                        children: opts.saving ? "Saving…" : "Save",
                      }),
                      UiButton(h, {
                        variant: "solid",
                        class: "h-8.5 w-full text-xs",
                        pending: opts.saving || opts.generating,
                        disabled: inFlight > 0,
                        onClick: opts.onGenerateAll,
                        children: opts.saving
                          ? "Saving…"
                          : opts.generating
                            ? "Queuing…"
                            : inFlight > 0
                              ? `Rendering ${inFlight}…`
                              : `Save & generate (${totalEligible})`,
                      }),
                    )
                  : UiButton(h, {
                      variant: "solid",
                      class: "h-8.5 w-full text-xs",
                      pending: opts.generating,
                      disabled: inFlight > 0,
                      onClick: opts.onGenerateAll,
                      children: opts.generating
                        ? "Queuing…"
                        : inFlight > 0
                          ? `Rendering ${inFlight}…`
                          : ready > 0
                            ? `Regenerate all (${totalEligible})`
                            : `Generate all (${totalEligible})`,
                    })
                : UiButton(h, {
                    variant: opts.dirty ? "solid" : "outline",
                    class: "h-8.5 w-full text-xs",
                    pending: opts.saving,
                    disabled: !opts.dirty,
                    onClick: opts.onSave,
                    children: opts.saving ? "Saving…" : opts.dirty ? "Save style" : "Style saved",
                  }),
            )
          : null,
      ),
    );
};
