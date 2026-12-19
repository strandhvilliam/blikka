import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Component from "effect/ui/Component";
import * as Mount from "effect/ui/Mount";
import * as Renderer from "effect/ui/Renderer";
import { initialWheelPagerState, stepWheelPager } from "../BallotView.logic.ts";

export const SLIDE_GAP_PX = 16;

export const BindLightboxFileUrl = Mount.make(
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

export const StageOutputSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("tap") }),
  Schema.Struct({ kind: Schema.Literal("step"), delta: Schema.Literals([-1, 1]) }),
  Schema.Struct({ kind: Schema.Literal("close") }),
]);

export type StageOutput = typeof StageOutputSchema.Type;

export const RollLightboxStageMount = Mount.makeStream(
  "RollLightboxStage",
  {
    args: {
      activeIndex: Schema.Number,
      count: Schema.Number,
      stepSeq: Schema.Number,
      stepDir: Schema.Literals([-1, 0, 1]),
      bgRef: Renderer.Ref,
      chromeRef: Renderer.Ref,
    },
  },
  (stage: HTMLElement, initialArgs, changes) =>
    Stream.callback<StageOutput, never, Renderer.Refs>((queue) =>
      Effect.gen(function* () {
        const refs = yield* Renderer.Refs;
        const runSync = Effect.runSyncWith(yield* Effect.context<never>());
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

        const lookupHtmlRef = (ref: Renderer.Ref<unknown>): HTMLElement | null => {
          const found = runSync(refs.lookup(ref));

          return Option.isSome(found) && found.value instanceof HTMLElement ? found.value : null;
        };

        const getSurface = (): HTMLElement | null => lookupHtmlRef(initialArgs.bgRef);

        const getChrome = (): HTMLElement | null => lookupHtmlRef(initialArgs.chromeRef);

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
            track.getBoundingClientRect();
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
