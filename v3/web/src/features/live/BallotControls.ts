import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import type { BallotVote } from "@/api/ballots.ts";
import { trustedJson } from "@/api/client.ts";
import type { RoundRules } from "@/api/rounds.ts";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconCheck,
  IconCrown,
  IconCrownFilled,
  IconMessage,
  IconStar,
  IconStarFilled,
} from "@/components/icons.ts";
import { UiButton, UiTextarea } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { m } from "@/paraglide/messages.js";
import { type BallotEntry, coverPhoto, isSinglePick, padEntry } from "./BallotView.logic.ts";

const renderToggleButton = <M>(
  h: Html.H<M>,
  opts: {
    readonly pressed: boolean;
    readonly disabled?: boolean | undefined;
    readonly "aria-label"?: string | undefined;
    readonly title?: string | undefined;
    readonly class: string;
    readonly onClick: M;
    readonly children: ReadonlyArray<UiChild<M>>;
  },
) => {
  let btn = h.button
    .attr("type", "button")
    .attr("data-slot", "toggle")
    .attr("aria-pressed", opts.pressed ? "true" : "false")
    .class(opts.class);

  if (opts.pressed) {
    btn = btn.attr("data-pressed", "");
  }

  if (opts["aria-label"]) {
    btn = btn.attr("aria-label", opts["aria-label"]);
  }

  if (opts.title) {
    btn = btn.attr("title", opts.title);
  }

  if (opts.disabled) {
    btn = btn.disabled(true).attr("data-disabled", "");
  } else {
    btn = btn.on("click", opts.onClick);
  }

  return btn.children(...opts.children);
};

