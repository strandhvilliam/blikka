import * as Effect from "effect/Effect";
import * as Predicate from "effect/Predicate";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { rubberBand, sameIds, siblingShifts, slotTops, targetIndexForDrag } from "./TopicSortableList.logic.ts";

export const SORTABLE_LIST_ATTR = "data-sortable-list";
export const SORTABLE_ITEM_ATTR = "data-sortable-item";
export const SORTABLE_HANDLE_ATTR = "data-sortable-handle";

const HANDLE_SLOP_PX = 4;
const ROW_SLOP_PX = 6;
const LIFT_SCALE = 1.012;
const X_RUBBER_FACTOR = 0.2;
const X_RUBBER_LIMIT_PX = 14;
const Y_RUBBER_LIMIT_PX = 36;
const EDGE_SCROLL_ZONE_PX = 48;
const MAX_EDGE_SCROLL_PX = 18;
const SIBLING_TRANSITION = "transform 200ms cubic-bezier(0.23, 1, 0.32, 1)";
const EASE_SNAPPY = "cubic-bezier(0.23, 1, 0.32, 1)";
const SETTLE_MS = 200;
const CANCEL_SETTLE_MS = 180;
const KEYBOARD_FLIP_MS = 150;

const NO_ROW_DRAG_SELECTOR =
  "[data-slot='collapsible-panel'],input,textarea,select,a[href],label,[contenteditable]:not([contenteditable='false']),[role='menuitem']";

export const SortableDragEvent = UiSchema.TaggedEnum({
  Started: { id: Schema.String, from: Schema.Number },
  Moved: { to: Schema.Number },
  Dropped: { from: Schema.Number, to: Schema.Number },
  Cancelled: {},
});

export type SortableDragEvent = typeof SortableDragEvent.Type;

const isReducedMotion = (view: Window | null): boolean =>
  view?.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

const directItems = (list: HTMLElement): Array<HTMLElement> => {
  const result: Array<HTMLElement> = [];

  for (const child of Array.from(list.children)) {
    if (child instanceof HTMLElement && child.hasAttribute(SORTABLE_ITEM_ATTR)) {
      result.push(child);
    }
  }

  return result;
};

const readMatrix = (element: HTMLElement, view: Window | null) => {
  if (!view || !Predicate.isFunction(globalThis.DOMMatrix)) {
    return { x: 0, y: 0, scale: 1 };
  }

  const raw = view.getComputedStyle(element).transform;

  if (!raw || raw === "none") {
    return { x: 0, y: 0, scale: 1 };
  }

  const matrix = new DOMMatrix(raw);

  return {
    x: Number.isFinite(matrix.m41) ? matrix.m41 : 0,
    y: Number.isFinite(matrix.m42) ? matrix.m42 : 0,
    scale: Number.isFinite(matrix.a) && matrix.a > 0 ? matrix.a : 1,
  };
};

const cancelAnimations = (element: HTMLElement) => {
  for (const animation of element.getAnimations?.() ?? []) {
    animation.cancel();
  }
};

const runAnimation = (
  element: HTMLElement,
  keyframes: ReadonlyArray<Keyframe>,
  duration: number,
  onDone: () => void,
  fill: FillMode = "none",
) => {
  if (duration <= 0) {
    onDone();

    return;
  }

  const animation = element.animate?.([...keyframes], {
    duration,
    easing: EASE_SNAPPY,
    fill,
  });

  if (!animation) {
    onDone();

    return;
  }

  animation.finished.then(onDone, onDone);
};

const scrolledTop = (node: Element): number => {
  let y = 0;

  for (let current = node.parentElement; current !== null; current = current.parentElement) {
    y += current.scrollTop;
  }

  return y;
};

const canScrollY = (element: Element): boolean => {
  const overflowY = element.ownerDocument.defaultView?.getComputedStyle(element).overflowY;

  return (overflowY === "auto" || overflowY === "scroll") && element.scrollHeight > element.clientHeight;
};

