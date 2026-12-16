import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";
import { trustedJson } from "@/api/client.ts";
import { type BallotEntry, prefetchEntry } from "../BallotView.logic.ts";

export const MIN_ZOOM = 1;

export const MAX_ZOOM = 4;

export const clampZoom = (next: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(next.toFixed(2))));

export type LightboxStageEvent =
  | { readonly kind: "toggleChrome" }
  | { readonly kind: "step"; readonly delta: -1 | 1 }
  | { readonly kind: "zoom"; readonly value: number }
  | { readonly kind: "pan"; readonly x: number; readonly y: number };

export const BallotLightboxStageMount = Mount.makeStream(
  "BallotLightboxStage",
  {
    args: {
      activeIndex: Schema.Number,
      hasPrev: Schema.Boolean,
      hasNext: Schema.Boolean,
      zoom: Schema.Number,
      panX: Schema.Number,
      panY: Schema.Number,
      entries: trustedJson<ReadonlyArray<BallotEntry>>(),
      isSeries: Schema.Boolean,
    },
  },
  (stage: HTMLElement, initialArgs, changes) =>
    Stream.callback<LightboxStageEvent>((queue) =>
      Effect.gen(function* () {
        let activeIndex = initialArgs.activeIndex;
        let hasPrev = initialArgs.hasPrev;
        let hasNext = initialArgs.hasNext;
        let zoom = initialArgs.zoom;
        let panX = initialArgs.panX;
        let panY = initialArgs.panY;
        let entries = initialArgs.entries;
        let isSeries = initialArgs.isSeries;

        let drag: {
          pointerId: number;
          startX: number;
          startY: number;
          startPanX: number;
          startPanY: number;
          startTime: number;
          axis: "pending" | "x" | "y" | "pan";
          moved: boolean;
        } | null = null;

        const getImg = (): HTMLImageElement | null => {
          const el = stage.querySelector("img");

          return el instanceof HTMLImageElement ? el : null;
        };

        const resetTransform = () => {
          const img = getImg();

          if (img) {
            img.style.transition = "";
            img.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`;
          }
        };

        const prefetchNeighbors = () => {
          for (const offset of [1, -1, 2]) {
            const entry = entries[activeIndex + offset];

            if (entry) {
              prefetchEntry(entry, isSeries);
            }
          }
        };

        const onWheel = (event: WheelEvent) => {
          if (Math.abs(event.deltaY) < 4) {
            return;
          }

          const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15;

          Queue.offerUnsafe(queue, { kind: "zoom", value: clampZoom(zoom * factor) });
        };

        const onDblClick = () => {
          Queue.offerUnsafe(queue, { kind: "zoom", value: zoom > 1 ? 1 : 2.2 });
        };

        const onPointerDown = (event: PointerEvent) => {
          if (event.button !== 0 || drag) {
            return;
          }

          const target = event.target;

          if (target instanceof HTMLElement && target.closest("button")) {
            return;
          }

          try {
            stage.setPointerCapture(event.pointerId);
          } catch {
            // Synthetic or non-capturable pointer events still track inside the stage.
          }

          drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startPanX: panX,
            startPanY: panY,
            startTime: performance.now(),
            axis: zoom > 1 ? "pan" : "pending",
            moved: false,
          };
        };

        const onPointerMove = (event: PointerEvent) => {
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const dx = event.clientX - drag.startX;
          const dy = event.clientY - drag.startY;
          const img = getImg();

          if (!img) {
            return;
          }

          if (drag.axis === "pan") {
            drag.moved = true;
            img.style.transition = "none";
            img.style.transform = `translate3d(${drag.startPanX + dx}px, ${drag.startPanY + dy}px, 0) scale(${zoom})`;

            return;
          }

          if (drag.axis === "pending") {
            if (Math.hypot(dx, dy) < 12) {
              return;
            }

            drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
          }

          if (drag.axis === "x") {
            drag.moved = true;
            const atEdge = (dx > 0 && !hasPrev) || (dx < 0 && !hasNext);
            const offset = atEdge ? Math.sign(dx) * (1 - 1 / (1 + Math.abs(dx) / 160)) * 84 : dx;

            img.style.transition = "none";
            img.style.transform = `translate3d(${offset}px, 0, 0) scale(1)`;
          }
        };

        const onPointerUp = (event: PointerEvent) => {
          if (!drag || drag.pointerId !== event.pointerId) {
            return;
          }

          const currentDrag = drag;

          drag = null;
          const dx = event.clientX - currentDrag.startX;
          const elapsed = Math.max(1, performance.now() - currentDrag.startTime);

          if (currentDrag.axis === "pan") {
            if (currentDrag.moved) {
              Queue.offerUnsafe(queue, {
                kind: "pan",
                x: currentDrag.startPanX + dx,
                y: currentDrag.startPanY + (event.clientY - currentDrag.startY),
              });
            }

            return;
          }

          if (!currentDrag.moved) {
            Queue.offerUnsafe(queue, { kind: "toggleChrome" });

            return;
          }

          if (currentDrag.axis === "x") {
            const velocity = Math.abs(dx) / elapsed;
            const threshold = Math.min(120, Math.max(52, window.innerWidth * 0.16));

            if ((Math.abs(dx) >= threshold || velocity > 0.22) && dx > 0 && hasPrev) {
              Queue.offerUnsafe(queue, { kind: "step", delta: -1 });
            } else if ((Math.abs(dx) >= threshold || velocity > 0.22) && dx < 0 && hasNext) {
              Queue.offerUnsafe(queue, { kind: "step", delta: 1 });
            }

            resetTransform();
          }
        };

        const onPointerCancel = () => {
          drag = null;
          resetTransform();
        };

        stage.addEventListener("wheel", onWheel, { passive: true });
        stage.addEventListener("dblclick", onDblClick);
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
              zoom = next.zoom;
              panX = next.panX;
              panY = next.panY;
              entries = next.entries;
              isSeries = next.isSeries;

              if (indexChanged) {
                prefetchNeighbors();
              }
            }),
          ),
        );

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            stage.removeEventListener("wheel", onWheel);
            stage.removeEventListener("dblclick", onDblClick);
            stage.removeEventListener("pointerdown", onPointerDown);
            stage.removeEventListener("pointermove", onPointerMove);
            stage.removeEventListener("pointerup", onPointerUp);
            stage.removeEventListener("pointercancel", onPointerCancel);
          }),
        );
      }),
    ),
);