export const ScoreControl = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly scale: 5 | 10;
    readonly value: number | null;
    readonly favoriteAllowed?: boolean | undefined;
    readonly isFavorite?: boolean | undefined;
    readonly saved?: boolean | undefined;
    readonly disabled: boolean;
    readonly dark?: boolean | undefined;
    readonly compact?: boolean | undefined;
    readonly onChange: (next: number | null) => M;
    readonly onToggleFavorite?: ((next: boolean) => M) | undefined;
    readonly onToggleSaved?: M | undefined;
  },
) => {
  const {
    entry,
    scale,
    value,
    favoriteAllowed = false,
    isFavorite = false,
    saved = false,
    disabled,
    dark = false,
    compact = false,
    onChange,
    onToggleFavorite,
    onToggleSaved,
  } = opts;

  const label = m.vote_entry({ n: entry.number });

  const favoriteButton =
    favoriteAllowed && onToggleFavorite
      ? renderToggleButton(h, {
          "aria-label": m.vote_favorite_for({ entry: label }),
          title: isFavorite ? m.vote_favorite_marked() : m.vote_mark_favorite(),
          pressed: isFavorite,
          disabled: disabled || value === null,
          onClick: onToggleFavorite(!isFavorite),
          class: `inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) disabled:opacity-40 motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,border-color,color] ${
            dark
              ? isFavorite
                ? "border-golden-hour bg-golden-hour text-black"
                : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
              : isFavorite
                ? "border-golden-hour/50 bg-golden-hour/15 text-golden-hour-ink"
                : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
          }`,
          children: [
            isFavorite
              ? IconCrownFilled(h, { size: 15, class: dark ? "text-black" : "text-golden-hour" })
              : IconCrown(h, { size: 15 }),
            h.span(isFavorite ? m.vote_favorite_marked() : m.vote_mark_favorite()),
          ],
        })
      : null;

  const bookmarkButton =
    onToggleSaved !== undefined && !disabled
      ? renderToggleButton(h, {
          "aria-label": m.vote_save_for({ entry: label }),
          title: saved ? m.vote_saved_maybe() : m.vote_save_maybe(),
          pressed: saved,
          onClick: onToggleSaved,
          class: `inline-flex size-9! shrink-0 items-center justify-center rounded-full border p-0! transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,border-color,color] ${
            dark
              ? saved
                ? "border-white bg-white text-black"
                : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
              : saved
                ? "border-blue-hour/40 bg-blue-hour/12 text-blue-hour-ink"
                : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
          }`,
          children: [saved ? IconBookmarkFilled(h, { size: 16 }) : IconBookmark(h, { size: 16 })],
        })
      : null;

  if (scale === 10) {
    let ratingGroup = h.div
      .attr("role", "radiogroup")
      .attr("data-slot", "rating")
      .attr("aria-label", m.vote_rating_for({ entry: label }))
      .class(`grid! w-full gap-1.5 ${compact ? "grid-cols-5 sm:grid-cols-10" : "grid-cols-5"}`);

    if (disabled) {
      ratingGroup = ratingGroup.attr("data-disabled", "");
    }

    return h.div.class("flex flex-col gap-2").children(
      ratingGroup.children(
        ...Array.from({ length: 10 }, (_, idx) => {
          const score = idx + 1;
          const active = value === score;
          const filled = value !== null && score <= value;

          const surface = dark
            ? active
              ? "border-golden-hour bg-golden-hour text-black"
              : filled
                ? "border-golden-hour/40 bg-golden-hour/20 text-white"
                : "border-white/15 bg-white/8 text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/15"
            : active
              ? "border-foreground bg-foreground text-background"
              : filled
                ? "border-golden-hour/40 bg-golden-hour/14 text-golden-hour-ink"
                : "border-border bg-muted/60 text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:border-foreground/30";

          let item = h.button
            .key(String(score))
            .attr("type", "button")
            .attr("role", "radio")
            .attr("data-slot", "rating-item")
            .attr("aria-checked", active ? "true" : "false")
            .attr("aria-label", m.vote_score_of({ value: score, scale: 10 }))
            .class("block! h-10! w-full! before:content-none!");

          if (disabled) {
            item = item.disabled(true);
          } else {
            item = item.on("click", onChange(active ? null : score));
          }

          return item.children(
            h.span
              .attr("aria-hidden", "true")
              .class(
                `flex h-10 w-full items-center justify-center rounded-xl border font-mono text-sm font-medium tabular-nums transition-[background-color,border-color,color,scale] duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${surface}`,
              )
              .children(String(score)),
          );
        }),
      ),
      h.div.class("flex items-center justify-between gap-2 text-xs").children(
        h.span
          .class(`font-mono tabular-nums ${dark ? "text-white/70" : "text-muted-foreground"}`)
          .children(value !== null ? m.vote_score_of({ value, scale }) : m.vote_unrated()),
        h.div.class("flex items-center gap-2").children(
          value !== null && !disabled
            ? h.button
                .attr("type", "button")
                .class(
                  `rounded-full px-2 py-0.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                    dark
                      ? "text-white/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                      : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
                  }`,
                )
                .on("click", onChange(null))
                .children(m.vote_clear_rating())
            : null,
          favoriteButton,
          bookmarkButton,
        ),
      ),
    );
  }

  let fiveStarGroup = h.div
    .attr("role", "radiogroup")
    .attr("data-slot", "rating")
    .attr("aria-label", m.vote_rating_for({ entry: label }))
    .class("flex items-center gap-0.5");

  if (disabled) {
    fiveStarGroup = fiveStarGroup.attr("data-disabled", "");
  }

  return h.div.class("flex flex-wrap items-center justify-between gap-3").children(
    fiveStarGroup.children(
      ...Array.from({ length: 5 }, (_, idx) => {
        const score = idx + 1;
        const active = value === score;
        const lit = value !== null && score <= value;

        let item = h.button
          .key(String(score))
          .attr("type", "button")
          .attr("role", "radio")
          .attr("data-slot", "rating-item")
          .attr("aria-checked", active ? "true" : "false")
          .attr("aria-label", m.vote_score_of({ value: score, scale: 5 }))
          .class(
            "flex! size-10! items-center justify-center rounded-full transition-[scale,background-color] delay-0 duration-140 ease-(--ease-snappy) before:content-none! motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-foreground/6",
          );

        if (disabled) {
          item = item.disabled(true);
        } else {
          item = item.on("click", onChange(active ? null : score));
        }

        return item.children(
          h.span
            .attr("aria-hidden", "true")
            .class("flex items-center justify-center")
            .children(
              lit
                ? IconStarFilled(h, { size: 26, class: "text-golden-hour" })
                : IconStar(h, { size: 26, stroke: 1.6, class: dark ? "text-white/35" : "text-muted-foreground/45" }),
            ),
        );
      }),
    ),
    h.div.class("flex items-center gap-2").children(
      h.span
        .class(`font-mono text-xs tabular-nums ${dark ? "text-white/70" : "text-muted-foreground"}`)
        .children(value !== null ? m.vote_score_of({ value, scale }) : m.vote_unrated()),
      value !== null && !disabled
        ? h.button
            .attr("type", "button")
            .class(
              `rounded-full px-2 py-0.5 text-xs font-medium transition-colors duration-150 ease-(--ease-snappy) ${
                dark
                  ? "text-white/60 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                  : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
              }`,
            )
            .on("click", onChange(null))
            .children(m.vote_clear_rating())
        : null,
      favoriteButton,
      bookmarkButton,
    ),
  );
};