const edgeVelocity = (start: number, end: number, at: number): number => {
  const zone = Math.min(EDGE_SCROLL_ZONE_PX, (end - start) / 2);

  if (zone <= 0) {
    return 0;
  }

  if (at - start < zone) {
    return -Math.ceil(MAX_EDGE_SCROLL_PX * (1 - (at - start) / zone));
  }

  if (end - at < zone) {
    return Math.ceil(MAX_EDGE_SCROLL_PX * (1 - (end - at) / zone));
  }

  return 0;
};

const scrollNearVerticalEdge = (list: HTMLElement, y: number): boolean => {
  const doc = list.ownerDocument;
  const view = doc.defaultView;

  if (!view) {
    return false;
  }

  const page = doc.scrollingElement;

  for (let current: Element | null = list; current !== null; current = current.parentElement) {
    const isViewport = current === page;

    if (!isViewport && !canScrollY(current)) {
      continue;
    }

    const rect = isViewport ? { top: 0, bottom: view.innerHeight } : current.getBoundingClientRect();

    if (y < rect.top || y > rect.bottom) {
      continue;
    }

    const dy = edgeVelocity(rect.top, rect.bottom, y);

    if (dy === 0) {
      continue;
    }

    const before = current.scrollTop;

    current.scrollBy?.(0, dy);

    if (current.scrollTop !== before) {
      return true;
    }
  }

  return false;
};

const swallowNextClick = (view: Window | null) => {
  if (!view) {
    return;
  }

  const swallow = (event: Event) => {
    event.stopImmediatePropagation();
    event.preventDefault();
  };

  view.addEventListener("click", swallow, { capture: true, once: true });
  view.setTimeout(() => view.removeEventListener("click", swallow, { capture: true }), 0);
};

interface ActiveDrag {
  readonly pointerId: number;
  readonly id: string;
  readonly element: HTMLElement;
  readonly startX: number;
  readonly startY: number;
  readonly slop: number;
  readonly listening: AbortController;
  phase: "pressed" | "dragging";
  items: Array<HTMLElement>;
  heights: Array<number>;
  gap: number;
  slots: Array<number>;
  fromIndex: number;
  toIndex: number;
  startTop: number;
  baseScrollY: number;
  currentX: number;
  currentY: number;
  lastClientX: number;
  lastClientY: number;
  scrollFrame: number;
}

interface PendingCommit {
  readonly draggedId: string;
  readonly oldTops: ReadonlyMap<string, number>;
  readonly startTime: number;
  readonly duration: number;
  readonly fallbackTimer: number;
}

