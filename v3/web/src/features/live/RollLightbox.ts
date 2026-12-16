import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { Dialog } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { IconChevronLeft, IconChevronRight, IconInfoCircle, IconTrash, IconX } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { initialWheelPagerState, padEntry, progressSegments, stepWheelPager } from "./BallotView.logic.ts";

export type RollLightboxExif = {
  readonly camera: string;
  readonly lens: string;
  readonly focal: string;
  readonly aperture: string;
  readonly shutter: string;
  readonly iso: string;
  readonly capturedTime: string;
  readonly capturedFull: string;
  readonly dimensions: string;
  readonly size: string;
  readonly filename: string;
};

export type RollLightboxEntry = {
  readonly topicId: string;
  readonly topicNumber: number;
  readonly topicName: string;
  readonly photoId: string;
  readonly file: File;
  readonly exif: RollLightboxExif;
  readonly removable: boolean;
};

const SLIDE_GAP_PX = 16;

const darkRaisedDanger =
  "[--button-bg:#3c1816] [--button-bg-active:#2e1210] [--button-border:#6a2c27] [--button-border-hover:#823630] [--button-fg:#ffb4aa] [--button-fg-hover:#ffd0ca] [--button-image:linear-gradient(#4d201d,#361513)] [--button-image-active:linear-gradient(#3d1917,#2a100e)] [--button-shadow:inset_0_0_1px_1px_rgb(255_180_170/0.12),0_1px_2px_rgb(0_0_0/0.45),0_2px_4px_rgb(0_0_0/0.25)] [--button-shadow-active:inset_0_0_1px_1px_rgb(255_180_170/0.07),inset_0_1px_2px_rgb(0_0_0/0.45)]";

const BindLightboxFileUrl = Mount.make(
  "RollLightboxFileUrl",
  { args: { file: Schema.instanceOf(File) } },
  (img: HTMLImageElement, initialArgs, changes) =>
    Effect.scoped(
      Effect.gen(function* () {
        let currentFile: File | null = null;
        let activeUrl: string | null = null;

        const revoke = () => {
          if (activeUrl !== null) {
            URL.revokeObjectURL(activeUrl);
            activeUrl = null;
          }
        };

        const apply = (file: File) => {
          if (file === currentFile && activeUrl !== null) {
            return;
          }

          revoke();
          currentFile = file;
          activeUrl = URL.createObjectURL(file);
          img.src = activeUrl;
        };

        apply(initialArgs.file);

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            img.removeAttribute("src");
            revoke();
          }),
        );

        yield* Stream.runForEach(changes, ({ file }) =>
          Effect.sync(() => {
            apply(file);
          }),
        );
      }),
    ).pipe(Effect.as(Component.noop)),
);

type StageOutput =
  | { readonly kind: "tap" }
  | { readonly kind: "step"; readonly delta: -1 | 1 }
  | { readonly kind: "close" };

