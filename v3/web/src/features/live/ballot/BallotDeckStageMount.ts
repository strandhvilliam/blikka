import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";
import { trustedJson } from "@/api/client.ts";
import { type BallotEntry, initialWheelPagerState, prefetchEntry, stepWheelPager } from "../BallotView.logic.ts";

export const DeckStageOutputSchema = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("toggleChrome") }),
  Schema.Struct({ kind: Schema.Literal("step"), delta: Schema.Literals([-1, 1]) }),
]);

export type DeckStageOutput = typeof DeckStageOutputSchema.Type;

export const BallotDeckStageMount = Mount.makeStream(
  "BallotDeckStage",
  {
    args: {
      activeIndex: Schema.Number,
      hasPrev: Schema.Boolean,
      hasNext: Schema.Boolean,
      entries: trustedJson<ReadonlyArray<BallotEntry>>(),
      isSeries: Schema.Boolean,
      stepSeq: Schema.Number,
      stepDir: Schema.Literals([-1, 0, 1]),
    },
  },
  (stage: HTMLElement, initialArgs, changes) =>
    Stream.callback<DeckStageOutput>((queue) =>
      Effect.gen(function* () {
        let activeIndex = initialArgs.activeIndex;
        let hasPrev = initialArgs.hasPrev;
        let hasNext = initialArgs.hasNext;
        let entries = initialArgs.entries;
        let isSeries = initialArgs.isSeries;
        let lastStepSeq = initialArgs.stepSeq;

        let drag: {
          pointerId: number;
          startX: number;
          startY: number;
          startOffset: number;
          axis: "pending" | "x" | "y";
          moved: boolean;
          samples: Array<{ x: number; t: number }>;
        } | null = null;

        let settle: { timer: number; cleanup: () => void } | null = null;

        const getTrack = (): HTMLElement | null => {
          const child = stage.firstElementChild;

          return child instanceof HTMLElement ? child : null;
        };

        const clearSettle = () => {
          if (!settle) {
            return;
          }

          window.clearTimeout(settle.timer);
          settle.cleanup();
          settle = null;
        };

        const resetTrack = () => {
          clearSettle();
          const track = getTrack();

          if (track) {
            track.style.transition = "none";
            track.style.transform = "translate3d(0px, 0, 0)";
          }
        };

        const prefetchNeighbors = () => {
          for (const offset of [2, 3, -2]) {
            const entry = entries[activeIndex + offset];

            if (entry) {
              prefetchEntry(entry, isSeries);
            }
          }
        };

        const animateStep = (requested: -1 | 0 | 1) => {
          const track = getTrack();
          const step: -1 | 0 | 1 = (requested === -1 && !hasPrev) || (requested === 1 && !hasNext) ? 0 : requested;

          clearSettle();

          const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

          if (!track || reducedMotion) {
            if (track) {
              track.style.transition = "none";
              track.style.transform = "translate3d(0px, 0, 0)";
            }

            if (step !== 0) {
              Queue.offerUnsafe(queue, { kind: "step", delta: step });
            }

            return;
          }

          const width = stage.clientWidth || window.innerWidth;
          const targetX = -step * width;

          const finish = () => {
            clearSettle();

            if (step !== 0) {
              Queue.offerUnsafe(queue, { kind: "step", delta: step });
            } else {
              track.style.transition = "none";
              track.style.transform = "translate3d(0px, 0, 0)";
            }
          };

          const onEnd = (event: TransitionEvent) => {
            if (event.target === track && event.propertyName === "transform") {
              finish();
            }
          };

          track.addEventListener("transitionend", onEnd);
          const timer = window.setTimeout(finish, 260);

          settle = {
            timer,
            cleanup: () => track.removeEventListener("transitionend", onEnd),
          };

          track.style.transition = "transform 220ms var(--ease-snappy)";
          track.style.transform = `translate3d(${targetX}px, 0, 0)`;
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

          if (step !== 0 && settle === null) {
            animateStep(step);
          }
        };

        const onPointerDown = (event: PointerEvent) => {
          if (event.button !== 0 || drag) {
            return;
          }

          let startOffset = 0;
          const track = getTrack();

          if (track && settle) {
            startOffset = new DOMMatrix(window.getComputedStyle(track).transform).m41;
            clearSettle();
            track.style.transition = "none";
            track.style.transform = `translate3d(${startOffset}px, 0, 0)`;
          }

          drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startOffset,
            axis: startOffset !== 0 ? "x" : "pending",
            moved: startOffset !== 0,
            samples: [{ x: event.clientX, t: performance.now() }],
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

            if (drag.axis === "x") {
              try {
                stage.setPointerCapture(event.pointerId);
              } catch {
                // Synthetic or non-capturable pointer events still track inside the stage.
              }
            }
          }

          if (drag.axis !== "x") {
            return;
          }

          drag.moved = true;
          const now = performance.now();

          drag.samples.push({ x: event.clientX, t: now });

          while (drag.samples.length > 2 && now - drag.samples[0]!.t > 80) {
            drag.samples.shift();
          }

          const track = getTrack();

          if (!track) {
            return;
          }

          const width = stage.clientWidth || window.innerWidth;
          const raw = drag.startOffset + dx;
          const atEdge = (raw > 0 && !hasPrev) || (raw < 0 && !hasNext);

          const clamped = atEdge
            ? Math.sign(raw) * (1 - 1 / (1 + Math.abs(raw) / 160)) * 84
            : Math.max(-width, Math.min(width, raw));

          track.style.transition = "none";
          track.style.transform = `translate3d(${clamped}px, 0, 0)`;
        };

        const onPointerUp = (event: PointerEvent) => {
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const currentDrag = drag;

          drag = null;

          if (!currentDrag.moved) {
            Queue.offerUnsafe(queue, { kind: "toggleChrome" });

            return;
          }

          if (currentDrag.axis !== "x") {
            return;
          }

          const width = stage.clientWidth || window.innerWidth;
          const totalDx = currentDrag.startOffset + (event.clientX - currentDrag.startX);
          const first = currentDrag.samples[0];
          const last = currentDrag.samples[currentDrag.samples.length - 1];
          const dt = first && last ? Math.max(1, last.t - first.t) : 1;
          const velocity = first && last ? (last.x - first.x) / dt : 0;
          const threshold = Math.min(120, Math.max(48, width * 0.18));

          if (totalDx > 0 && hasPrev && (totalDx >= threshold || velocity > 0.22)) {
            animateStep(-1);
          } else if (totalDx < 0 && hasNext && (-totalDx >= threshold || velocity < -0.22)) {
            animateStep(1);
          } else {
            animateStep(0);
          }
        };

        const onPointerCancel = (event: PointerEvent) => {
          if (drag?.pointerId === event.pointerId) {
            drag = null;
            animateStep(0);
          }
        };

        stage.addEventListener("wheel", onWheel, { passive: false });
        stage.addEventListener("pointerdown", onPointerDown);
        stage.addEventListener("pointermove", onPointerMove);
        stage.addEventListener("pointerup", onPointerUp);
        stage.addEventListener("pointercancel", onPointerCancel);
        prefetchNeighbors();

        yield* Effect.forkScoped(
          Stream.runForEach(changes, (next) =>
            Effect.sync(() => {
              const indexChanged = next.activeIndex !== activeIndex || next.entries !== entries;

              activeIndex = next.activeIndex;
              hasPrev = next.hasPrev;
              hasNext = next.hasNext;
              entries = next.entries;
              isSeries = next.isSeries;

              if (indexChanged) {
                resetTrack();
                prefetchNeighbors();
              }

              if (next.stepSeq !== lastStepSeq) {
                lastStepSeq = next.stepSeq;

                if (next.stepDir !== 0) {
                  animateStep(next.stepDir);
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
