import type * as Html from "effect/ui/html/Html";
import type { Ballot, BallotVote } from "@/api/ballots.ts";
import { IconStarFilled } from "@/components/icons.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { m } from "@/paraglide/messages.js";
import {
  type BallotEntry,
  type BallotFilter,
  isFavoriteVote,
  isJuryBallot,
  isSinglePick,
  progressSegments,
} from "../BallotView.logic.ts";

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
  ballot: Pick<Ballot, "voters" | "shortlist_size" | "ranking">,
  entries: ReadonlyArray<BallotEntry>,
  votesById: ReadonlyMap<string, BallotVote>,
  starsById: ReadonlyMap<string, number>,
  savedIds: ReadonlySet<string>,
  activeFilter: BallotFilter,
): Array<{ readonly filter: BallotFilter; readonly label: string; readonly count: number }> => {
  const single = isSinglePick(ballot);
  const jury = isJuryBallot(ballot);

  const pills: Array<{ readonly filter: BallotFilter; readonly label: string; readonly count: number }> = [
    { filter: { kind: "all" }, label: m.vote_filter_all(), count: entries.length },
  ];

  if (!single) {
    let unvoted = 0;
    let voted = 0;
    let favorite = 0;

    for (const entry of entries) {
      const vote = votesById.get(entry.id);

      if (!vote) {
        unvoted++;
      } else {
        voted++;

        if (isFavoriteVote(vote, ballot.ranking)) {
          favorite++;
        }
      }
    }

    pills.push(
      { filter: { kind: "unvoted" }, label: m.vote_filter_unvoted(), count: unvoted },
      { filter: { kind: "voted" }, label: m.vote_filter_picked(), count: voted },
    );

    if (ballot.ranking === "favorite") {
      pills.push({ filter: { kind: "favorite" }, label: m.vote_filter_favorite(), count: favorite });
    }
  }

  if (jury) {
    const exactCounts = [0, 0, 0, 0, 0, 0];
    let unstarred = 0;

    for (const entry of entries) {
      const s = starsById.get(entry.id);

      if (s === undefined) {
        unstarred++;
      } else if (s >= 1 && s <= 5) {
        exactCounts[s]! += 1;
      }
    }

    let running = 0;

    for (const min of [5, 4, 3, 2, 1]) {
      running += exactCounts[min]!;
      const isSelected = activeFilter.kind === "stars" && activeFilter.min === min;

      if (exactCounts[min]! > 0 || isSelected) {
        pills.push({
          filter: { kind: "stars", min },
          label: min === 5 ? "5★" : `${min}★+`,
          count: running,
        });
      }
    }

    if ((starsById.size > 0 && unstarred > 0) || activeFilter.kind === "unstarred") {
      pills.push({ filter: { kind: "unstarred" }, label: m.vote_filter_unstarred(), count: unstarred });
    }
  } else if (single || savedIds.size > 0 || activeFilter.kind === "saved") {
    pills.push({ filter: { kind: "saved" }, label: m.vote_filter_saved(), count: savedIds.size });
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

export const DarkroomStarCullBar = <M>(
  h: Html.H<M>,
  opts: {
    readonly entryNumber: number;
    readonly stars: number | null;
    readonly disabled: boolean;
    readonly onChange: (next: number | null) => M;
  },
) => {
  const { entryNumber, stars, disabled, onChange } = opts;
  const label = m.vote_entry({ n: entryNumber });

  return h.div
    .attr("role", "radiogroup")
    .attr("aria-label", m.vote_cull_stars_for({ entry: label }))
    .attr("title", m.vote_cull_private_hint())
    .class("flex items-center gap-1")
    .children(
      h.span
        .class("me-0.5 hidden text-[0.6875rem] font-medium text-white/40 xl:inline")
        .children(m.vote_cull_private_tag()),
      ...[1, 2, 3, 4, 5].map((value) => {
        const active = stars === value;
        const filled = stars !== null && value <= stars;

        let btn = h.button
          .key(String(value))
          .attr("type", "button")
          .attr("role", "radio")
          .attr("aria-label", m.vote_cull_stars_count({ stars: value }))
          .attr("aria-checked", active ? "true" : "false")
          .class(
            `flex size-8 items-center justify-center rounded-lg border transition-[scale,background-color,border-color,color] duration-120 ease-(--ease-snappy) disabled:opacity-40 motion-safe:active:scale-[0.95] motion-reduce:transition-[background-color,border-color,color] ${
              active
                ? "border-golden-hour/70 bg-golden-hour/22 text-golden-hour"
                : filled
                  ? "border-golden-hour/30 bg-golden-hour/12 text-golden-hour"
                  : "border-white/10 bg-white/[0.04] text-white/30 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/12 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white/75"
            }`,
          );

        if (disabled) {
          btn = btn.disabled(true);
        } else {
          btn = btn.on("click", onChange(active ? null : value));
        }

        return btn.children(IconStarFilled(h, { size: 14 }));
      }),
      stars !== null && !disabled
        ? h.button
            .attr("type", "button")
            .class(
              "ms-0.5 rounded-full px-2 py-1 text-xs font-medium text-white/55 transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10 [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
            )
            .on("click", onChange(null))
            .children(m.vote_clear_stars())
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