export const PickControl = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly rules: Extract<RoundRules, { method: "pick" }>;
    readonly vote: BallotVote | undefined;
    readonly votedCount: number;
    readonly saved: boolean;
    readonly disabled: boolean;
    readonly dark?: boolean | undefined;
    readonly isSeries?: boolean | undefined;
    readonly onPick: M;
    readonly onUnpick: M;
    readonly onToggleFavorite: (next: boolean) => M;
    readonly onToggleSaved: M;
    readonly onRequestSingleSubmit?: M | undefined;
  },
) => {
  const {
    entry,
    rules,
    vote,
    votedCount,
    saved,
    disabled,
    dark = false,
    isSeries = false,
    onPick,
    onUnpick,
    onToggleFavorite,
    onToggleSaved,
    onRequestSingleSubmit,
  } = opts;

  const label = m.vote_entry({ n: entry.number });
  const picked = vote !== undefined;
  const isFavorite = vote?.favorite === true;
  const single = isSinglePick(rules);
  const full = !single && !picked && votedCount >= rules.max_votes;
  const chooseLabel = isSeries ? m.vote_choose_series() : m.vote_choose_photo();
  const chosenLabel = isSeries ? m.vote_chosen_series() : m.vote_chosen_photo();

  const bookmarkButton = !disabled
    ? renderToggleButton(h, {
        "aria-label": m.vote_save_for({ entry: label }),
        title: saved ? m.vote_saved_maybe() : m.vote_save_maybe(),
        pressed: saved,
        onClick: onToggleSaved,
        class: `inline-flex size-11! shrink-0 items-center justify-center rounded-full border p-0! transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.96] motion-reduce:transition-[background-color,border-color,color] ${
          dark
            ? saved
              ? "border-white bg-white text-black"
              : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
            : saved
              ? "border-blue-hour/40 bg-blue-hour/12 text-blue-hour-ink"
              : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
        }`,
        children: [saved ? IconBookmarkFilled(h, { size: 18 }) : IconBookmark(h, { size: 18 })],
      })
    : null;

  if (single) {
    return h.div.class("flex flex-wrap items-center gap-2").children(
      bookmarkButton,
      onRequestSingleSubmit !== undefined && !disabled
        ? UiButton(h, {
            variant: "solid",
            class: "h-11 min-w-0 flex-1 gap-2 text-sm",
            onClick: onRequestSingleSubmit,
            children: h.span.class("truncate").children(chooseLabel),
          })
        : renderToggleButton(h, {
            pressed: picked,
            disabled,
            onClick: picked ? onUnpick : onPick,
            class: `inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${
              dark
                ? picked
                  ? "border-white bg-white text-black"
                  : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
                : picked
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
            }`,
            children: [
              picked ? IconCheck(h, { size: 17, stroke: 2.4 }) : null,
              h.span(picked ? chosenLabel : chooseLabel),
            ],
          }),
    );
  }

  return h.div.class("flex flex-col gap-2").children(
    h.div.class("flex flex-wrap items-center gap-2").children(
      bookmarkButton,
      renderToggleButton(h, {
        pressed: picked,
        disabled: disabled || full,
        onClick: picked ? onUnpick : onPick,
        class: `inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) disabled:opacity-45 motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${
          dark
            ? picked
              ? "border-white bg-white text-black"
              : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
            : picked
              ? "border-foreground bg-foreground text-background"
              : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
        }`,
        children: [
          picked ? IconCheck(h, { size: 16, stroke: 2.5 }) : null,
          h.span(picked ? m.vote_picked() : m.vote_pick()),
        ],
      }),
      rules.favorite
        ? renderToggleButton(h, {
            pressed: isFavorite,
            disabled: disabled || (!picked && full),
            onClick: onToggleFavorite(!isFavorite),
            class: `inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full border px-4 text-sm font-medium transition-[scale,background-color,border-color,color] delay-0 duration-120 ease-(--ease-snappy) disabled:opacity-45 motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,border-color,color] ${
              dark
                ? isFavorite
                  ? "border-golden-hour bg-golden-hour text-black"
                  : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
                : isFavorite
                  ? "border-golden-hour/50 bg-golden-hour/15 text-golden-hour-ink"
                  : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
            }`,
            children: [
              isFavorite
                ? IconStarFilled(h, { size: 16, class: dark ? "text-black" : "text-golden-hour" })
                : IconStar(h, { size: 16 }),
              h.span(isFavorite ? m.vote_favorite_marked() : m.vote_mark_favorite()),
            ],
          })
        : null,
    ),
    full && !disabled
      ? h.p
          .class(`text-xs ${dark ? "text-white/65" : "text-muted-foreground"}`)
          .children(m.vote_limit_full_hint({ max: rules.max_votes }))
      : null,
  );
};

