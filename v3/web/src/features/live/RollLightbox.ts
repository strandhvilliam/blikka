import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { Dialog } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { IconChevronLeft, IconChevronRight, IconInfoCircle, IconTrash, IconX } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { padEntry, progressSegments } from "./BallotView.logic.ts";
import {
  BindLightboxFileUrl,
  RollLightboxStageMount,
  SLIDE_GAP_PX,
  StageOutputSchema,
} from "./roll/RollLightboxStageMount.ts";

const RollLightboxExifSchema = Schema.Struct({
  camera: Schema.String,
  lens: Schema.String,
  focal: Schema.String,
  aperture: Schema.String,
  shutter: Schema.String,
  iso: Schema.String,
  capturedTime: Schema.String,
  capturedFull: Schema.String,
  dimensions: Schema.String,
  size: Schema.String,
  filename: Schema.String,
});

export type RollLightboxExif = typeof RollLightboxExifSchema.Type;

const RollLightboxEntrySchema = Schema.Struct({
  topicId: Schema.String,
  topicNumber: Schema.Number,
  topicName: Schema.String,
  photoId: Schema.String,
  file: Schema.instanceOf(File),
  exif: RollLightboxExifSchema,
  removable: Schema.Boolean,
});

export type RollLightboxEntry = typeof RollLightboxEntrySchema.Type;

const RollLightboxBgRef = Html.ref("RollLightboxBg", "div");
const RollLightboxChromeRef = Html.ref("RollLightboxChrome", "div");

const darkRaisedDanger =
  "[--button-bg:#3c1816] [--button-bg-active:#2e1210] [--button-border:#6a2c27] [--button-border-hover:#823630] [--button-fg:#ffb4aa] [--button-fg-hover:#ffd0ca] [--button-image:linear-gradient(#4d201d,#361513)] [--button-image-active:linear-gradient(#3d1917,#2a100e)] [--button-shadow:inset_0_0_1px_1px_rgb(255_180_170/0.12),0_1px_2px_rgb(0_0_0/0.45),0_2px_4px_rgb(0_0_0/0.25)] [--button-shadow-active:inset_0_0_1px_1px_rgb(255_180_170/0.07),inset_0_1px_2px_rgb(0_0_0/0.45)]";

const RollLightboxMessage = UiSchema.TaggedEnum({
  ResetState: {},
  StageEvent: { event: StageOutputSchema },
  RequestedAnimatedStep: { delta: Schema.Literals([-1, 1]) },
  JumpedToTopic: { topicId: Schema.String },
  ToggledExif: {},
  RequestedClose: {},
  RequestedClear: { topicId: Schema.String },
});

export const RollLightboxEvents = UiSchema.TaggedEnum({
  SelectedTopic: { topicId: Schema.String },
  Closed: {},
  ClearedTopic: { topicId: Schema.String },
});

