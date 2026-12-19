import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import type * as HtmlKeyboard from "effect/ui/html/HtmlKeyboard";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import { Dialog } from "effect/ui/kit";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotStar, BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { RoundRanking } from "@/api/rounds.ts";
import { IconChevronLeft, IconChevronRight, IconMessage, IconMinus, IconPlus, IconX } from "@/components/icons.ts";
import { m } from "@/paraglide/messages.js";
import {
  BallotLightboxStageMount,
  clampZoom,
  type LightboxStageEvent,
  MAX_ZOOM,
  MIN_ZOOM,
} from "./ballot/BallotLightboxStageMount.ts";
import type { VoteBody } from "./ballot/BallotView.def.ts";
import { EntryBadge, entryLabelText, PickControl, StarCullControl } from "./BallotControls.ts";
import { type BallotEntry, entryImageUrl, isFavoriteVote, padEntry, stepStar } from "./BallotView.logic.ts";

const LightboxMessage = UiSchema.TaggedEnum({
  ResetView: {},
  StageEvent: { event: trustedJson<LightboxStageEvent>() },
  SetZoom: { value: Schema.Number },
  Closed: {},
  SteppedIndex: { index: Schema.Number },
  StarKeyPressed: { stars: Schema.NullOr(Schema.Number) },
  SteppedStar: { delta: Schema.Literals([-1, 1]) },
  PressedSave: {},
  PressedPick: {},
  PressedFavorite: {},
  Voted: { entryId: Schema.String, body: trustedJson<VoteBody>() },
  Unvoted: { entryId: Schema.String },
  SetStar: { entryId: Schema.String, stars: Schema.NullOr(Schema.Number) },
  ToggledSaved: { entryId: Schema.String },
  RequestedSubmit: {},
});

export const BallotLightboxEvents = UiSchema.TaggedEnum({
  IndexChanged: { index: Schema.Number },
  Close: {},
  Vote: { entryId: Schema.String, body: trustedJson<VoteBody>() },
  Unvote: { entryId: Schema.String },
  SetStar: { entryId: Schema.String, stars: Schema.NullOr(Schema.Number) },
  ToggleSaved: { entryId: Schema.String },
  RequestSubmit: {},
});