const NoteFieldMessage = UiSchema.TaggedEnum({
  SyncedProps: { entryChanged: Schema.Boolean, serverNote: Schema.String },
  Edited: { text: Schema.String },
  DebounceElapsed: { text: Schema.String },
  Blurred: {},
});

const DebounceNoteSave = Command.make(
  "NoteFieldDebounce",
  { args: { text: Schema.String }, mode: "switch" },
  ({ text }) => Effect.sleep("700 millis").pipe(Effect.as(NoteFieldMessage.DebounceElapsed({ text }))),
);

export const NoteFieldEvents = UiSchema.TaggedEnum({
  SavedNote: { note: Schema.NullOr(Schema.String) },
});

export const NoteField = Html.component({
  name: "BallotNoteField",
  props: Schema.Struct({
    entryId: Schema.String,
    rules: trustedJson<RoundRules>(),
    vote: trustedJson<BallotVote | undefined>(),
    locked: Schema.Boolean,
    dark: Schema.optional(Schema.Boolean),
  }),
  model: Schema.Struct({
    draft: Schema.String,
    status: Schema.Literals(["idle", "saving", "saved"]),
  }),
  message: NoteFieldMessage,
  events: NoteFieldEvents,
}).make({
  init: ($) => ({
    draft: $.props.vote?.note ?? "",
    status: "idle",
  }),
  onPropsChange: (props, previous) => {
    const nextNote = props.vote?.note ?? "";
    const prevNote = previous.vote?.note ?? "";

    if (props.entryId !== previous.entryId) {
      return NoteFieldMessage.SyncedProps({ entryChanged: true, serverNote: nextNote });
    }

    if (nextNote !== prevNote) {
      return NoteFieldMessage.SyncedProps({ entryChanged: false, serverNote: nextNote });
    }

    return undefined;
  },
  update: {
    SyncedProps: ($, { entryChanged, serverNote }) => {
      if (entryChanged) {
        return $.evolve({ draft: serverNote, status: "idle" }).run(Command.interrupt(DebounceNoteSave));
      }

      if ($.model.status !== "saving") {
        return $.evolve({ draft: serverNote });
      }

      return $.model;
    },
    Edited: ($, { text }) => $.evolve({ draft: text, status: "saving" }).run(DebounceNoteSave.make({ text })),
    DebounceElapsed: ($, { text }) => {
      const trimmed = text.trim();
      const serverTrimmed = ($.props.vote?.note ?? "").trim();

      if (trimmed === serverTrimmed) {
        return $.evolve({ status: "idle" });
      }

      return $.evolve({ status: "saved" }).emit(NoteFieldEvents.SavedNote({ note: trimmed.length > 0 ? text : null }));
    },
    Blurred: ($) => {
      const text = $.model.draft;
      const trimmed = text.trim();
      const serverTrimmed = ($.props.vote?.note ?? "").trim();

      if (trimmed === serverTrimmed) {
        return $.evolve({ status: "idle" }).run(Command.interrupt(DebounceNoteSave));
      }

      return $.evolve({ status: "saved" })
        .run(Command.interrupt(DebounceNoteSave))
        .emit(NoteFieldEvents.SavedNote({ note: trimmed.length > 0 ? text : null }));
    },
  },
  view: (h, model) => {
    const { rules, vote, locked } = h.props;
    const dark = Boolean(h.props.dark);
    const canWriteNote = !locked && vote !== undefined;

    return h.div.class("flex flex-col gap-2").children(
      h.div
        .class("flex items-center justify-between gap-2")
        .children(
          h.span
            .class(`flex items-center gap-1.5 text-xs font-medium ${dark ? "text-white/65" : "text-muted-foreground"}`)
            .children(IconMessage(h, { size: 14 }), m.vote_note_label()),
          model.status !== "idle" && canWriteNote
            ? h.span
                .class(`font-mono text-[0.6875rem] ${dark ? "text-white/55" : "text-muted-foreground"}`)
                .children(model.status === "saving" ? m.vote_note_saving() : m.vote_note_saved())
            : null,
        ),
      canWriteNote
        ? UiTextarea(h, {
            "aria-label": m.vote_note_label(),
            maxLength: 1000,
            placeholder: m.vote_note_placeholder(),
            value: model.draft,
            onInput: (text) => NoteFieldMessage.Edited({ text }),
            onBlur: NoteFieldMessage.Blurred(),
            class: `min-h-24 max-h-48 resize-none rounded-xl text-sm ${
              dark ? "border-white/15! bg-white/[0.06]! text-white! placeholder:text-white/35!" : ""
            }`,
          })
        : locked
          ? model.draft
            ? h.p
                .class(
                  `rounded-xl px-3 py-2.5 text-sm whitespace-pre-wrap ${
                    dark ? "bg-white/[0.06] text-white/90" : "bg-muted/60 text-foreground"
                  }`,
                )
                .children(model.draft)
            : null
          : h.p
              .class(
                `rounded-xl border border-dashed px-3 py-3 text-xs ${
                  dark
                    ? "border-white/14 bg-white/[0.03] text-white/55"
                    : "border-border bg-muted/35 text-muted-foreground"
                }`,
              )
              .children(rules.method === "rating" ? m.vote_note_rate_first() : m.vote_note_pick_first()),
    );
  },
});

