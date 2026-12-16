import type * as Html from "effect/ui/html/Html";
import type { BallotVote } from "@/api/ballots.ts";
import type { RoundRules } from "@/api/rounds.ts";
import { IconStarFilled } from "@/components/icons.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { m } from "@/paraglide/messages.js";
import { type BallotEntry, type BallotFilter, isSinglePick, progressSegments } from "../BallotView.logic.ts";

export const studioModeButton = <M>(
  h: Html.H<M>,
  opts: {
    readonly checked: boolean;
    readonly onClick: M;
    readonly children: ReadonlyArray<UiChild<M>>;
  },
) => {
  let btn = h.button
    .attr("type", "button")
    .attr("role", "radio")
    .attr("data-slot", "segmented-control-item")
    .attr("aria-checked", opts.checked ? "true" : "false")
    .class(
      `inline-flex h-full items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors ${
        opts.checked ? "bg-white text-black shadow-xs" : "text-white/65"
      }`,
    )
    .on("click", opts.onClick);

  if (opts.checked) {
    btn = btn.attr("data-checked", "");
  }

  return btn.children(...opts.children);
};

export const studioToggle = <M>(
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

export const buildFilterPills = (
  rules: RoundRules,
  entries: ReadonlyArray<BallotEntry>,
  votesById: ReadonlyMap<string, BallotVote>,
  savedIds: ReadonlySet<string>,
  activeFilterKind: BallotFilter["kind"],
): Array<{ readonly filter: BallotFilter; readonly label: string; readonly count: number }> => {
  if (isSinglePick(rules)) {
    return [
      { filter: { kind: "all" }, label: m.vote_filter_all(), count: entries.length },
      { filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size },
    ];
  }

  let unvoted = 0;
  let voted = 0;
  let favorite = 0;

  for (const entry of entries) {
    const vote = votesById.get(entry.id);

    if (!vote) {
      unvoted++;
    } else {
      voted++;

      if (vote.favorite) {
        favorite++;
      }
    }
  }

  const pills: Array<{ readonly filter: BallotFilter; readonly label: string; readonly count: number }> = [
    { filter: { kind: "all" }, label: m.vote_filter_all(), count: entries.length },
    {
      filter: { kind: "unvoted" },
      label: rules.method === "rating" ? m.vote_filter_unrated() : m.vote_filter_unvoted(),
      count: unvoted,
    },
    {
      filter: { kind: "voted" },
      label: rules.method === "rating" ? m.vote_filter_rated() : m.vote_filter_picked(),
      count: voted,
    },
  ];

  if (rules.favorite) {
    pills.push({ filter: { kind: "favorite" }, label: m.vote_filter_favorite(), count: favorite });
  }

  if (savedIds.size > 0 || activeFilterKind === "saved") {
    pills.push({ filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size });
  }

  if (rules.method === "rating" && rules.scale === 5) {
    for (const score of [5, 4, 3, 2, 1]) {
      let scoreCount = 0;

      for (const entry of entries) {
        if (votesById.get(entry.id)?.value === score) {
          scoreCount++;
        }
      }

      if (scoreCount > 0) {
        pills.push({ filter: { kind: "score", value: score }, label: `${score}★`, count: scoreCount });
      }
    }
  }

  return pills;
};

export const SegmentedProgressPips = <M>(
  h: Html.H<M>,
  opts: {
    readonly completed: number;
    readonly total: number;
    readonly complete: boolean;
    readonly class?: string | undefined;
  },
) => {
  const { count, filled } = progressSegments(opts.completed, opts.total, 12);

  if (count === 0) {
    return null;
  }

  return h.ol
    .attr("aria-hidden", "true")
    .class(`flex items-center gap-0.5 ${opts.class ?? "w-16"}`)
    .children(
      ...Array.from({ length: count }, (_, idx) =>
        h.li
          .key(String(idx))
          .class(
            `h-1 flex-1 rounded-full transition-colors duration-200 ease-(--ease-snappy) ${
              idx < filled ? (opts.complete ? "bg-leaf" : "bg-white/90") : "bg-white/15"
            }`,
          ),
      ),
    );
};

export const DarkroomRatingBar = <M>(
  h: Html.H<M>,
  opts: {
    readonly scale: 5 | 10;
    readonly value: number | null;
    readonly disabled: boolean;
    readonly onChange: (next: number | null) => M;
  },
) => {
  const { scale, value, disabled, onChange } = opts;
  const scores = Array.from({ length: scale }, (_, idx) => idx + 1);

  return h.div.class("flex items-center gap-1.5").children(
    h.div.class("flex items-center gap-1").children(
      ...scores.map((score) => {
        const active = value === score;
        const filled = value !== null && score <= value;

        let btn = h.button
          .key(String(score))
          .attr("type", "button")
          .attr("aria-label", m.vote_score_of({ value: score, scale }))
          .attr("aria-pressed", active ? "true" : "false")
          .class(
            `flex h-9 min-w-8.5 items-center justify-center rounded-lg border font-mono text-xs font-medium tabular-nums transition-[scale,background-color,border-color,color] duration-120 ease-(--ease-snappy) disabled:opacity-40 motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color,border-color,color] ${
              active
                ? "border-golden-hour bg-golden-hour text-black"
                : filled
                  ? "border-golden-hour/40 bg-golden-hour/20 text-white"
                  : "border-white/14 bg-white/[0.06] text-white/75 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
            }`,
          );

        if (disabled) {
          btn = btn.disabled(true);
        } else {
          btn = btn.on("click", onChange(active ? null : score));
        }

        return btn.children(
          scale === 5
            ? IconStarFilled(h, {
                size: 15,
                class: active ? "text-black" : filled ? "text-golden-hour" : "text-white/30",
              })
            : String(score),
        );
      }),
    ),
    value !== null && !disabled
      ? h.button
          .attr("type", "button")
          .class(
            "rounded-full px-2 py-1 text-xs font-medium text-white/55 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
          )
          .on("click", onChange(null))
          .children(m.vote_clear_rating())
      : null,
  );
};

export const ShortcutRow = <M>(h: Html.H<M>, opts: { readonly label: string; readonly keys: ReadonlyArray<string> }) =>
  h.div
    .class("flex items-center justify-between gap-3")
    .children(
      h.span(opts.label),
      h.span
        .class("flex items-center gap-0.5")
        .children(...opts.keys.map((key) => KeyCap(h, { label: key, dark: true }))),
    );

export const KeyCap = <M>(h: Html.H<M>, opts: { readonly label: string; readonly dark?: boolean | undefined }) =>
  h.kbd
    .key(opts.label)
    .class(
      `inline-flex h-4.5 min-w-4.5 items-center justify-center rounded border px-1 font-mono text-[0.625rem] leading-none font-medium ${
        opts.dark ? "border-white/15 bg-white/8 text-white/65" : "border-black/15 bg-black/8 text-black/65"
      }`,
    )
    .children(opts.label);