const RollLightboxStageMount = Mount.makeStream(
  "RollLightboxStage",
  {
    args: {
      activeIndex: Schema.Number,
      count: Schema.Number,
      stepSeq: Schema.Number,
      stepDir: Schema.Literals([-1, 0, 1]),
    },
  },
  (stage: HTMLElement, initialArgs, changes) =>
    Stream.callback<StageOutput>((queue) =>
      Effect.gen(function* () {
        let activeIndex = initialArgs.activeIndex;
        let count = initialArgs.count;
        let lastStepSeq = initialArgs.stepSeq;
        let uncommittedSteps = 0;
        let pendingEntranceOffset: number | null = null;

        let drag: {
          pointerId: number;
          startX: number;
          startY: number;
          startOffset: number;
          axis: "pending" | "x" | "y";
          moved: boolean;
          samples: Array<{ x: number; y: number; t: number }>;
        } | null = null;

        let settle: { mode: "x" | "y"; timer: number; cleanup: () => void } | null = null;

        const getStride = () => (stage.clientWidth || window.innerWidth) + SLIDE_GAP_PX;

        const effectiveIndex = () => activeIndex + uncommittedSteps;

        const canPrev = () => effectiveIndex() > 0;

        const canNext = () => effectiveIndex() < count - 1;

        const getTrack = (): HTMLElement | null => {
          const child = stage.firstElementChild;

          return child instanceof HTMLElement ? child : null;
        };

        const readTrackX = (): number => {
          const track = getTrack();

          if (!track) {
            return 0;
          }

          const raw = new DOMMatrix(window.getComputedStyle(track).transform).m41;

          return Number.isFinite(raw) ? raw : 0;
        };

        const getSurface = (): HTMLElement | null => {
          const el = stage.closest("[data-slot='dialog-content']")?.querySelector("[data-roll-lightbox-bg]");

          return el instanceof HTMLElement ? el : null;
        };

        const getChrome = (): HTMLElement | null => {
          const el = stage.closest("[data-slot='dialog-content']")?.querySelector("[data-roll-lightbox-chrome]");

          return el instanceof HTMLElement ? el : null;
        };

        const clearSettle = () => {
          if (!settle) {
            return;
          }

          window.clearTimeout(settle.timer);
          settle.cleanup();
          settle = null;
        };

        const clearVerticalStyles = () => {
          const surface = getSurface();
          const chrome = getChrome();

          if (surface) {
            surface.style.transition = "";
            surface.style.opacity = "";
          }

          if (chrome) {
            chrome.style.transition = "";
            chrome.style.opacity = "";
          }
        };

        const resetTrack = () => {
          clearSettle();
          const track = getTrack();

          if (track) {
            track.style.transition = "none";
            track.style.transform = "translate3d(0px, 0px, 0)";
          }

          clearVerticalStyles();
        };

        const glideHorizontalToZero = (fromX?: number) => {
          const track = getTrack();
          const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

          clearSettle();
          clearVerticalStyles();

          if (!track || reducedMotion) {
            if (track) {
              track.style.transition = "none";
              track.style.transform = "translate3d(0px, 0px, 0)";
            }

            return;
          }

          const startX = fromX ?? readTrackX();

          if (Math.abs(startX) <= 1) {
            track.style.transition = "none";
            track.style.transform = "translate3d(0px, 0px, 0)";

            return;
          }

          if (fromX !== undefined) {
            track.style.transition = "none";
            track.style.transform = `translate3d(${startX}px, 0px, 0)`;
            // Commit the starting offset before applying the CSS transition so the slide glides in from startX.
            void track.offsetWidth;
          }

          const finish = () => {
            clearSettle();
            track.style.transition = "none";
            track.style.transform = "translate3d(0px, 0px, 0)";
          };

          const onEnd = (event: TransitionEvent) => {
            if (event.target === track && event.propertyName === "transform") {
              finish();
            }
          };

          track.addEventListener("transitionend", onEnd);
          const timer = window.setTimeout(finish, 260);

          settle = {
            mode: "x",
            timer,
            cleanup: () => track.removeEventListener("transitionend", onEnd),
          };

          track.style.transition = "transform 220ms var(--ease-snappy)";
          track.style.transform = "translate3d(0px, 0px, 0)";
        };

        const commitStep = (delta: -1 | 1, fromX: number) => {
          if ((delta === -1 && !canPrev()) || (delta === 1 && !canNext())) {
            glideHorizontalToZero();

            return;
          }

          clearSettle();
          clearVerticalStyles();

          const stride = getStride();
          const baseX = pendingEntranceOffset !== null ? pendingEntranceOffset : fromX;

          pendingEntranceOffset = Math.max(-stride, Math.min(stride, baseX + delta * stride));
          uncommittedSteps += delta;
          Queue.offerUnsafe(queue, { kind: "step", delta });
        };

        const snapBackDismiss = () => {
          const track = getTrack();
          const surface = getSurface();
          const chrome = getChrome();
          const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

          if (!track || reducedMotion) {
            resetTrack();

            return;
          }

          clearSettle();

          const finish = () => {
            resetTrack();
          };

          const onEnd = (event: TransitionEvent) => {
            if (event.target === track && event.propertyName === "transform") {
              finish();
            }
          };

          track.addEventListener("transitionend", onEnd);
          const timer = window.setTimeout(finish, 260);

          settle = {
            mode: "y",
            timer,
            cleanup: () => track.removeEventListener("transitionend", onEnd),
          };

          track.style.transition = "transform 220ms var(--ease-snappy)";
          track.style.transform = "translate3d(0px, 0px, 0) scale(1)";

          if (surface) {
            surface.style.transition = "opacity 220ms var(--ease-snappy)";
            surface.style.opacity = "1";
          }

          if (chrome) {
            chrome.style.transition = "opacity 180ms var(--ease-snappy)";
            chrome.style.opacity = "";
          }
        };

        const pager = initialWheelPagerState();

        const onWheel = (event: WheelEvent) => {
          const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
          const delta = horizontal ? event.deltaX : event.shiftKey ? event.deltaY : 0;

          if (delta === 0) {
            return;
          }

          event.preventDefault();
          const step = stepWheelPager(pager, delta, event.timeStamp);

          if (step !== 0) {
            commitStep(step, readTrackX());
          }
        };

        const onPointerDown = (event: PointerEvent) => {
          if (event.button !== 0 || !event.isPrimary) {
            return;
          }

          const target = event.target;

          if (target instanceof HTMLElement && target.closest("button, [data-roll-lightbox-interactive]")) {
            return;
          }

          let startOffset = 0;
          const track = getTrack();

          if (track && (settle || uncommittedSteps !== 0)) {
            if (settle?.mode === "y") {
              resetTrack();
            } else {
              const currentX = readTrackX();

              clearSettle();
              startOffset = Math.abs(currentX) > 2 ? currentX : 0;
              track.style.transition = "none";
              track.style.transform = `translate3d(${startOffset}px, 0px, 0)`;
            }
          }

          drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startOffset,
            axis: startOffset !== 0 ? "x" : "pending",
            moved: startOffset !== 0,
            samples: [{ x: event.clientX, y: event.clientY, t: performance.now() }],
          };
        };

        const onPointerMove = (event: PointerEvent) => {
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const dx = event.clientX - drag.startX;
          const dy = event.clientY - drag.startY;

          if (drag.axis === "pending") {
            if (Math.hypot(dx, dy) < 8) {
              return;
            }

            drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";

            try {
              stage.setPointerCapture(event.pointerId);
            } catch {
              // Synthetic or non-capturable pointer events still track inside the stage.
            }
          }

          drag.moved = true;
          const now = performance.now();

          drag.samples.push({ x: event.clientX, y: event.clientY, t: now });

          while (drag.samples.length > 2 && now - drag.samples[0]!.t > 80) {
            drag.samples.shift();
          }

          const track = getTrack();

          if (!track) {
            return;
          }

          if (drag.axis === "x") {
            const stride = getStride();
            const raw = drag.startOffset + dx;
            const atEdge = (raw > 0 && !canPrev()) || (raw < 0 && !canNext());

            const clamped = atEdge
              ? Math.sign(raw) * (1 - 1 / (1 + Math.abs(raw) / 160)) * 84
              : Math.max(-stride, Math.min(stride, raw));

            track.style.transition = "none";
            track.style.transform = `translate3d(${clamped}px, 0px, 0)`;

            return;
          }

          // Vertical pull: track 1:1 downward to dismiss, rubber-band softly upward.
          const offsetY = dy >= 0 ? dy : -((1 - 1 / (1 + Math.abs(dy) / 120)) * 44);
          const offsetX = dy >= 0 ? dx * 0.2 : 0;
          const scale = dy >= 0 ? Math.max(0.84, 1 - dy / 1100) : 1;

          track.style.transition = "none";
          track.style.transform = `translate3d(${offsetX}px, ${offsetY}px, 0) scale(${scale})`;

          const surface = getSurface();

          if (surface) {
            surface.style.transition = "none";
            surface.style.opacity = dy >= 0 ? String(Math.max(0.15, 1 - dy / 360)) : "1";
          }

          const chrome = getChrome();

          if (chrome) {
            chrome.style.transition = "none";
            chrome.style.opacity = dy >= 0 ? String(Math.max(0, 1 - dy / 110)) : "";
          }
        };

        const onPointerUp = (event: PointerEvent) => {
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const currentDrag = drag;

          drag = null;

          const now = performance.now();
          const dx = event.clientX - currentDrag.startX;
          const dy = event.clientY - currentDrag.startY;
          let axis = currentDrag.axis;
          let moved = currentDrag.moved;

          // Catch ultra-fast flicks where pointerup arrives before pointermove passes the deadzone.
          if (axis === "pending" && Math.hypot(dx, dy) >= 8) {
            axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
            moved = true;
          }

          if (!moved || axis === "pending") {
            Queue.offerUnsafe(queue, { kind: "tap" });

            return;
          }

          const samples = currentDrag.samples;

          samples.push({ x: event.clientX, y: event.clientY, t: now });

          while (samples.length > 2 && now - samples[0]!.t > 80) {
            samples.shift();
          }

          const first = samples[0];
          const last = samples[samples.length - 1];
          const dt = first && last ? Math.max(1, last.t - first.t) : 1;

          if (axis === "x") {
            const width = stage.clientWidth || window.innerWidth;
            const totalDx = currentDrag.startOffset + dx;
            const vx = first && last ? (last.x - first.x) / dt : 0;
            const threshold = Math.min(120, Math.max(48, width * 0.18));
            const fromX = readTrackX();

            if (vx < -0.22 && dx < -12 && canNext()) {
              commitStep(1, fromX);
            } else if (vx > 0.22 && dx > 12 && canPrev()) {
              commitStep(-1, fromX);
            } else if (totalDx >= threshold && canPrev()) {
              commitStep(-1, fromX);
            } else if (-totalDx >= threshold && canNext()) {
              commitStep(1, fromX);
            } else {
              glideHorizontalToZero();
            }

            return;
          }

          const vy = first && last ? (last.y - first.y) / dt : 0;

          if (dy >= 110 || (dy > 36 && vy > 0.45)) {
            Queue.offerUnsafe(queue, { kind: "close" });
          } else {
            snapBackDismiss();
          }
        };

        const onPointerCancel = (event: PointerEvent) => {
          if (drag?.pointerId !== event.pointerId) {
            return;
          }

          const axis = drag.axis;

          drag = null;

          if (axis === "y") {
            snapBackDismiss();
          } else {
            glideHorizontalToZero();
          }
        };

        stage.addEventListener("wheel", onWheel, { passive: false });
        stage.addEventListener("pointerdown", onPointerDown);
        stage.addEventListener("pointermove", onPointerMove);
        stage.addEventListener("pointerup", onPointerUp);
        stage.addEventListener("pointercancel", onPointerCancel);

        yield* Effect.forkScoped(
          Stream.runForEach(changes, (next) =>
            Effect.sync(() => {
              const previousIndex = activeIndex;
              const delta = next.activeIndex - previousIndex;

              activeIndex = next.activeIndex;
              count = next.count;

              if (delta !== 0) {
                uncommittedSteps =
                  uncommittedSteps !== 0 && Math.sign(uncommittedSteps) === Math.sign(delta)
                    ? Math.sign(uncommittedSteps) * Math.max(0, Math.abs(uncommittedSteps) - Math.abs(delta))
                    : 0;

                const entrance = pendingEntranceOffset;

                pendingEntranceOffset = null;

                if (drag && drag.axis === "x") {
                  // User already began the next drag while this index change landed; keep the photo glued to their finger.
                  const stride = getStride();
                  const track = getTrack();

                  drag.startOffset += delta * stride;

                  if (track) {
                    const shifted = readTrackX() + delta * stride;

                    track.style.transition = "none";
                    track.style.transform = `translate3d(${shifted}px, 0px, 0)`;
                  }
                } else if (entrance !== null) {
                  glideHorizontalToZero(entrance);
                } else {
                  resetTrack();
                }
              }

              if (next.stepSeq !== lastStepSeq) {
                lastStepSeq = next.stepSeq;

                if (next.stepDir !== 0) {
                  commitStep(next.stepDir, readTrackX());
                }
              }
            }),
          ),
        );

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            clearSettle();
            stage.removeEventListener("wheel", onWheel);
            stage.removeEventListener("pointerdown", onPointerDown);
            stage.removeEventListener("pointermove", onPointerMove);
            stage.removeEventListener("pointerup", onPointerUp);
            stage.removeEventListener("pointercancel", onPointerCancel);
          }),
        );
      }),
    ),
);

const RollLightboxMessage = UiSchema.TaggedEnum({
  ResetState: {},
  StageEvent: { event: trustedJson<StageOutput>() },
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
    entries: trustedJson<ReadonlyArray<RollLightboxEntry>>(),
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