export const RollLightbox = Html.component({
  name: "RollLightbox",
  props: Schema.Struct({
    entries: Schema.Array(RollLightboxEntrySchema),
    inspectingId: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    chromeVisible: Schema.Boolean,
    showExif: Schema.Boolean,
    stepSeq: Schema.Number,
    stepDir: Schema.Literals([-1, 0, 1]),
  }),
  message: RollLightboxMessage,
  events: RollLightboxEvents,
}).make({
  init: () => ({
    chromeVisible: true,
    showExif: false,
    stepSeq: 0,
    stepDir: 0,
  }),
  onPropsChange: (props, previous) => {
    if (props.inspectingId === null && previous.inspectingId !== null) {
      return RollLightboxMessage.ResetState();
    }

    return undefined;
  },
  subscriptions: ({ props }) => {
    if (props.inspectingId === null) {
      return [];
    }

    const currentIndex = props.entries.findIndex((entry) => entry.topicId === props.inspectingId);

    if (currentIndex < 0) {
      return [];
    }

    const prev = currentIndex > 0 ? (props.entries[currentIndex - 1] ?? null) : null;
    const next = currentIndex < props.entries.length - 1 ? (props.entries[currentIndex + 1] ?? null) : null;
    const shortcuts: Array<HtmlKeyboard.Shortcut<typeof RollLightboxMessage.Type>> = [];

    // Keyboard navigation jumps immediately (no slide delay on high-frequency arrow presses).
    if (prev) {
      shortcuts.push({
        key: "ArrowLeft",
        message: RollLightboxMessage.JumpedToTopic({ topicId: prev.topicId }),
        whileModal: true,
      });
    }

    if (next) {
      shortcuts.push({
        key: "ArrowRight",
        message: RollLightboxMessage.JumpedToTopic({ topicId: next.topicId }),
        whileModal: true,
      });
    }

    return shortcuts.length > 0 ? [HtmlSubscription.shortcuts(shortcuts)] : [];
  },
  update: {
    ResetState: ($) => $.evolve({ chromeVisible: true, showExif: false, stepDir: 0 }),
    StageEvent: ($, { event }) => {
      if (event.kind === "tap") {
        if ($.model.showExif) {
          return $.evolve({ showExif: false });
        }

        return $.evolve({ chromeVisible: !$.model.chromeVisible });
      }

      if (event.kind === "close") {
        return $.evolve({ chromeVisible: true, showExif: false, stepDir: 0 }).emit(RollLightboxEvents.Closed());
      }

      const currentIndex = $.props.inspectingId
        ? $.props.entries.findIndex((entry) => entry.topicId === $.props.inspectingId)
        : -1;

      const target = currentIndex >= 0 ? $.props.entries[currentIndex + event.delta] : undefined;

      return target ? $.emit(RollLightboxEvents.SelectedTopic({ topicId: target.topicId })) : $.model;
    },
    RequestedAnimatedStep: ($, { delta }) => $.evolve({ stepSeq: $.model.stepSeq + 1, stepDir: delta }),
    JumpedToTopic: ($, { topicId }) => $.emit(RollLightboxEvents.SelectedTopic({ topicId })),
    ToggledExif: ($) => $.evolve({ showExif: !$.model.showExif, chromeVisible: true }),
    RequestedClose: ($) =>
      $.evolve({ chromeVisible: true, showExif: false, stepDir: 0 }).emit(RollLightboxEvents.Closed()),
    RequestedClear: ($, { topicId }) => $.emit(RollLightboxEvents.ClearedTopic({ topicId })),
  },
  view: (h, model) => {
    const { entries, inspectingId } = h.props;
    const currentIndex = inspectingId ? entries.findIndex((entry) => entry.topicId === inspectingId) : -1;
    const current = currentIndex >= 0 ? (entries[currentIndex] ?? null) : null;
    const prev = currentIndex > 0 ? (entries[currentIndex - 1] ?? null) : null;
    const next = currentIndex >= 0 && currentIndex < entries.length - 1 ? (entries[currentIndex + 1] ?? null) : null;
    const hasPrev = prev !== null;
    const hasNext = next !== null;
    const chromeShown = model.chromeVisible || model.showExif;
    const segments = progressSegments(currentIndex >= 0 ? currentIndex + 1 : 0, entries.length, 24);

    const slots: Array<{ readonly entry: RollLightboxEntry; readonly offset: -1 | 0 | 1 }> = [];

    if (prev) {
      slots.push({ entry: prev, offset: -1 });
    }

    if (current) {
      slots.push({ entry: current, offset: 0 });
    }

    if (next) {
      slots.push({ entry: next, offset: 1 });
    }

    let exifDrawer = current
      ? h.div
          .attr("data-roll-lightbox-interactive", "")
          .class(
            `grid transition-[grid-template-rows] duration-220 ease-(--ease-snappy) motion-reduce:transition-none ${
              model.showExif ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`,
          )
      : null;

    if (exifDrawer && !model.showExif) {
      exifDrawer = exifDrawer.attr("aria-hidden", "true").attr("inert", "");
    }

    return Dialog(h, {
      key: "roll-lightbox",
      props: { open: current !== null },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => RollLightboxMessage.RequestedClose(),
        Settled: () => undefined,
      },
      view: (dialog) =>
        h.div.style({ display: "contents" }).children(
          dialog.portal(h.div)?.children(
            dialog.backdrop(h.div.attr("data-slot", "dialog-backdrop").class("fixed inset-0 z-50 bg-transparent!")),
            dialog
              .popup(
                h.div
                  .attr("data-slot", "dialog-content")
                  .style({ colorScheme: "dark" })
                  .class(
                    "fixed! inset-0! z-50 m-0! flex h-dvh! max-h-none! w-screen! max-w-none! translate-0! flex-col overflow-hidden rounded-none! border-0! bg-transparent! p-0! text-white shadow-none! transition-[opacity,scale]! duration-180! ease-(--ease-snappy)! [--ui-foreground:#f3f0e8] [--ui-ring-border:#f3f0e8] data-[ending-style]:opacity-0! data-[starting-style]:opacity-0! motion-safe:data-[ending-style]:scale-[0.98]! motion-safe:data-[starting-style]:scale-[0.98]! motion-reduce:scale-100!",
                  ),
              )
              .children(
                h.div
                  .ref(RollLightboxBgRef)
                  .attr("data-roll-lightbox-bg", "")
                  .attr("aria-hidden", "true")
                  .class("pointer-events-none absolute inset-0 bg-zinc-950"),
                current
                  ? [
                      h.section
                        .attr("aria-label", current.topicName)
                        .class("relative h-full w-full touch-none overflow-hidden select-none")
                        .onMount(
                          RollLightboxStageMount({
                            activeIndex: currentIndex,
                            count: entries.length,
                            stepSeq: model.stepSeq,
                            stepDir: model.stepDir,
                            bgRef: RollLightboxBgRef,
                            chromeRef: RollLightboxChromeRef,
                          }).pipe(Mount.map((event) => RollLightboxMessage.StageEvent({ event }))),
                        )
                        .children(
                          h.div.class("relative h-full w-full will-change-transform").children(
                            ...slots.map(({ entry, offset }) => {
                              let slide = h.div
                                .key(entry.photoId)
                                .style({
                                  transform: `translate3d(calc(${offset * 100}% + ${offset * SLIDE_GAP_PX}px), 0px, 0)`,
                                })
                                .class("absolute inset-0 flex h-full w-full items-center justify-center");

                              if (offset !== 0) {
                                slide = slide.attr("aria-hidden", "true");
                              }

                              return slide.children(
                                h.img
                                  .key(`img-${entry.photoId}`)
                                  .attrs({ alt: entry.topicName, draggable: "false", decoding: "async" })
                                  .class("pointer-events-none h-full w-full object-contain select-none")
                                  .onMount(BindLightboxFileUrl({ file: entry.file })),
                              );
                            }),
                          ),
                        ),
                      h.div
                        .ref(RollLightboxChromeRef)
                        .attr("data-roll-lightbox-chrome", "")
                        .class(
                          `pointer-events-none absolute inset-0 z-20 transition-opacity duration-180 ease-(--ease-snappy) ${
                            chromeShown ? "opacity-100" : "opacity-0"
                          }`,
                        )
                        .children(
                          h.div.class(
                            "absolute inset-x-0 top-0 h-28 bg-linear-to-b from-black/80 via-black/40 to-transparent",
                          ),
                          h.div.class(
                            "absolute inset-x-0 bottom-0 h-44 bg-linear-to-t from-black/85 via-black/45 to-transparent",
                          ),
                          segments.count > 1
                            ? h.div
                                .class("absolute inset-x-0 top-0 px-3 pt-[max(env(safe-area-inset-top),8px)]")
                                .children(
                                  h.div
                                    .attr("role", "progressbar")
                                    .attr("data-slot", "progress")
                                    .attr("aria-valuemin", "0")
                                    .attr("aria-valuemax", String(entries.length))
                                    .attr("aria-valuenow", String(currentIndex + 1))
                                    .class(`flex w-full ${segments.count > 18 ? "gap-0.5" : "gap-1"}`)
                                    .children(
                                      ...Array.from({ length: segments.count }, (_, index) => {
                                        let fill = h.span.class(
                                          "block size-full origin-left scale-x-0 rounded-full bg-white/90 transition-transform duration-200 ease-(--ease-snappy) data-done:scale-x-100 rtl:origin-right motion-reduce:scale-x-100 motion-reduce:opacity-0 motion-reduce:transition-opacity motion-reduce:data-done:opacity-100",
                                        );

                                        if (index < segments.filled) {
                                          fill = fill.attr("data-done", "");
                                        }

                                        return h.span
                                          .key(String(index))
                                          .attr("aria-hidden", "true")
                                          .class("h-1 flex-1 overflow-hidden rounded-full bg-white/18")
                                          .children(fill);
                                      }),
                                    ),
                                )
                            : null,
                          h.header
                            .class(
                              "absolute inset-x-0 top-0 flex items-center justify-between gap-3 px-3 pt-[max(calc(env(safe-area-inset-top)+18px),20px)]",
                            )
                            .children(
                              h.div
                                .class("flex min-w-0 items-baseline gap-2 ps-1")
                                .children(
                                  h.span
                                    .class("shrink-0 font-mono text-xs text-white/60 tabular-nums")
                                    .children(padEntry(current.topicNumber)),
                                  dialog
                                    .title(
                                      h.h2
                                        .attr("data-slot", "dialog-title")
                                        .class("truncate text-sm font-medium text-white"),
                                    )
                                    .children(current.topicName),
                                  entries.length > 1
                                    ? [
                                        h.span.attr("aria-hidden", "true").class("text-white/30").children("·"),
                                        h.span
                                          .class("shrink-0 font-mono text-xs text-white/55 tabular-nums")
                                          .children(`${padEntry(currentIndex + 1)}/${padEntry(entries.length)}`),
                                      ]
                                    : null,
                                ),
                              dialog
                                .close(
                                  h.button
                                    .attr("data-slot", "dialog-close")
                                    .attr("data-variant", "raised")
                                    .attr("aria-label", m.live_close())
                                    .class(
                                      "pointer-events-auto size-10 shrink-0 before:absolute before:-inset-1 before:content-['']",
                                    ),
                                )
                                .children(IconX(h, { size: 18 })),
                            ),
                          entries.length > 1
                            ? h.div
                                .class(
                                  "absolute inset-x-4 top-1/2 hidden -translate-y-1/2 items-center justify-between sm:flex",
                                )
                                .children(
                                  UiButton(h, {
                                    variant: "raised",
                                    disabled: !hasPrev,
                                    "aria-label": m.live_roll_prev_photo(),
                                    class:
                                      "pointer-events-auto size-11 shrink-0 disabled:pointer-events-none disabled:opacity-25",
                                    onClick: RollLightboxMessage.RequestedAnimatedStep({ delta: -1 }),
                                    children: IconChevronLeft(h, { size: 22 }),
                                  }),
                                  UiButton(h, {
                                    variant: "raised",
                                    disabled: !hasNext,
                                    "aria-label": m.live_roll_next_photo(),
                                    class:
                                      "pointer-events-auto size-11 shrink-0 disabled:pointer-events-none disabled:opacity-25",
                                    onClick: RollLightboxMessage.RequestedAnimatedStep({ delta: 1 }),
                                    children: IconChevronRight(h, { size: 22 }),
                                  }),
                                )
                            : null,
                          h.footer
                            .class(
                              "absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-md flex-col gap-2.5 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]",
                            )
                            .children(
                              exifDrawer
                                ? exifDrawer.children(
                                    h.div
                                      .class("min-h-0 overflow-hidden")
                                      .children(
                                        h.div
                                          .class(
                                            `pointer-events-auto rounded-2xl border border-white/12 bg-black/75 p-4 backdrop-blur-xl transition-opacity ease-(--ease-snappy) motion-reduce:transition-none ${
                                              model.showExif ? "opacity-100 duration-180" : "opacity-0 duration-120"
                                            }`,
                                          )
                                          .children(ExifGrid(h, { exif: current.exif, dark: true })),
                                      ),
                                  )
                                : null,
                              h.div.class("pointer-events-auto flex items-center justify-between gap-2").children(
                                UiButton(h, {
                                  variant: "raised",
                                  "aria-expanded": model.showExif,
                                  class: `h-10 px-4 text-sm before:absolute before:-inset-1 before:content-[''] ${
                                    model.showExif ? "[color-scheme:light] [--ui-foreground:#151515]" : ""
                                  }`,
                                  onClick: RollLightboxMessage.ToggledExif(),
                                  children: [IconInfoCircle(h, { size: 16 }), m.live_roll_exif()],
                                }),
                                h.span
                                  .class(
                                    "hidden min-w-0 truncate font-mono text-[0.6875rem] text-white/65 tabular-nums min-[390px]:inline",
                                  )
                                  .children(current.exif.capturedTime),
                                current.removable
                                  ? UiButton(h, {
                                      variant: "raised",
                                      class: `h-10 px-4 text-sm before:absolute before:-inset-1 before:content-[''] ${darkRaisedDanger}`,
                                      onClick: RollLightboxMessage.RequestedClear({ topicId: current.topicId }),
                                      children: [IconTrash(h, { size: 15 }), m.live_roll_remove()],
                                    })
                                  : null,
                              ),
                            ),
                        ),
                    ]
                  : null,
              ),
          ),
        ),
    });
  },
});

export const ExifGrid = <M>(
  h: Html.H<M>,
  opts: { readonly exif: RollLightboxExif; readonly dark?: boolean | undefined },
) => {
  const { exif, dark = false } = opts;

  const rows: ReadonlyArray<readonly [string, string]> = [
    [m.live_roll_exif_camera(), exif.camera],
    [m.live_roll_exif_lens(), exif.lens],
    [m.live_roll_exif_focal(), exif.focal],
    [m.live_roll_exif_aperture(), exif.aperture],
    [m.live_roll_exif_shutter(), exif.shutter],
    [m.live_roll_exif_iso(), exif.iso],
    [m.live_roll_exif_captured(), exif.capturedFull],
    [m.live_roll_exif_resolution(), exif.dimensions],
    [m.live_roll_exif_size(), exif.size],
    [m.live_roll_exif_file(), exif.filename],
  ];

  return h.dl.class(`grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs ${dark ? "text-white" : ""}`).children(
    ...rows.map(([label, value]) =>
      h.div
        .key(label)
        .class("min-w-0")
        .children(
          h.dt.class(dark ? "text-white/55" : "text-muted-foreground").children(label),
          h.dd.class("truncate font-mono font-medium tabular-nums").children(value),
        ),
    ),
  );
};
