import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Html from "effect/ui/html/Html";
import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { Dialog } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { IconChevronLeft, IconChevronRight, IconMessage, IconMinus, IconPlus, IconX } from "@/components/icons.ts";
import { m } from "@/paraglide/messages.js";
import { EntryBadge, entryLabelText, PickControl, ScoreControl } from "./BallotControls.ts";
import {
  type BallotEntry,
  entryImageUrl,
  isSinglePick,
  padEntry,
  prefetchEntry,
  stepScore,
} from "./BallotView.logic.ts";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;

const clampZoom = (next: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(next.toFixed(2))));

type LightboxStageEvent =
  | { readonly kind: "toggleChrome" }
  | { readonly kind: "step"; readonly delta: -1 | 1 }
  | { readonly kind: "zoom"; readonly value: number }
  | { readonly kind: "pan"; readonly x: number; readonly y: number };

const BallotLightboxStageMount = Mount.makeStream(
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

const LightboxMessage = UiSchema.TaggedEnum({
  ResetView: {},
  StageEvent: { event: trustedJson<LightboxStageEvent>() },
  SetZoom: { value: Schema.Number },
  Closed: {},
  SteppedIndex: { index: Schema.Number },
  ScoreKeyPressed: { score: Schema.NullOr(Schema.Number) },
  SteppedScore: { delta: Schema.Literals([-1, 1]) },
  PressedSave: {},
  PressedPick: {},
  PressedFavorite: {},
  Voted: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvoted: { entryId: Schema.String },
  ToggledSaved: { entryId: Schema.String },
});

export const BallotLightboxEvents = UiSchema.TaggedEnum({
  IndexChanged: { index: Schema.Number },
  Close: {},
  Vote: { entryId: Schema.String, body: trustedJson<{ value?: number; favorite?: boolean; note?: string | null }>() },
  Unvote: { entryId: Schema.String },
  ToggleSaved: { entryId: Schema.String },
});

export const BallotLightbox = Html.component({
  name: "BallotLightbox",
  props: Schema.Struct({
    open: Schema.Boolean,
    isSeries: Schema.Boolean,
    entries: trustedJson<ReadonlyArray<BallotEntry>>(),
    activeIndex: Schema.Number,
    rules: trustedJson<RoundRules>(),
    votesById: trustedJson<ReadonlyMap<string, BallotVote>>(),
    votedCount: Schema.Number,
    savedIds: trustedJson<ReadonlySet<string>>(),
    locked: Schema.Boolean,
  }),
  model: Schema.Struct({
    chromeVisible: Schema.Boolean,
    zoom: Schema.Number,
    panX: Schema.Number,
    panY: Schema.Number,
  }),
  message: LightboxMessage,
  events: BallotLightboxEvents,
}).make({
  init: () => ({
    chromeVisible: true,
    zoom: 1,
    panX: 0,
    panY: 0,
  }),
  onPropsChange: (props, previous) => {
    const prevId = previous.entries[previous.activeIndex]?.id ?? null;
    const nextId = props.entries[props.activeIndex]?.id ?? null;

    if (nextId !== prevId || (!props.open && previous.open)) {
      return LightboxMessage.ResetView();
    }

    return undefined;
  },
  subscriptions: ({ props }) => {
    const current = props.entries[props.activeIndex] ?? null;

    if (!props.open || current === null) {
      return [];
    }

    const hasPrev = props.activeIndex > 0;
    const hasNext = props.activeIndex < props.entries.length - 1;
    const ratingActive = !props.locked && props.rules.method === "rating";
    const pickActive = !props.locked && props.rules.method === "pick";

    const rows: Array<HtmlKeyboard.Shortcut<typeof LightboxMessage.Type>> = [
      { key: "f", message: LightboxMessage.Closed(), whileModal: true },
    ];

    if (hasPrev) {
      rows.push({
        key: "ArrowLeft",
        message: LightboxMessage.SteppedIndex({ index: props.activeIndex - 1 }),
        whileModal: true,
      });
    }

    if (hasNext) {
      rows.push({
        key: "ArrowRight",
        message: LightboxMessage.SteppedIndex({ index: props.activeIndex + 1 }),
        whileModal: true,
      });
    }

    if (!props.locked) {
      rows.push({ key: "b", message: LightboxMessage.PressedSave(), whileModal: true });
    }

    if (ratingActive) {
      for (const score of [1, 2, 3, 4, 5]) {
        rows.push({ key: String(score), message: LightboxMessage.ScoreKeyPressed({ score }), whileModal: true });
      }

      if (props.rules.method === "rating" && props.rules.scale === 10) {
        for (const score of [6, 7, 8, 9]) {
          rows.push({ key: String(score), message: LightboxMessage.ScoreKeyPressed({ score }), whileModal: true });
        }

        rows.push({ key: "0", message: LightboxMessage.ScoreKeyPressed({ score: 10 }), whileModal: true });
      } else {
        rows.push({ key: "0", message: LightboxMessage.ScoreKeyPressed({ score: null }), whileModal: true });
      }

      rows.push(
        { key: "Backspace", message: LightboxMessage.ScoreKeyPressed({ score: null }), whileModal: true },
        { key: "[", message: LightboxMessage.SteppedScore({ delta: -1 }), whileModal: true },
        { key: "]", message: LightboxMessage.SteppedScore({ delta: 1 }), whileModal: true },
      );
    }

    if (pickActive) {
      rows.push({ key: "s", message: LightboxMessage.PressedPick(), whileModal: true });
    }

    if (!props.locked && props.rules.favorite) {
      rows.push({ key: "w", message: LightboxMessage.PressedFavorite(), whileModal: true });
    }

    return [HtmlSubscription.keySequences(rows)];
  },
  update: {
    ResetView: ($) => $.evolve({ zoom: 1, panX: 0, panY: 0, chromeVisible: true }),
    StageEvent: ($, { event }) => {
      if (event.kind === "toggleChrome") {
        return $.evolve({ chromeVisible: !$.model.chromeVisible });
      }

      if (event.kind === "zoom") {
        const clamped = clampZoom(event.value);

        return clamped === 1 ? $.evolve({ zoom: 1, panX: 0, panY: 0 }) : $.evolve({ zoom: clamped });
      }

      if (event.kind === "pan") {
        return $.evolve({ panX: event.x, panY: event.y });
      }

      return $.emit(BallotLightboxEvents.IndexChanged({ index: $.props.activeIndex + event.delta }));
    },
    SetZoom: ($, { value }) => {
      const clamped = clampZoom(value);

      return clamped === 1 ? $.evolve({ zoom: 1, panX: 0, panY: 0 }) : $.evolve({ zoom: clamped });
    },
    Closed: ($) => $.evolve({ zoom: 1, panX: 0, panY: 0, chromeVisible: true }).emit(BallotLightboxEvents.Close()),
    SteppedIndex: ($, { index }) => $.emit(BallotLightboxEvents.IndexChanged({ index })),
    ScoreKeyPressed: ($, { score }) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || $.props.rules.method !== "rating") {
        return $.model;
      }

      const currentValue = $.props.votesById.get(current.id)?.value ?? null;

      if (score === null || score === currentValue) {
        return $.emit(BallotLightboxEvents.Unvote({ entryId: current.id }));
      }

      return $.emit(BallotLightboxEvents.Vote({ entryId: current.id, body: { value: score } }));
    },
    SteppedScore: ($, { delta }) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || $.props.rules.method !== "rating") {
        return $.model;
      }

      const next = stepScore($.props.votesById.get(current.id)?.value ?? null, delta, $.props.rules.scale);

      if (next === null) {
        return $.emit(BallotLightboxEvents.Unvote({ entryId: current.id }));
      }

      return $.emit(BallotLightboxEvents.Vote({ entryId: current.id, body: { value: next } }));
    },
    PressedSave: ($) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked) {
        return $.model;
      }

      return $.emit(BallotLightboxEvents.ToggleSaved({ entryId: current.id }));
    },
    PressedPick: ($) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || $.props.rules.method !== "pick") {
        return $.model;
      }

      if (isSinglePick($.props.rules)) {
        return $.emit(BallotLightboxEvents.ToggleSaved({ entryId: current.id }));
      }

      if ($.props.votesById.has(current.id)) {
        return $.emit(BallotLightboxEvents.Unvote({ entryId: current.id }));
      }

      if ($.props.votedCount < $.props.rules.max_votes) {
        return $.emit(BallotLightboxEvents.Vote({ entryId: current.id, body: {} }));
      }

      return $.model;
    },
    PressedFavorite: ($) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || !$.props.rules.favorite) {
        return $.model;
      }

      const vote = $.props.votesById.get(current.id);

      if ($.props.rules.method === "rating") {
        if (!vote) {
          return $.model;
        }
      } else if (!vote && $.props.votedCount >= $.props.rules.max_votes) {
        return $.model;
      }

      return $.emit(BallotLightboxEvents.Vote({ entryId: current.id, body: { favorite: !(vote?.favorite ?? false) } }));
    },
    Voted: ($, { entryId, body }) => $.emit(BallotLightboxEvents.Vote({ entryId, body })),
    Unvoted: ($, { entryId }) => $.emit(BallotLightboxEvents.Unvote({ entryId })),
    ToggledSaved: ($, { entryId }) => $.emit(BallotLightboxEvents.ToggleSaved({ entryId })),
  },
  view: (h, model) => {
    const { open, isSeries, entries, activeIndex, rules, votesById, votedCount, savedIds, locked } = h.props;
    const current = entries[activeIndex] ?? null;
    const hasPrev = activeIndex > 0;
    const hasNext = activeIndex < entries.length - 1;
    const vote = current ? votesById.get(current.id) : undefined;
    const saved = current ? savedIds.has(current.id) : false;

    return Dialog(h, {
      key: "ballot-lightbox",
      props: { open: open && current !== null },
      onEmit: {
        RequestedOpen: () => undefined,
        RequestedClose: () => LightboxMessage.Closed(),
        Settled: () => undefined,
      },
      view: (dialog) =>
        h.div.style({ display: "contents" }).children(
          dialog.portal(h.div)?.children(
            dialog.backdrop(
              h.div
                .attr("data-slot", "dialog-backdrop")
                .class(
                  "fixed inset-0 z-50 bg-black! transition-opacity! duration-180! ease-(--ease-snappy)! data-[ending-style]:opacity-0! data-[starting-style]:opacity-0!",
                ),
            ),
            dialog
              .popup(
                h.div
                  .attr("data-slot", "dialog-content")
                  .class(
                    "fixed! inset-0! z-50 m-0! flex h-dvh! max-h-none! w-screen! max-w-none! translate-0! flex-col rounded-none! border-0! bg-black! p-0! text-white shadow-none! transition-[opacity,scale]! duration-180! ease-(--ease-snappy)! data-[ending-style]:opacity-0! data-[starting-style]:opacity-0! motion-safe:data-[ending-style]:scale-[0.98]! motion-safe:data-[starting-style]:scale-[0.98]! motion-reduce:scale-100!",
                  ),
              )
              .children(
                current
                  ? [
                      h.header
                        .class(
                          `absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-3 bg-linear-to-b from-black/80 via-black/45 to-transparent px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-6 transition-opacity duration-180 ease-(--ease-snappy) ${
                            model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                          }`,
                        )
                        .children(
                          h.div
                            .class("flex min-w-0 items-center gap-3")
                            .children(
                              dialog
                                .title(
                                  h.h2
                                    .attr("data-slot", "dialog-title")
                                    .class("min-w-0 truncate text-sm font-medium text-white"),
                                )
                                .children(EntryBadge(h, { entry: current, isSeries, dark: true })),
                              h.span
                                .class("shrink-0 font-mono text-xs text-white/55 tabular-nums")
                                .children(`${padEntry(activeIndex + 1)}/${padEntry(entries.length)}`),
                              vote?.note
                                ? h.span
                                    .class(
                                      "hidden items-center gap-1 rounded-full bg-white/12 px-2 py-0.5 text-[0.6875rem] text-white/80 sm:inline-flex",
                                    )
                                    .children(IconMessage(h, { size: 12 }), m.vote_note_label())
                                : null,
                            ),
                          h.div.class("flex shrink-0 items-center gap-1.5").children(
                            h.div
                              .class("hidden items-center gap-1 rounded-full bg-white/10 p-1 backdrop-blur-md sm:flex")
                              .children(
                                h.button
                                  .attr("type", "button")
                                  .attr("aria-label", m.vote_zoom_out())
                                  .disabled(model.zoom <= MIN_ZOOM)
                                  .class(
                                    "flex size-7 items-center justify-center rounded-full text-white transition-colors duration-150 ease-(--ease-snappy) disabled:opacity-35 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/15",
                                  )
                                  .on("click", LightboxMessage.SetZoom({ value: model.zoom / 1.4 }))
                                  .children(IconMinus(h, { size: 14 })),
                                h.button
                                  .attr("type", "button")
                                  .attr("aria-label", m.vote_zoom_reset())
                                  .class("min-w-11 px-1 text-center font-mono text-xs text-white/85 tabular-nums")
                                  .on("click", LightboxMessage.SetZoom({ value: 1 }))
                                  .children(`${Math.round(model.zoom * 100)}%`),
                                h.button
                                  .attr("type", "button")
                                  .attr("aria-label", m.vote_zoom_in())
                                  .disabled(model.zoom >= MAX_ZOOM)
                                  .class(
                                    "flex size-7 items-center justify-center rounded-full text-white transition-colors duration-150 ease-(--ease-snappy) disabled:opacity-35 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/15",
                                  )
                                  .on("click", LightboxMessage.SetZoom({ value: model.zoom * 1.4 }))
                                  .children(IconPlus(h, { size: 14 })),
                              ),
                            dialog
                              .close(
                                h.button
                                  .attr("data-slot", "dialog-close")
                                  .attr("aria-label", m.vote_exit_fullscreen())
                                  .class(
                                    "flex size-9 items-center justify-center rounded-full border-0 bg-white/12 text-white shadow-none backdrop-blur-md transition-[scale,background-color] delay-0 duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22",
                                  ),
                              )
                              .children(IconX(h, { size: 18 })),
                          ),
                        ),
                      h.div
                        .class(
                          "relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden px-3 py-16 select-none",
                        )
                        .onMount(
                          BallotLightboxStageMount({
                            activeIndex,
                            hasPrev,
                            hasNext,
                            zoom: model.zoom,
                            panX: model.panX,
                            panY: model.panY,
                            entries,
                            isSeries,
                          }).pipe(Mount.map((event) => LightboxMessage.StageEvent({ event }))),
                        )
                        .children(
                          h.img
                            .key(current.id)
                            .attrs({
                              src: entryImageUrl(current, isSeries, "full"),
                              alt: entryLabelText(current, isSeries),
                              draggable: "false",
                              decoding: "async",
                              fetchpriority: "high",
                            })
                            .style({
                              transform: `translate3d(${model.panX}px, ${model.panY}px, 0) scale(${model.zoom})`,
                            })
                            .class(
                              "max-h-full max-w-full object-contain motion-safe:transition-transform motion-safe:duration-180 motion-safe:ease-(--ease-snappy)",
                            ),
                          hasPrev
                            ? h.button
                                .attr("type", "button")
                                .attr("aria-label", isSeries ? m.vote_prev_series() : m.vote_prev_photo())
                                .class(
                                  `absolute left-3 hidden size-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] sm:flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                                    model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                                  }`,
                                )
                                .on("click", LightboxMessage.SteppedIndex({ index: activeIndex - 1 }))
                                .children(IconChevronLeft(h, { size: 22 }))
                            : null,
                          hasNext
                            ? h.button
                                .attr("type", "button")
                                .attr("aria-label", isSeries ? m.vote_next_series() : m.vote_next_photo())
                                .class(
                                  `absolute right-3 hidden size-11 items-center justify-center rounded-full bg-white/12 text-white backdrop-blur-md transition-[opacity,scale,background-color] duration-150 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[opacity,background-color] sm:flex [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/22 ${
                                    model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                                  }`,
                                )
                                .on("click", LightboxMessage.SteppedIndex({ index: activeIndex + 1 }))
                                .children(IconChevronRight(h, { size: 22 }))
                            : null,
                        ),
                      h.footer
                        .class(
                          `absolute inset-x-0 bottom-0 z-20 bg-linear-to-t from-black/85 via-black/55 to-transparent px-4 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))] transition-opacity duration-180 ease-(--ease-snappy) ${
                            model.chromeVisible ? "opacity-100" : "pointer-events-none opacity-0"
                          }`,
                        )
                        .children(
                          h.div.class("mx-auto flex w-full max-w-2xl flex-col gap-3").children(
                            h.div.class("rounded-2xl border border-white/12 bg-black/55 p-3 backdrop-blur-xl").children(
                              rules.method === "rating"
                                ? ScoreControl(h, {
                                    entry: current,
                                    scale: rules.scale,
                                    value: vote?.value ?? null,
                                    favoriteAllowed: rules.favorite,
                                    isFavorite: vote?.favorite === true,
                                    saved,
                                    disabled: locked,
                                    dark: true,
                                    compact: true,
                                    onChange: (next) =>
                                      next === null
                                        ? LightboxMessage.Unvoted({ entryId: current.id })
                                        : LightboxMessage.Voted({ entryId: current.id, body: { value: next } }),
                                    onToggleFavorite: (favorite) =>
                                      LightboxMessage.Voted({ entryId: current.id, body: { favorite } }),
                                    onToggleSaved: LightboxMessage.ToggledSaved({ entryId: current.id }),
                                  })
                                : PickControl(h, {
                                    entry: current,
                                    rules,
                                    vote,
                                    votedCount,
                                    saved,
                                    disabled: locked,
                                    dark: true,
                                    isSeries,
                                    onPick: LightboxMessage.Voted({ entryId: current.id, body: {} }),
                                    onUnpick: LightboxMessage.Unvoted({ entryId: current.id }),
                                    onToggleFavorite: (favorite) =>
                                      LightboxMessage.Voted({ entryId: current.id, body: { favorite } }),
                                    onToggleSaved: LightboxMessage.ToggledSaved({ entryId: current.id }),
                                  }),
                            ),
                            h.div
                              .class(
                                "hidden flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-[0.6875rem] text-white/50 sm:flex",
                              )
                              .children(
                                h.span(`← → ${m.vote_shortcut_navigate()}`),
                                rules.method === "rating"
                                  ? h.span(`${rules.scale === 10 ? "1–0" : "1–5"} ${m.vote_shortcut_rate()}`)
                                  : !isSinglePick(rules)
                                    ? h.span(`S ${m.vote_shortcut_pick()}`)
                                    : null,
                                rules.favorite ? h.span(`W ${m.vote_shortcut_favorite()}`) : null,
                                h.span(`B ${m.vote_shortcut_save()}`),
                                h.span(`F / Esc ${m.vote_exit_fullscreen()}`),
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