export const BallotLightbox = Html.component({
  name: "BallotLightbox",
  props: Schema.Struct({
    open: Schema.Boolean,
    isJury: Schema.Boolean,
    isSeries: Schema.Boolean,
    entries: trustedJson<ReadonlyArray<BallotEntry>>(),
    activeIndex: Schema.Number,
    shortlistSize: Schema.Number,
    ranking: trustedJson<RoundRanking>(),
    votes: trustedJson<ReadonlyArray<BallotVote>>(),
    stars: trustedJson<ReadonlyArray<BallotStar>>(),
    savedIds: Schema.Array(Schema.String),
    locked: Schema.Boolean,
    errorMessage: Schema.NullOr(Schema.String),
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

    if (props.open && nextId === null) {
      return LightboxMessage.Closed();
    }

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
    const single = props.shortlistSize === 1;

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
      if (props.isJury) {
        for (const stars of [1, 2, 3, 4, 5]) {
          rows.push({ key: String(stars), message: LightboxMessage.StarKeyPressed({ stars }), whileModal: true });
        }

        rows.push(
          { key: "0", message: LightboxMessage.StarKeyPressed({ stars: null }), whileModal: true },
          { key: "Backspace", message: LightboxMessage.StarKeyPressed({ stars: null }), whileModal: true },
          { key: "[", message: LightboxMessage.SteppedStar({ delta: -1 }), whileModal: true },
          { key: "]", message: LightboxMessage.SteppedStar({ delta: 1 }), whileModal: true },
        );
      } else {
        rows.push({ key: "b", message: LightboxMessage.PressedSave(), whileModal: true });
      }

      if (!single) {
        rows.push({ key: "s", message: LightboxMessage.PressedPick(), whileModal: true });
      }

      if (props.ranking === "favorite") {
        rows.push({ key: "w", message: LightboxMessage.PressedFavorite(), whileModal: true });
      }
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
    StarKeyPressed: ($, { stars }) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || !$.props.isJury) {
        return $.model;
      }

      const currentStars = $.props.stars.find((item) => item.entry_id === current.id)?.stars ?? null;

      return $.emit(
        BallotLightboxEvents.SetStar({
          entryId: current.id,
          stars: stars === null || stars === currentStars ? null : stars,
        }),
      );
    },
    SteppedStar: ($, { delta }) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || !$.props.isJury) {
        return $.model;
      }

      const currentStars = $.props.stars.find((item) => item.entry_id === current.id)?.stars ?? null;

      return $.emit(BallotLightboxEvents.SetStar({ entryId: current.id, stars: stepStar(currentStars, delta) }));
    },
    PressedSave: ($) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || $.props.isJury) {
        return $.model;
      }

      return $.emit(BallotLightboxEvents.ToggleSaved({ entryId: current.id }));
    },
    PressedPick: ($) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || $.props.shortlistSize === 1) {
        return $.model;
      }

      if ($.props.votes.some((item) => item.entry_id === current.id)) {
        return $.emit(BallotLightboxEvents.Unvote({ entryId: current.id }));
      }

      if ($.props.votes.length < $.props.shortlistSize) {
        return $.emit(BallotLightboxEvents.Vote({ entryId: current.id, body: {} }));
      }

      return $.model;
    },
    PressedFavorite: ($) => {
      const current = $.props.entries[$.props.activeIndex];

      if (!current || $.props.locked || $.props.ranking !== "favorite") {
        return $.model;
      }

      const vote = $.props.votes.find((item) => item.entry_id === current.id);

      if (!vote && $.props.votes.length >= $.props.shortlistSize) {
        return $.model;
      }

      return $.emit(
        BallotLightboxEvents.Vote({
          entryId: current.id,
          body: { favorite: !isFavoriteVote(vote, $.props.ranking) },
        }),
      );
    },
    Voted: ($, { entryId, body }) => $.emit(BallotLightboxEvents.Vote({ entryId, body })),
    Unvoted: ($, { entryId }) => $.emit(BallotLightboxEvents.Unvote({ entryId })),
    SetStar: ($, { entryId, stars }) => $.emit(BallotLightboxEvents.SetStar({ entryId, stars })),
    ToggledSaved: ($, { entryId }) => $.emit(BallotLightboxEvents.ToggleSaved({ entryId })),
    RequestedSubmit: ($) =>
      $.evolve({ zoom: 1, panX: 0, panY: 0, chromeVisible: true }).emit(BallotLightboxEvents.RequestSubmit()),
  },
  view: (h, model) => {
    const {
      open,
      isJury,
      isSeries,
      entries,
      activeIndex,
      shortlistSize,
      ranking,
      votes,
      stars,
      savedIds: savedIdList,
      locked,
      errorMessage,
    } = h.props;

    const votedCount = votes.length;
    const single = shortlistSize === 1;
    const current = entries[activeIndex] ?? null;
    const hasPrev = activeIndex > 0;
    const hasNext = activeIndex < entries.length - 1;
    const vote = current ? votes.find((item) => item.entry_id === current.id) : undefined;
    const currentStars = current && isJury ? (stars.find((item) => item.entry_id === current.id)?.stars ?? null) : null;
    const saved = current ? !isJury && savedIdList.includes(current.id) : false;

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
                            errorMessage
                              ? h.div
                                  .attr("role", "alert")
                                  .class(
                                    "mx-auto rounded-full bg-safelight px-3.5 py-1.5 text-center text-xs font-medium text-white shadow-lg",
                                  )
                                  .children(errorMessage)
                              : null,
                            h.div
                              .class(
                                "flex flex-col gap-2.5 rounded-2xl border border-white/12 bg-black/55 p-3 backdrop-blur-xl",
                              )
                              .children(
                                isJury
                                  ? h.div.class("border-b border-white/10 pb-2").children(
                                      StarCullControl(h, {
                                        entry: current,
                                        stars: currentStars,
                                        disabled: locked,
                                        dark: true,
                                        onChange: (next) =>
                                          LightboxMessage.SetStar({ entryId: current.id, stars: next }),
                                      }),
                                    )
                                  : null,
                                PickControl(h, {
                                  entry: current,
                                  shortlistSize,
                                  ranking,
                                  isJury,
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
                                  onToggleSaved: isJury
                                    ? undefined
                                    : LightboxMessage.ToggledSaved({ entryId: current.id }),
                                  onRequestSingleSubmit: single ? LightboxMessage.RequestedSubmit() : undefined,
                                }),
                              ),
                            h.div
                              .class(
                                "hidden flex-wrap items-center justify-center gap-x-4 gap-y-1 font-mono text-[0.6875rem] text-white/50 sm:flex",
                              )
                              .children(
                                h.span(`← → ${m.vote_shortcut_navigate()}`),
                                isJury ? h.span(`1–5 ${m.vote_shortcut_stars()}`) : null,
                                !single ? h.span(`S ${m.vote_shortcut_pick()}`) : null,
                                ranking === "favorite" ? h.span(`W ${m.vote_shortcut_favorite()}`) : null,
                                !isJury ? h.span(`B ${m.vote_shortcut_save()}`) : null,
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