export const TopicSortableMount = Mount.makeStream(
  "TopicSortableMount",
  {
    args: {
      items: Schema.Array(Schema.String),
      disabled: Schema.Boolean,
    },
  },
  (list: HTMLElement, initialArgs, changes) =>
    Stream.callback<SortableDragEvent>((queue) =>
      Effect.gen(function* () {
        const doc = list.ownerDocument;
        const view = doc.defaultView;
        const send = (event: SortableDragEvent) => Queue.offerUnsafe(queue, event);

        let disabled = initialArgs.disabled;
        let lastItems: ReadonlyArray<string> = initialArgs.items;
        let active: ActiveDrag | null = null;
        let pendingCommit: PendingCommit | null = null;
        const restingTops = new Map<string, number>();

        const rememberTops = () => {
          restingTops.clear();

          for (const item of directItems(list)) {
            const id = item.getAttribute(SORTABLE_ITEM_ATTR);

            if (id !== null) {
              restingTops.set(id, item.offsetTop);
            }
          }
        };

        const clearItemStyles = (item: HTMLElement) => {
          item.removeAttribute("data-dragging");
          item.removeAttribute("data-settling");
          item.style.transform = "";
          item.style.transition = "";
          item.style.transitionProperty = "";
        };

        const clearPendingCommit = () => {
          if (!pendingCommit) {
            return;
          }

          view?.clearTimeout(pendingCommit.fallbackTimer);
          pendingCommit = null;
        };

        const cancelAllSettling = () => {
          clearPendingCommit();

          for (const item of directItems(list)) {
            cancelAnimations(item);
            clearItemStyles(item);
          }
        };

        const applySiblingShifts = (drag: ActiveDrag) => {
          const shifts = siblingShifts(drag.heights, drag.gap, drag.fromIndex, drag.toIndex);

          for (let index = 0; index < drag.items.length; index++) {
            if (index === drag.fromIndex) {
              continue;
            }

            const sibling = drag.items[index];

            if (!sibling) {
              continue;
            }

            const shift = shifts[index] ?? 0;

            sibling.style.transform = shift === 0 ? "translate3d(0px, 0px, 0)" : `translate3d(0px, ${shift}px, 0)`;
          }
        };

        const updateDraggedPosition = (drag: ActiveDrag) => {
          const reduced = isReducedMotion(view);
          const scrollDeltaY = scrolledTop(list) - drag.baseScrollY;
          const rawDx = drag.lastClientX - drag.startX;
          const rawDy = drag.lastClientY - drag.startY + scrollDeltaY;
          const firstSlot = drag.slots[0] ?? drag.startTop;
          const lastSlot = drag.slots[drag.slots.length - 1] ?? drag.startTop;
          const minDy = firstSlot - drag.startTop;
          const maxDy = lastSlot - drag.startTop;

          let dy = rawDy;

          if (rawDy < minDy) {
            dy = minDy - rubberBand(minDy - rawDy, Y_RUBBER_LIMIT_PX);
          } else if (rawDy > maxDy) {
            dy = maxDy + rubberBand(rawDy - maxDy, Y_RUBBER_LIMIT_PX);
          }

          const dx = rubberBand(rawDx * X_RUBBER_FACTOR, X_RUBBER_LIMIT_PX);
          const scale = reduced ? 1 : LIFT_SCALE;

          drag.currentX = dx;
          drag.currentY = dy;
          drag.element.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${scale})`;

          const nextTo = targetIndexForDrag(drag.startTop + rawDy, drag.slots);

          if (nextTo !== drag.toIndex) {
            drag.toIndex = nextTo;
            applySiblingShifts(drag);
            send(SortableDragEvent.Moved({ to: nextTo }));
          }
        };

        const stopScrollLoop = (drag: ActiveDrag) => {
          if (drag.scrollFrame !== 0) {
            view?.cancelAnimationFrame(drag.scrollFrame);
            drag.scrollFrame = 0;
          }
        };

        const startScrollLoop = (drag: ActiveDrag) => {
          if (drag.scrollFrame !== 0 || !view) {
            return;
          }

          const step = () => {
            drag.scrollFrame = 0;

            if (active !== drag || drag.phase !== "dragging") {
              return;
            }

            if (!scrollNearVerticalEdge(list, drag.lastClientY)) {
              return;
            }

            updateDraggedPosition(drag);
            drag.scrollFrame = view.requestAnimationFrame(step);
          };

          drag.scrollFrame = view.requestAnimationFrame(step);
        };

        const finishDrag = (drag: ActiveDrag, commit: boolean) => {
          drag.listening.abort();
          stopScrollLoop(drag);

          if (drag.element.hasPointerCapture?.(drag.pointerId) === true) {
            drag.element.releasePointerCapture(drag.pointerId);
          }

          if (active === drag) {
            active = null;
          }

          if (drag.phase !== "dragging") {
            return;
          }

          list.removeAttribute("data-dragging");
          drag.element.removeAttribute("data-dragging");

          const reduced = isReducedMotion(view);
          const scale = reduced ? 1 : LIFT_SCALE;
          const willReorder = commit && drag.toIndex !== drag.fromIndex;

          if (willReorder) {
            const oldTops = new Map<string, number>();

            for (const item of drag.items) {
              const id = item.getAttribute(SORTABLE_ITEM_ATTR);

              if (id !== null) {
                oldTops.set(id, item.offsetTop);
              }
            }

            const targetSlotTop = drag.slots[drag.toIndex] ?? drag.startTop;
            const targetDy = targetSlotTop - drag.startTop;
            const startTransform = `translate3d(${drag.currentX}px, ${drag.currentY}px, 0) scale(${scale})`;
            const endTransform = `translate3d(0px, ${targetDy}px, 0) scale(1)`;

            drag.element.setAttribute("data-settling", "");
            drag.element.style.transitionProperty = "";

            if (!reduced) {
              runAnimation(
                drag.element,
                [{ transform: startTransform }, { transform: endTransform }],
                SETTLE_MS,
                () => {
                  // Only clean up here if the parent declined to reorder; normal commits hand off in `changes`.
                  if (pendingCommit?.draggedId === drag.id) {
                    clearPendingCommit();
                    cancelAllSettling();
                    rememberTops();
                  }
                },
                "forwards",
              );
            }

            const fallbackTimer =
              view?.setTimeout(() => {
                if (pendingCommit?.draggedId === drag.id) {
                  clearPendingCommit();
                  cancelAllSettling();
                  rememberTops();
                }
              }, SETTLE_MS + 120) ?? 0;

            pendingCommit = {
              draggedId: drag.id,
              oldTops,
              startTime: performance.now(),
              duration: reduced ? 0 : SETTLE_MS,
              fallbackTimer,
            };

            send(SortableDragEvent.Dropped({ from: drag.fromIndex, to: drag.toIndex }));

            return;
          }

          // Dropped back at origin or cancelled: smoothly settle card and siblings back to resting slots.
          send(SortableDragEvent.Cancelled());

          if (reduced) {
            for (const item of drag.items) {
              clearItemStyles(item);
            }

            rememberTops();

            return;
          }

          for (let index = 0; index < drag.items.length; index++) {
            if (index === drag.fromIndex) {
              continue;
            }

            const sibling = drag.items[index];

            if (!sibling) {
              continue;
            }

            const current = readMatrix(sibling, view);

            sibling.style.transition = "";
            sibling.style.transform = "";

            if (Math.abs(current.y) >= 0.5) {
              runAnimation(
                sibling,
                [{ transform: `translate3d(0px, ${current.y}px, 0)` }, { transform: "translate3d(0px, 0px, 0)" }],
                CANCEL_SETTLE_MS,
                () => undefined,
              );
            }
          }

          const fromTransform = `translate3d(${drag.currentX}px, ${drag.currentY}px, 0) scale(${scale})`;

          drag.element.setAttribute("data-settling", "");
          drag.element.style.transitionProperty = "";
          drag.element.style.transform = "";

          runAnimation(
            drag.element,
            [{ transform: fromTransform }, { transform: "translate3d(0px, 0px, 0) scale(1)" }],
            CANCEL_SETTLE_MS,
            () => {
              drag.element.removeAttribute("data-settling");
              rememberTops();
            },
          );
        };

        const beginDrag = (drag: ActiveDrag): boolean => {
          const items = directItems(list);
          const fromIndex = items.indexOf(drag.element);

          if (fromIndex < 0) {
            return false;
          }

          const rects = items.map((item) => item.getBoundingClientRect());
          const heights = rects.map((rect) => rect.height);
          const firstRect = rects[0];
          const secondRect = rects[1];

          const gap =
            firstRect !== undefined && secondRect !== undefined ? Math.max(0, secondRect.top - firstRect.bottom) : 12;

          const startRect = rects[fromIndex];

          if (!firstRect || !startRect) {
            return false;
          }

          const reduced = isReducedMotion(view);

          drag.phase = "dragging";
          drag.items = items;
          drag.heights = heights;
          drag.gap = gap;
          drag.fromIndex = fromIndex;
          drag.toIndex = fromIndex;
          drag.startTop = startRect.top;
          drag.slots = slotTops(heights, gap, fromIndex, firstRect.top);
          drag.baseScrollY = scrolledTop(list);

          list.setAttribute("data-dragging", "");
          drag.element.setAttribute("data-dragging", "");
          // Keep shadow/border transitions active for a tactile lift while keeping transform strictly 1:1.
          drag.element.style.transitionProperty = "border-color, box-shadow";

          for (let index = 0; index < items.length; index++) {
            if (index === fromIndex) {
              continue;
            }

            const sibling = items[index];

            if (sibling) {
              sibling.style.transition = reduced ? "none" : SIBLING_TRANSITION;
            }
          }

          try {
            drag.element.setPointerCapture?.(drag.pointerId);
          } catch {
            // Synthetic test events do not register active pointers for capture.
          }

          const clearSelection = () => view?.getSelection()?.removeAllRanges();

          clearSelection();
          doc.addEventListener("selectionchange", clearSelection, { signal: drag.listening.signal });
          drag.element.addEventListener(
            "lostpointercapture",
            (lost) => {
              if (lost.target === drag.element && lost.pointerId === drag.pointerId) {
                finishDrag(drag, false);
              }
            },
            { signal: drag.listening.signal },
          );
          doc.addEventListener(
            "keydown",
            (event) => {
              if (event.key !== "Escape" || drag.phase !== "dragging") {
                return;
              }

              event.preventDefault();
              event.stopPropagation();
              finishDrag(drag, false);
            },
            { signal: drag.listening.signal, capture: true },
          );

          send(SortableDragEvent.Started({ id: drag.id, from: fromIndex }));

          return true;
        };

        const onPointerDown = (down: PointerEvent) => {
          if (disabled || active !== null || down.button !== 0 || !down.isPrimary) {
            return;
          }

          const target = down.target instanceof Element ? down.target : null;
          const row = target?.closest(`[${SORTABLE_ITEM_ATTR}]`) ?? null;

          if (!(row instanceof HTMLElement) || row.parentElement !== list) {
            return;
          }

          const id = row.getAttribute(SORTABLE_ITEM_ATTR);

          if (id === null) {
            return;
          }

          const onHandle = target?.closest(`[${SORTABLE_HANDLE_ATTR}]`) !== null;

          if (!onHandle) {
            if (down.pointerType !== "mouse" || target?.closest(NO_ROW_DRAG_SELECTOR) !== null) {
              return;
            }
          }

          // Interrupt any in-flight settle so grabbing a settling card immediately feels responsive.
          cancelAllSettling();

          const listening = new AbortController();

          const drag: ActiveDrag = {
            pointerId: down.pointerId,
            id,
            element: row,
            startX: down.clientX,
            startY: down.clientY,
            slop: onHandle ? HANDLE_SLOP_PX : ROW_SLOP_PX,
            listening,
            phase: "pressed",
            items: [],
            heights: [],
            gap: 12,
            slots: [],
            fromIndex: 0,
            toIndex: 0,
            startTop: 0,
            baseScrollY: 0,
            currentX: 0,
            currentY: 0,
            lastClientX: down.clientX,
            lastClientY: down.clientY,
            scrollFrame: 0,
          };

          const signal = { signal: listening.signal };

          doc.addEventListener(
            "pointermove",
            (moved) => {
              if (moved.pointerId !== drag.pointerId) {
                return;
              }

              if (moved.buttons === 0 && drag.phase === "dragging") {
                finishDrag(drag, false);

                return;
              }

              drag.lastClientX = moved.clientX;
              drag.lastClientY = moved.clientY;

              if (drag.phase === "pressed") {
                if (Math.hypot(moved.clientX - drag.startX, moved.clientY - drag.startY) < drag.slop) {
                  return;
                }

                if (!beginDrag(drag)) {
                  finishDrag(drag, false);

                  return;
                }
              }

              updateDraggedPosition(drag);
              startScrollLoop(drag);
            },
            signal,
          );

          doc.addEventListener("dragstart", (event) => event.preventDefault(), signal);

          doc.addEventListener(
            "pointerup",
            (up) => {
              if (up.pointerId !== drag.pointerId) {
                return;
              }

              if (drag.phase === "dragging") {
                drag.lastClientX = up.clientX;
                drag.lastClientY = up.clientY;
                updateDraggedPosition(drag);
                swallowNextClick(view);
              }

              finishDrag(drag, true);
            },
            signal,
          );

          doc.addEventListener(
            "pointercancel",
            (cancelled) => {
              if (cancelled.pointerId === drag.pointerId) {
                finishDrag(drag, false);
              }
            },
            signal,
          );

          view?.addEventListener("blur", () => finishDrag(drag, false), signal);
          active = drag;
        };

        const reconcileOrderChange = () => {
          const reduced = isReducedMotion(view);
          const items = directItems(list);

          if (pendingCommit !== null) {
            const commit = pendingCommit;

            clearPendingCommit();
            const elapsed = performance.now() - commit.startTime;
            const remainingMs = Math.max(110, Math.round(commit.duration - elapsed));

            for (const item of items) {
              const id = item.getAttribute(SORTABLE_ITEM_ATTR);
              const oldTop = id !== null ? commit.oldTops.get(id) : undefined;
              const current = readMatrix(item, view);

              cancelAnimations(item);
              item.style.transition = "";
              item.style.transitionProperty = "";
              item.style.transform = "";

              if (oldTop === undefined || reduced) {
                item.removeAttribute("data-settling");
                continue;
              }

              const domDeltaY = item.offsetTop - oldTop;
              const remX = current.x;
              const remY = current.y - domDeltaY;

              if (id === commit.draggedId) {
                if (Math.hypot(remX, remY) >= 0.5 || Math.abs(current.scale - 1) > 0.001) {
                  item.setAttribute("data-settling", "");
                  runAnimation(
                    item,
                    [
                      { transform: `translate3d(${remX}px, ${remY}px, 0) scale(${current.scale})` },
                      { transform: "translate3d(0px, 0px, 0) scale(1)" },
                    ],
                    remainingMs,
                    () => item.removeAttribute("data-settling"),
                  );
                } else {
                  item.removeAttribute("data-settling");
                }
              } else if (Math.abs(remY) >= 0.5) {
                runAnimation(
                  item,
                  [{ transform: `translate3d(0px, ${remY}px, 0)` }, { transform: "translate3d(0px, 0px, 0)" }],
                  160,
                  () => undefined,
                );
              }
            }

            rememberTops();

            return;
          }

          // Non-pointer order changes (keyboard reorder step/drop/cancel): crisp FLIP slide.
          if (!reduced && active === null) {
            for (const item of items) {
              const id = item.getAttribute(SORTABLE_ITEM_ATTR);
              const beforeTop = id !== null ? restingTops.get(id) : undefined;

              if (beforeTop === undefined) {
                continue;
              }

              const current = readMatrix(item, view);
              const deltaY = beforeTop + current.y - item.offsetTop;

              cancelAnimations(item);

              if (Math.abs(deltaY) >= 1) {
                runAnimation(
                  item,
                  [{ transform: `translate3d(0px, ${deltaY}px, 0)` }, { transform: "translate3d(0px, 0px, 0)" }],
                  KEYBOARD_FLIP_MS,
                  () => undefined,
                );
              }
            }
          }

          rememberTops();
        };

        rememberTops();

        yield* Effect.acquireRelease(
          Effect.sync(() => {
            list.addEventListener("pointerdown", onPointerDown);
          }),
          () =>
            Effect.sync(() => {
              list.removeEventListener("pointerdown", onPointerDown);

              if (active !== null) {
                finishDrag(active, false);
              }

              cancelAllSettling();
            }),
        );

        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            disabled = next.disabled;

            if (disabled && active !== null) {
              finishDrag(active, false);
            }

            if (!sameIds(next.items, lastItems)) {
              lastItems = next.items;
              reconcileOrderChange();
            }
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);
