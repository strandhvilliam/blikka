import {
  type ComputedContactSheetLayout,
  type ContactSheetConfig,
  type ContactSheetCropAnchor,
  type ContactSheetHorizontalAlign,
  type ContactSheetVerticalAlign,
  PAPER_PALETTES,
} from "@blikka/photos/contactSheet";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import type { CompetitionContactSheetsSummary, ContactSheet } from "@/api/contactSheets.ts";
import { IconArrowUpRight, IconChevronLeft, IconChevronRight, IconDownload } from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { plural } from "@/lib/format.ts";
import type { PreviewFrame } from "./samplePhotos.ts";

export const SAMPLE_PREVIEW_VALUE = "__sample__";

export type PreviewSourceOption = {
  readonly value: string;
  readonly label: string;
  readonly meta?: string | undefined;
};

const SourceSelectMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  Picked: { value: Schema.NullOr(Schema.String) },
});

export const SourceSelectEvents = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
});

const PreviewSourceSelect = Html.component({
  name: "PreviewSourceSelect",
  props: Schema.Struct({
    options: trustedJson<ReadonlyArray<PreviewSourceOption>>(),
    value: Schema.String,
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: SourceSelectMessage,
  events: SourceSelectEvents,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    Picked: ($, { value }) =>
      $.evolve({ open: false }).emit(SourceSelectEvents.Changed({ value: value ?? SAMPLE_PREVIEW_VALUE })),
  },
  view: (h, model) => {
    const { options, value } = h.props;
    const selectItems = options.map((option) => ({ value: option.value, label: option.label }));

    return Select(h, {
      key: "contact-sheet-preview-source",
      props: {
        open: model.open,
        sideOffset: 6,
        items: selectItems,
        value,
      },
      onEmit: {
        RequestedOpen: () => SourceSelectMessage.SetOpen({ open: true }),
        RequestedClose: () => SourceSelectMessage.SetOpen({ open: false }),
        Picked: ({ value: next }) => {
          const picked = Array.isArray(next) ? (next[0] ?? null) : next;

          return SourceSelectMessage.Picked({ value: picked });
        },
        Settled: () => undefined,
      },
      view: (select) =>
        h.div.style({ display: "contents" }).children(
          select
            .trigger(
              h.button
                .attr("data-slot", "select-trigger")
                .attr("aria-label", "Preview source")
                .class("h-8 w-auto min-w-48 max-w-72 text-xs"),
            )
            .children(select.value(h.span.attr("data-slot", "select-value").class("truncate"))),
          select.mounted
            ? select
                .positioner(
                  h.div.style({
                    margin: "0",
                    border: "0",
                    padding: "0",
                    background: "transparent",
                    overflow: "visible",
                  }),
                )
                .children(
                  select.popup(h.div.attr("data-slot", "select-content").class("max-h-80 min-w-64")).children(
                    ...options.map((option) =>
                      select.item({ element: h.div.attr("data-slot", "select-item"), value: option.value }).children(
                        select
                          .itemText(h.div.class("flex-1 min-w-0"))
                          .children(
                            h.span
                              .class("flex w-full items-baseline justify-between gap-4")
                              .children(
                                h.span.class("truncate").children(option.label),
                                option.meta
                                  ? h.span
                                      .class("shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums")
                                      .children(option.meta)
                                  : null,
                              ),
                          ),
                        select.itemIndicator({
                          element: h.span.attr("data-slot", "select-item-indicator"),
                          value: option.value,
                        }),
                      ),
                    ),
                  ),
                )
            : null,
        ),
    });
  },
});

const pct = (value: number, total: number): string => `${((value / total) * 100).toFixed(4)}%`;

const cqw = (px: number, sheetWidth: number): string => `calc(${(px / sheetWidth).toFixed(6)} * 100cqw)`;

const cropAnchorClass = (anchor: ContactSheetCropAnchor): string =>
  Match.value(anchor).pipe(
    Match.when("top", () => "object-top"),
    Match.when("bottom", () => "object-bottom"),
    Match.orElse(() => "object-center"),
  );

const flexAlignX = (align: ContactSheetHorizontalAlign): string =>
  Match.value(align).pipe(
    Match.when("left", () => "flex-start"),
    Match.when("right", () => "flex-end"),
    Match.orElse(() => "center"),
  );

const flexAlignY = (align: ContactSheetVerticalAlign): string =>
  Match.value(align).pipe(
    Match.when("top", () => "flex-start"),
    Match.when("bottom", () => "flex-end"),
    Match.orElse(() => "center"),
  );

export type ContactSheetCanvasOptions<M> = {
  readonly config: ContactSheetConfig;
  readonly layout: ComputedContactSheetLayout;
  readonly presetLabel: string;
  readonly frames: ReadonlyArray<PreviewFrame>;
  readonly sponsors: CompetitionContactSheetsSummary["sponsors"];
  readonly reference: string;
  readonly pageIndex: number;
  readonly previewSourceValue: string;
  readonly previewOptions: ReadonlyArray<PreviewSourceOption>;
  readonly previewLoading: boolean;
  readonly selectedParticipantHref: string | null;
  readonly selectedParticipantSheet: ContactSheet | null;
  readonly currentSavedHash: string;
  readonly canWrite: boolean;
  readonly generatingParticipant: boolean;
  readonly downloadingSheet: boolean;
  readonly onSelectPreviewSource: (value: string) => M;
  readonly onChangePage: (pageIndex: number) => M;
  readonly onGenerateParticipant: M;
  readonly onDownloadSheet: (sheetId: string) => M;
};

export const ContactSheetCanvas = <M>(h: Html.H<M>, opts: ContactSheetCanvasOptions<M>) => {
  const { config, layout, frames, sponsors, reference } = opts;
  const palette = PAPER_PALETTES[config.paper];
  const pageCount = Math.max(1, layout.pages.length);
  const clampedPage = Math.max(0, Math.min(pageCount - 1, opts.pageIndex));

  const activePage = layout.pages[clampedPage] ?? {
    cells: [],
    footnotes: [],
    sponsorCell: null,
    sponsorFooter: null,
  };

  const sheetRatio = layout.sheetWidth / Math.max(1, layout.sheetHeight);
  const sheet = opts.selectedParticipantSheet;
  const sheetIsStale = sheet !== null && sheet.status === "ready" && sheet.config_hash !== opts.currentSavedHash;
  const sheetBusy = sheet !== null && (sheet.status === "pending" || sheet.status === "rendering");
  const isParticipantPreview = opts.previewSourceValue !== SAMPLE_PREVIEW_VALUE;
  const labelFontFamily = config.label_font_family === "mono" ? "var(--font-mono)" : "var(--font-sans)";
  const referenceFontFamily = config.reference_font_family === "mono" ? "var(--font-mono)" : "var(--font-sans)";
  const labelFontWeight = String(config.label_font_weight);
  const referenceFontWeight = String(config.reference_font_weight);

  return h.section
    .attr("aria-label", "Contact sheet preview")
    .class(
      "flex min-h-0 min-w-0 flex-1 flex-col bg-sheet lg:overflow-hidden lg:rounded-2xl lg:shadow-(--dashboard-sheet-shadow) lg:[corner-shape:squircle]",
    )
    .children(
      h.header
        .class(
          "flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/75 bg-sheet px-4 py-2.5 md:px-6",
        )
        .children(
          h.div.class("flex min-w-0 flex-wrap items-center gap-2.5").children(
            h.h1
              .class("truncate text-[15px] leading-6 font-semibold tracking-[-0.02em] text-foreground")
              .children("Contact sheets"),
            h.span.attr("aria-hidden", "true").class("h-4 w-px bg-border max-sm:hidden"),
            h.div.class("flex min-w-0 items-center gap-2").children(
              PreviewSourceSelect(h, {
                key: "preview-source-select",
                props: {
                  options: opts.previewOptions,
                  value: opts.previewSourceValue,
                },
                onEmit: {
                  Changed: ({ value }) => opts.onSelectPreviewSource(value),
                },
              }),
              opts.previewLoading ? h.span.class("text-xs text-muted-foreground").children("Loading…") : null,
            ),
          ),
          isParticipantPreview
            ? h.div.class("flex flex-wrap items-center gap-1.5").children(
                sheetBusy
                  ? StatusPill(h, { tone: "live", children: sheet?.status === "rendering" ? "Rendering" : "Queued" })
                  : sheetIsStale
                    ? StatusPill(h, { tone: "upcoming", children: "Outdated" })
                    : sheet?.status === "failed"
                      ? StatusPill(h, { tone: "failure", children: "Failed" })
                      : null,
                sheet?.status === "ready"
                  ? UiButton(h, {
                      variant: "outline",
                      class: "h-8 bg-card px-2.5 text-xs",
                      disabled: opts.downloadingSheet,
                      onClick: opts.onDownloadSheet(sheet.id),
                      children: [IconDownload(h, { size: 14 }), opts.downloadingSheet ? "Preparing…" : "Download PDF"],
                    })
                  : null,
                opts.canWrite
                  ? UiButton(h, {
                      variant: "ghost",
                      class: "h-8 px-2.5 text-xs",
                      disabled: opts.generatingParticipant || sheetBusy,
                      onClick: opts.onGenerateParticipant,
                      children: opts.generatingParticipant ? "Queuing…" : sheet === null ? "Render PDF" : "Re-render",
                    })
                  : null,
                opts.selectedParticipantHref
                  ? h.a
                      .attr("href", opts.selectedParticipantHref)
                      .class(
                        "inline-flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-muted-foreground no-underline transition-colors hover:bg-card/80 hover:text-foreground",
                      )
                      .children("Participant", IconArrowUpRight(h, { size: 13 }))
                  : null,
              )
            : h.span
                .class("text-[11px] font-medium text-muted-foreground max-md:hidden")
                .children("Live 1:1 print preview"),
        ),
      h.div
        .class(
          "flex min-h-[22rem] min-w-0 flex-1 items-center justify-center overflow-auto bg-page/40 px-5 py-4 md:px-8 md:py-6",
        )
        .children(
          h.div
            .attr("data-contact-sheet-paper", config.paper)
            .class(
              "relative w-full shrink-0 select-none overflow-hidden shadow-[0_18px_48px_rgb(0_0_0/0.14),0_2px_8px_rgb(0_0_0/0.07)] ring-1 ring-foreground/12",
            )
            .style({
              aspectRatio: `${layout.sheetWidth} / ${layout.sheetHeight}`,
              maxWidth: `min(100%, calc((100svh - 11.5rem) * ${sheetRatio.toFixed(4)}))`,
              containerType: "inline-size",
              backgroundColor: palette.fill,
            })
            .children(
              h.div
                .key(`page-${opts.previewSourceValue}-${clampedPage}`)
                .attr("data-slot", "cs-page-layer")
                .children(
                  ...activePage.cells.flatMap((cell) => {
                    const frame = frames[cell.frameIndex];
                    const frameRadius = cqw(config.corner_radius, layout.sheetWidth);

                    const innerRadiusPx =
                      config.fit_mode === "mat"
                        ? Math.max(0, config.corner_radius - Math.round(cell.matPadding * 0.35))
                        : config.corner_radius;

                    const innerRadius = cqw(innerRadiusPx, layout.sheetWidth);
                    const nodes = [];

                    if (config.fit_mode === "mat") {
                      nodes.push(
                        h.div
                          .key(`mat-${cell.frameIndex}`)
                          .attr("data-slot", "cs-mat")
                          .style({
                            position: "absolute",
                            left: pct(cell.frameRect.x, layout.sheetWidth),
                            top: pct(cell.frameRect.y, layout.sheetHeight),
                            width: pct(cell.frameRect.w, layout.sheetWidth),
                            height: pct(cell.frameRect.h, layout.sheetHeight),
                            backgroundColor: palette.mat,
                            border: `1px solid ${palette.matBorder}`,
                            borderRadius: frameRadius,
                            boxSizing: "border-box",
                          }),
                      );
                    }

                    nodes.push(
                      h.div
                        .key(`img-${cell.frameIndex}`)
                        .style({
                          position: "absolute",
                          left: pct(cell.imageBox.x, layout.sheetWidth),
                          top: pct(cell.imageBox.y, layout.sheetHeight),
                          width: pct(cell.imageBox.w, layout.sheetWidth),
                          height: pct(cell.imageBox.h, layout.sheetHeight),
                          borderRadius: innerRadius,
                          overflow: "hidden",
                          display: "flex",
                          alignItems: config.fit_mode === "fill" ? "center" : flexAlignY(config.fit_align_y),
                          justifyContent: config.fit_mode === "fill" ? "center" : flexAlignX(config.fit_align_x),
                        })
                        .children(
                          frame?.photoUrl
                            ? h.img
                                .attr("src", frame.photoUrl)
                                .attr("alt", cell.label ?? `Photo ${cell.position}`)
                                .attr("draggable", "false")
                                .style(config.fit_mode === "fill" ? {} : { borderRadius: innerRadius })
                                .class(
                                  config.fit_mode === "fill"
                                    ? `h-full w-full object-cover ${cropAnchorClass(config.crop_anchor)}`
                                    : "max-h-full max-w-full object-contain",
                                )
                            : h.div
                                .class("flex h-full w-full items-center justify-center font-mono")
                                .style({
                                  backgroundColor: palette.mat,
                                  border: `1px dashed ${palette.matBorder}`,
                                  borderRadius: innerRadius,
                                  color: palette.mutedCaption,
                                  fontSize: cqw(layout.labelFontSize, layout.sheetWidth),
                                })
                                .children(String(cell.position)),
                        ),
                    );

                    if (cell.captionRect !== null && cell.label !== null) {
                      nodes.push(
                        h.div
                          .key(`cap-${cell.frameIndex}`)
                          .attr("data-slot", "cs-caption")
                          .style({
                            position: "absolute",
                            left: pct(cell.captionRect.x, layout.sheetWidth),
                            top: pct(cell.captionRect.y, layout.sheetHeight),
                            width: pct(cell.captionRect.w, layout.sheetWidth),
                            height: pct(cell.captionRect.h, layout.sheetHeight),
                            fontFamily: labelFontFamily,
                            fontSize: cqw(layout.labelFontSize, layout.sheetWidth),
                            fontWeight: labelFontWeight,
                            lineHeight: "1.25",
                            color: palette.caption,
                            textAlign: "left",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          })
                          .children(cell.label),
                      );
                    }

                    return nodes;
                  }),
                  activePage.sponsorCell !== null && sponsors.length > 0
                    ? (() => {
                        const cell = activePage.sponsorCell;
                        const cellCols = sponsors.length <= 1 ? 1 : sponsors.length <= 4 ? 2 : 3;
                        const padPx = Math.min(cell.w, cell.h) * 0.08;

                        return h.div
                          .key("sheet-sponsor-cell")
                          .attr("data-slot", "cs-sponsor-cell")
                          .style({
                            position: "absolute",
                            left: pct(cell.x, layout.sheetWidth),
                            top: pct(cell.y, layout.sheetHeight),
                            width: pct(cell.w, layout.sheetWidth),
                            height: pct(cell.h, layout.sheetHeight),
                            padding: cqw(padPx, layout.sheetWidth),
                            boxSizing: "border-box",
                            display: "grid",
                            gridTemplateColumns: `repeat(${cellCols}, minmax(0, 1fr))`,
                            gap: cqw(padPx * 0.65, layout.sheetWidth),
                            alignItems: "center",
                            justifyItems: "center",
                          })
                          .children(
                            ...sponsors.map((sponsor) => {
                              const useDark = palette.isDark && sponsor.dark_logo_url !== null;

                              const src = useDark
                                ? (sponsor.dark_logo_url ?? "")
                                : (sponsor.logo_url ?? sponsor.dark_logo_url ?? "");

                              const needsLightPlate = palette.isDark && sponsor.dark_logo_url === null;

                              return h.div
                                .key(`sc-${sponsor.id}`)
                                .class("flex h-full w-full items-center justify-center overflow-hidden")
                                .style(
                                  needsLightPlate
                                    ? {
                                        backgroundColor: "#f6f5f2",
                                        borderRadius: cqw(12, layout.sheetWidth),
                                        padding: `${cqw(8, layout.sheetWidth)} ${cqw(14, layout.sheetWidth)}`,
                                      }
                                    : {},
                                )
                                .children(
                                  h.img
                                    .attr("src", src)
                                    .attr("alt", sponsor.name)
                                    .attr("draggable", "false")
                                    .class("max-h-full max-w-full object-contain"),
                                );
                            }),
                          );
                      })()
                    : null,
                  activePage.sponsorFooter !== null && sponsors.length > 0
                    ? (() => {
                        const footer = activePage.sponsorFooter;
                        const gapPx = footer.h * 0.45;

                        const maxLogoW = Math.min(
                          footer.h * 3.4,
                          (footer.w - gapPx * Math.max(0, sponsors.length - 1)) / sponsors.length,
                        );

                        return h.div
                          .key("sheet-sponsor-footer")
                          .attr("data-slot", "cs-sponsor-footer")
                          .style({
                            position: "absolute",
                            left: pct(footer.x, layout.sheetWidth),
                            top: pct(footer.y, layout.sheetHeight),
                            width: pct(footer.w, layout.sheetWidth),
                            height: pct(footer.h, layout.sheetHeight),
                            display: "flex",
                            alignItems: "center",
                            gap: cqw(gapPx, layout.sheetWidth),
                          })
                          .children(
                            ...sponsors.map((sponsor) => {
                              const useDark = palette.isDark && sponsor.dark_logo_url !== null;

                              const src = useDark
                                ? (sponsor.dark_logo_url ?? "")
                                : (sponsor.logo_url ?? sponsor.dark_logo_url ?? "");

                              const needsLightPlate = palette.isDark && sponsor.dark_logo_url === null;

                              const footerItemStyle = needsLightPlate
                                ? {
                                    maxWidth: pct(maxLogoW, footer.w),
                                    backgroundColor: "#f6f5f2",
                                    borderRadius: cqw(10, layout.sheetWidth),
                                    padding: `${cqw(6, layout.sheetWidth)} ${cqw(12, layout.sheetWidth)}`,
                                  }
                                : { maxWidth: pct(maxLogoW, footer.w) };

                              return h.div
                                .key(`sf-${sponsor.id}`)
                                .class("flex h-[86%] shrink-0 items-center justify-center overflow-hidden")
                                .style(footerItemStyle)
                                .children(
                                  h.img
                                    .attr("src", src)
                                    .attr("alt", sponsor.name)
                                    .attr("draggable", "false")
                                    .class("max-h-full max-w-full object-contain"),
                                );
                            }),
                          );
                      })()
                    : null,
                  ...activePage.footnotes.map((footnote, index) =>
                    h.div
                      .key(`fn-${index}`)
                      .attr("data-slot", "cs-footnote")
                      .style({
                        position: "absolute",
                        left: pct(footnote.left, layout.sheetWidth),
                        top: pct(footnote.top, layout.sheetHeight),
                        fontFamily: labelFontFamily,
                        fontSize: cqw(layout.labelFontSize, layout.sheetWidth),
                        fontWeight: labelFontWeight,
                        lineHeight: "1.25",
                        color: palette.caption,
                        whiteSpace: "nowrap",
                      })
                      .children(footnote.text),
                  ),
                  config.show_reference && reference.trim() !== ""
                    ? h.div
                        .key("sheet-reference")
                        .attr("data-slot", "cs-reference")
                        .style({
                          position: "absolute",
                          right: pct(layout.referenceRightInset, layout.sheetWidth),
                          bottom: pct(layout.referenceBottomInset, layout.sheetHeight),
                          fontFamily: referenceFontFamily,
                          fontSize: cqw(layout.referenceFontSize, layout.sheetWidth),
                          fontWeight: referenceFontWeight,
                          lineHeight: "1",
                          color: palette.reference,
                          letterSpacing: "-0.01em",
                        })
                        .children(reference.trim())
                    : null,
                ),
            ),
        ),
      h.div.class("flex shrink-0 items-center justify-center bg-page/40 px-4 pt-0 pb-3.5").children(
        h.div
          .class(
            "inline-flex max-w-full flex-wrap items-center justify-center gap-2 rounded-full bg-card/90 px-3.5 py-1.5 shadow-(--pane-shadow) ring-1 ring-foreground/[0.07] backdrop-blur-md",
          )
          .children(
            h.p
              .class("font-mono text-[11px] text-muted-foreground tabular-nums")
              .children(
                `${opts.presetLabel} · ${layout.sheetWidth}×${layout.sheetHeight} · ${layout.cols}×${layout.rows} · ${plural(frames.length, "photo")} · 300 DPI`,
              ),
            pageCount > 1
              ? h.div.class("flex items-center gap-1").children(
                  h.span.attr("aria-hidden", "true").class("mx-0.5 h-3.5 w-px bg-border"),
                  h.nav
                    .attr("aria-label", "Contact sheet pages")
                    .class("inline-flex items-center gap-0.5")
                    .children(
                      UiButton(h, {
                        variant: "ghost",
                        class: "size-6 rounded-full p-0",
                        disabled: clampedPage <= 0,
                        "aria-label": "Previous page",
                        onClick: opts.onChangePage(clampedPage - 1),
                        children: IconChevronLeft(h, { size: 14 }),
                      }),
                      h.span
                        .class("px-1 font-mono text-[11px] text-foreground tabular-nums")
                        .children(`${clampedPage + 1} / ${pageCount}`),
                      UiButton(h, {
                        variant: "ghost",
                        class: "size-6 rounded-full p-0",
                        disabled: clampedPage >= pageCount - 1,
                        "aria-label": "Next page",
                        onClick: opts.onChangePage(clampedPage + 1),
                        children: IconChevronRight(h, { size: 14 }),
                      }),
                    ),
                )
              : null,
          ),
      ),
    );
};