export const entryLabelText = (entry: BallotEntry, isSeries: boolean): string => {
  if (isSeries) {
    return `${m.vote_entry({ n: entry.number })} · ${m.vote_series_photos({ count: entry.photos.length })}`;
  }

  const photo = coverPhoto(entry);

  return photo ? `${m.vote_entry({ n: entry.number })} · ${photo.topic_name}` : m.vote_entry({ n: entry.number });
};

export const entryMetaText = (entry: BallotEntry, isSeries: boolean): string => {
  if (isSeries) {
    return m.vote_series_photos({ count: entry.photos.length });
  }

  const photo = coverPhoto(entry);

  return photo ? `${photo.topic_position}. ${photo.topic_name}` : "";
};

export const EntryBadge = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly isSeries?: boolean | undefined;
    readonly dark?: boolean | undefined;
  },
) => {
  const isSeries = Boolean(opts.isSeries);
  const dark = Boolean(opts.dark);
  const detail = entryMetaText(opts.entry, isSeries);

  return h.span
    .class(
      `inline-flex items-center gap-1.5 font-mono text-xs font-medium tabular-nums ${
        dark ? "text-white" : "text-foreground"
      }`,
    )
    .children(
      h.span(`#${padEntry(opts.entry.number)}`),
      detail
        ? [
            h.span
              .attr("aria-hidden", "true")
              .class(dark ? "text-white/35" : "text-muted-foreground/45")
              .children("·"),
            h.span.class(`truncate font-sans ${dark ? "text-white/75" : "text-muted-foreground"}`).children(detail),
          ]
        : null,
    );
};
