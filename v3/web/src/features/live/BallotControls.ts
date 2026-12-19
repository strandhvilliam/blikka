import type * as Html from "effect/ui/html/Html";
import type { BallotVote } from "@/api/ballots.ts";
import type { RoundRanking } from "@/api/rounds.ts";
import {
  IconBookmark,
  IconBookmarkFilled,
  IconCheck,
  IconCrown,
  IconCrownFilled,
  IconStar,
  IconStarFilled,
} from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { m } from "@/paraglide/messages.js";
import { type BallotEntry, isFavoriteVote } from "./BallotView.logic.ts";

export { EntryBadge, entryLabelText, entryMetaText } from "./ballot/EntryBadge.ts";

export { NoteField, NoteFieldEvents } from "./ballot/NoteField.ts";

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

export const StarCullControl = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly stars: number | null;
    readonly disabled: boolean;
    readonly dark?: boolean | undefined;
    readonly onChange: (next: number | null) => M;
  },
) => {
  const { entry, stars, disabled, dark = false, onChange } = opts;
  const label = m.vote_entry({ n: entry.number });

  let group = h.div
    .attr("role", "radiogroup")
    .attr("data-slot", "rating")
    .attr("aria-label", m.vote_cull_stars_for({ entry: label }))
    .class("flex items-center gap-0.5");

  if (disabled) {
    group = group.attr("data-disabled", "");
  }

  return h.div.class("flex items-center justify-between gap-2").children(
    h.div.class("flex items-center gap-1.5").children(
      h.span
        .class(`text-[0.6875rem] font-medium ${dark ? "text-white/45" : "text-muted-foreground"}`)
        .children(m.vote_cull_private_tag()),
      group.children(
        ...Array.from({ length: 5 }, (_, idx) => {
          const value = idx + 1;
          const active = stars === value;
          const lit = stars !== null && value <= stars;

          let item = h.button
            .key(String(value))
            .attr("type", "button")
            .attr("role", "radio")
            .attr("data-slot", "rating-item")
            .attr("aria-checked", active ? "true" : "false")
            .attr("aria-label", m.vote_cull_stars_count({ stars: value }))
            .class(
              "flex! size-9! items-center justify-center rounded-full transition-[scale,background-color] delay-0 duration-140 ease-(--ease-snappy) before:content-none! motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10",
            );

          if (disabled) {
            item = item.disabled(true);
          } else {
            item = item.on("click", onChange(active ? null : value));
          }

          return item.children(
            h.span
              .attr("aria-hidden", "true")
              .class("flex items-center justify-center")
              .children(
                lit
                  ? IconStarFilled(h, { size: 20, class: "text-golden-hour" })
                  : IconStar(h, { size: 20, stroke: 1.6, class: dark ? "text-white/35" : "text-muted-foreground/45" }),
              ),
          );
        }),
      ),
    ),
    stars !== null && !disabled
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
          .children(m.vote_clear_stars())
      : null,
  );
};

export const PickControl = <M>(
  h: Html.H<M>,
  opts: {
    readonly entry: BallotEntry;
    readonly shortlistSize: number;
    readonly ranking: RoundRanking;
    readonly isJury: boolean;
    readonly vote: BallotVote | undefined;
    readonly votedCount: number;
    readonly saved: boolean;
    readonly disabled: boolean;
    readonly dark?: boolean | undefined;
    readonly isSeries?: boolean | undefined;
    readonly onPick: M;
    readonly onUnpick: M;
    readonly onToggleFavorite: (next: boolean) => M;
    readonly onToggleSaved?: M | undefined;
    readonly onRequestSingleSubmit?: M | undefined;
  },
) => {
  const {
    entry,
    shortlistSize,
    ranking,
    isJury,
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
  const isFavorite = isFavoriteVote(vote, ranking);
  const single = shortlistSize === 1;
  const full = !single && !picked && votedCount >= shortlistSize;
  const chooseLabel = isSeries ? m.vote_choose_series() : m.vote_choose_photo();
  const chosenLabel = isSeries ? m.vote_chosen_series() : m.vote_chosen_photo();

  const bookmarkButton =
    !isJury && !disabled && onToggleSaved !== undefined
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
              ? ranking === "ranked" && vote.rank === 1
                ? "border-golden-hour bg-golden-hour text-black"
                : "border-white bg-white text-black"
              : "border-white/20 bg-white/10 text-white [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/18"
            : picked
              ? "border-foreground bg-foreground text-background"
              : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted"
        }`,
        children: [
          picked ? IconCheck(h, { size: 16, stroke: 2.5 }) : null,
          h.span(
            picked
              ? ranking === "ranked" && vote.rank !== null
                ? `#${vote.rank} · ${m.vote_picked()}`
                : m.vote_picked()
              : m.vote_pick(),
          ),
        ],
      }),
      ranking === "favorite"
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
                ? IconCrownFilled(h, { size: 16, class: dark ? "text-black" : "text-golden-hour" })
                : IconCrown(h, { size: 16 }),
              h.span(isFavorite ? m.vote_favorite_marked() : m.vote_mark_favorite()),
            ],
          })
        : null,
    ),
    full && !disabled
      ? h.p
          .class(`text-xs ${dark ? "text-white/65" : "text-muted-foreground"}`)
          .children(m.vote_limit_full_hint({ max: shortlistSize }))
      : null,
  );
};
