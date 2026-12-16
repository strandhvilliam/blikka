import { Popover } from "effect/ui/kit";
import {
  IconCheck,
  IconChevronDown,
  IconClock,
  IconCrownFilled,
  IconEyeOff,
  IconLayoutGrid,
  IconPhoto,
  IconStarFilled,
  IconX,
} from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { BlikkaMark } from "@/components/Wordmark.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText } from "../BallotControls.ts";
import { type BallotEntry, entryImageUrl, filterKey, padEntry } from "../BallotView.logic.ts";
import { BallotStudioDef, darkPopoverSurface, StudioMessage, type StudioViewState } from "./BallotStudio.def.ts";
import { buildFilterPills, SegmentedProgressPips, studioModeButton } from "./BallotStudioControls.ts";

export const StudioTopBarFragment = BallotStudioDef.fragment((h, state: StudioViewState) => {
  const {
    detail,
    allEntries,
    inspecting,
    topics,
    filter,
    topicPosition,
    locked,
    rulesLabel,
    deadlineText,
    submitting,
  } = h.props;

  const { model, rules, isSeries, single, progress, votesById, savedIds } = state;
  const { ballot, votes } = detail;
  const filterPills = buildFilterPills(rules, allEntries, votesById, savedIds, filter.kind);
  const activeKey = filterKey(filter);
  const viewMode = inspecting ? "focus" : "grid";

  const activeTopic = topicPosition !== null ? (topics.find((item) => item.position === topicPosition) ?? null) : null;

  const votedEntries: Array<BallotEntry> = [];

  for (const entry of allEntries) {
    if (votesById.has(entry.id)) {
      votedEntries.push(entry);
    }
  }

  return h.header
    .class(
      "relative z-20 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] bg-[#161614] px-4",
    )
    .children(
      h.div.class("flex min-w-0 items-center gap-2.5").children(
        BlikkaMark(h, { class: "h-4 shrink-0 text-white" }),
        h.span.attr("aria-hidden", "true").class("h-4 w-px shrink-0 bg-white/12"),
        h.div
          .class("flex min-w-0 items-baseline gap-2")
          .children(
            h.h1.class("truncate text-sm font-semibold tracking-tight text-white").children(ballot.round_name),
            h.span.class("hidden truncate text-xs text-white/45 xl:inline").children(ballot.competition_name),
          ),
        h.span
          .attr("title", m.vote_blind_note())
          .class(
            "hidden shrink-0 items-center gap-1 rounded-full bg-white/[0.06] px-2 py-0.5 text-[0.6875rem] text-white/55 2xl:inline-flex",
          )
          .children(IconEyeOff(h, { size: 11 }), m.vote_blind_note()),
        deadlineText
          ? h.span
              .attr("title", m.vote_status_open_until({ at: deadlineText }))
              .class("hidden shrink-0 items-center gap-1 text-[0.6875rem] text-white/45 tabular-nums 2xl:inline-flex")
              .children(IconClock(h, { size: 12 }), deadlineText)
          : null,
      ),
      h.div.class("flex min-w-0 items-center gap-2").children(
        h.div
          .attr("role", "radiogroup")
          .attr("data-slot", "segmented-control")
          .attr("aria-label", m.vote_view_mode())
          .class("inline-flex h-7.5 shrink-0 items-center rounded-full border border-white/10 bg-white/[0.04] p-0.5")
          .children(
            studioModeButton(h, {
              checked: viewMode === "focus",
              onClick: StudioMessage.ToggledInspecting({ inspecting: true }),
              children: [IconPhoto(h, { size: 13 }), isSeries ? m.vote_view_sheet() : m.vote_view_focus()],
            }),
            studioModeButton(h, {
              checked: viewMode === "grid",
              onClick: StudioMessage.ToggledInspecting({ inspecting: false }),
              children: [IconLayoutGrid(h, { size: 13 }), m.vote_view_grid()],
            }),
          ),
        h.span.attr("aria-hidden", "true").class("hidden h-4 w-px shrink-0 bg-white/10 lg:block"),
        h.div
          .class(
            "hidden min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex",
          )
          .children(
            ...filterPills.map((pill) => {
              const key = filterKey(pill.filter);
              const active = activeKey === key;

              return h.button
                .key(key)
                .attr("type", "button")
                .attr("aria-pressed", active ? "true" : "false")
                .class(
                  `inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-[background-color,color,scale] duration-140 ease-(--ease-snappy) motion-safe:active:scale-[0.97] motion-reduce:transition-[background-color,color] ${
                    active
                      ? "bg-white/16 text-white"
                      : "text-white/55 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.06] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white/90"
                  }`,
                )
                .on(
                  "click",
                  StudioMessage.ChangedFilter({
                    filter: active && pill.filter.kind !== "all" ? { kind: "all" } : pill.filter,
                  }),
                )
                .children(
                  h.span(pill.label),
                  h.span.class("font-mono text-[0.6875rem] opacity-65 tabular-nums").children(String(pill.count)),
                );
            }),
            topics.length > 1
              ? Popover(h, {
                  key: "studio-topic-popover",
                  props: { open: model.topicOpen, align: "start", sideOffset: 8 },
                  onEmit: {
                    RequestedOpen: () => StudioMessage.SetTopicOpen({ open: true }),
                    RequestedClose: () => StudioMessage.SetTopicOpen({ open: false }),
                    Settled: () => undefined,
                  },
                  view: (popover) =>
                    h.div.style({ display: "contents" }).children(
                      popover
                        .trigger({
                          element: h.button
                            .attr("data-slot", "popover-trigger")
                            .attr("data-variant", "ghost")
                            .class(
                              `h-7! shrink-0 gap-1 rounded-full border! px-2.5! text-xs! font-medium! ${
                                activeTopic
                                  ? "border-white/25! bg-white/16! text-white!"
                                  : "border-white/12! bg-white/[0.04]! text-white/75! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!"
                              }`,
                            ),
                        })
                        .children(
                          h.span
                            .class("max-w-32 truncate")
                            .children(
                              activeTopic ? `${activeTopic.position}. ${activeTopic.name}` : m.vote_filter_all_topics(),
                            ),
                          IconChevronDown(h, { size: 13, class: "shrink-0 opacity-65" }),
                        ),
                      popover.portal(h.div)?.children(
                        popover
                          .positioner(
                            h.div.style({
                              margin: "0",
                              border: "0",
                              padding: "0",
                              background: "transparent",
                              overflow: "visible",
                            }),
                          )
                          .children(
                            popover
                              .popup(
                                h.div
                                  .attr("data-slot", "popover-content")
                                  .class(
                                    `flex w-56 max-w-[calc(100vw-2rem)] flex-col gap-0.5 p-1.5 ${darkPopoverSurface}`,
                                  ),
                              )
                              .children(
                                h.button
                                  .attr("type", "button")
                                  .class(
                                    `flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                                      topicPosition === null
                                        ? "bg-white/14 text-white"
                                        : "text-white/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.07] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                                    }`,
                                  )
                                  .on("click", StudioMessage.ChangedTopic({ position: null }))
                                  .children(
                                    h.span(m.vote_filter_all_topics()),
                                    topicPosition === null ? IconCheck(h, { size: 13 }) : null,
                                  ),
                                ...topics.map((topic) => {
                                  const selected = topicPosition === topic.position;

                                  return h.button
                                    .key(String(topic.position))
                                    .attr("type", "button")
                                    .class(
                                      `flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-start text-xs font-medium transition-colors ${
                                        selected
                                          ? "bg-white/14 text-white"
                                          : "text-white/70 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.07] [@media(hover:hover)_and_(pointer:fine)]:hover:text-white"
                                      }`,
                                    )
                                    .on(
                                      "click",
                                      StudioMessage.ChangedTopic({ position: selected ? null : topic.position }),
                                    )
                                    .children(
                                      h.span
                                        .class("truncate")
                                        .children(
                                          h.span
                                            .class("me-1.5 font-mono text-[0.6875rem] opacity-55")
                                            .children(padEntry(topic.position)),
                                          topic.name,
                                        ),
                                      selected ? IconCheck(h, { size: 13, class: "shrink-0" }) : null,
                                    );
                                }),
                              ),
                          ),
                      ),
                    ),
                })
              : null,
          ),
      ),
      h.div.class("flex shrink-0 items-center gap-2.5").children(
        !single
          ? [
              Popover(h, {
                key: "studio-picks-popover",
                props: { open: model.picksOpen, align: "end", sideOffset: 8 },
                onEmit: {
                  RequestedOpen: () => StudioMessage.SetPicksOpen({ open: true }),
                  RequestedClose: () => StudioMessage.SetPicksOpen({ open: false }),
                  Settled: () => undefined,
                },
                view: (popover) =>
                  h.div.style({ display: "contents" }).children(
                    popover
                      .trigger({
                        element: h.button
                          .attr("data-slot", "popover-trigger")
                          .attr("data-variant", "ghost")
                          .attr("aria-label", rules.method === "rating" ? m.vote_filter_rated() : m.vote_picks_label())
                          .class(
                            "h-8! gap-2.5 rounded-full border! border-white/12! bg-white/[0.04]! px-3! text-white! [@media(hover:hover)_and_(pointer:fine)]:hover:border-white/22! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/[0.08]!",
                          ),
                      })
                      .children(
                        SegmentedProgressPips(h, {
                          completed: progress.voted,
                          total: progress.target,
                          complete: progress.complete,
                          class: "hidden w-16 sm:flex",
                        }),
                        h.span
                          .class("font-mono text-xs font-medium text-white tabular-nums")
                          .children(
                            padEntry(progress.voted),
                            h.span.class("text-white/40").children(`/${padEntry(progress.target)}`),
                          ),
                        progress.favoriteEntry
                          ? h.span
                              .class(
                                "inline-flex items-center gap-0.5 font-mono text-[0.6875rem] text-golden-hour tabular-nums",
                              )
                              .children(
                                rules.method === "rating"
                                  ? IconCrownFilled(h, { size: 11 })
                                  : IconStarFilled(h, { size: 11 }),
                                `#${padEntry(progress.favoriteEntry.number)}`,
                              )
                          : null,
                      ),
                    popover.portal(h.div)?.children(
                      popover
                        .positioner(
                          h.div.style({
                            margin: "0",
                            border: "0",
                            padding: "0",
                            background: "transparent",
                            overflow: "visible",
                          }),
                        )
                        .children(
                          popover
                            .popup(
                              h.div
                                .attr("data-slot", "popover-content")
                                .class(`flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 p-3.5 ${darkPopoverSurface}`),
                            )
                            .children(
                              h.div
                                .class("flex items-start justify-between gap-2")
                                .children(
                                  h.div
                                    .class("min-w-0")
                                    .children(
                                      popover
                                        .title(
                                          h.h2
                                            .attr("data-slot", "popover-title")
                                            .class("text-xs font-semibold text-white"),
                                        )
                                        .children(
                                          rules.method === "rating"
                                            ? m.vote_progress_rated({ voted: progress.voted, total: progress.target })
                                            : m.vote_progress_picked({ voted: progress.voted, max: rules.max_votes }),
                                        ),
                                      h.p.class("mt-0.5 text-[0.6875rem] text-white/50").children(rulesLabel),
                                    ),
                                  popover
                                    .close(
                                      h.button
                                        .attr("data-slot", "popover-close")
                                        .attr("data-variant", "ghost")
                                        .attr("aria-label", m.live_close())
                                        .class(
                                          "size-6! shrink-0 text-white/55! [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/10! [@media(hover:hover)_and_(pointer:fine)]:hover:text-white!",
                                        ),
                                    )
                                    .children(IconX(h, { size: 14 })),
                                ),
                              votedEntries.length === 0
                                ? h.p
                                    .class(
                                      "rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-3 py-5 text-center text-xs text-white/50",
                                    )
                                    .children(m.vote_not_picked())
                                : h.div.class("grid max-h-72 grid-cols-3 gap-1.5 overflow-y-auto pe-0.5").children(
                                    ...votedEntries.map((entry) => {
                                      const entryVote = votesById.get(entry.id);

                                      return h.div
                                        .key(entry.id)
                                        .class(
                                          `group relative aspect-[4/3] overflow-hidden rounded-lg bg-white/5 ring-1 transition-shadow duration-140 ${
                                            entryVote?.favorite
                                              ? "ring-golden-hour"
                                              : "ring-white/12 [@media(hover:hover)_and_(pointer:fine)]:hover:ring-white/40"
                                          }`,
                                        )
                                        .children(
                                          h.button
                                            .attr("type", "button")
                                            .class(
                                              "block size-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white",
                                            )
                                            .on("click", StudioMessage.JumpedToEntry({ entryId: entry.id }))
                                            .children(
                                              h.img
                                                .attrs({
                                                  src: entryImageUrl(entry, isSeries, "thumb"),
                                                  alt: entryLabelText(entry, isSeries),
                                                  loading: "lazy",
                                                  decoding: "async",
                                                })
                                                .class("size-full object-cover"),
                                            ),
                                          h.span
                                            .class(
                                              "pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1 py-px font-mono text-[0.625rem] text-white tabular-nums",
                                            )
                                            .children(`#${padEntry(entry.number)}`),
                                          rules.method === "pick" && entryVote?.favorite
                                            ? h.span
                                                .class(
                                                  "pointer-events-none absolute top-1 left-1 flex size-4 items-center justify-center rounded-full bg-golden-hour text-black",
                                                )
                                                .children(IconStarFilled(h, { size: 9 }))
                                            : null,
                                          rules.method === "rating" && entryVote
                                            ? h.span
                                                .class(
                                                  `pointer-events-none absolute top-1 left-1 inline-flex items-center gap-0.5 rounded-full px-1.5 py-px font-mono text-[0.5625rem] font-semibold ${
                                                    entryVote.favorite
                                                      ? "bg-golden-hour text-black"
                                                      : "bg-black/75 text-white"
                                                  }`,
                                                )
                                                .children(
                                                  entryVote.favorite ? IconCrownFilled(h, { size: 8 }) : null,
                                                  `${entryVote.value}★`,
                                                )
                                            : null,
                                          !locked
                                            ? h.button
                                                .attr("type", "button")
                                                .attr("aria-label", m.vote_clear_rating())
                                                .class(
                                                  "absolute top-1 right-1 flex size-4.5 items-center justify-center rounded-full bg-black/75 text-white/80 opacity-0 transition-opacity duration-120 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-black [@media(hover:hover)_and_(pointer:fine)]:hover:text-white",
                                                )
                                                .on("click", StudioMessage.Unvoted({ entryId: entry.id }))
                                                .children(IconX(h, { size: 10 }))
                                            : null,
                                        );
                                    }),
                                  ),
                            ),
                        ),
                    ),
                  ),
              }),
              !locked
                ? UiButton(h, {
                    variant: "solid",
                    disabled: submitting || votes.length === 0,
                    onClick: StudioMessage.RequestedSubmit(),
                    class: "h-8! px-3.5! text-xs!",
                    children: [IconCheck(h, { size: 14, stroke: 2.5 }), m.vote_submit()],
                  })
                : null,
            ]
          : null,
        h.div.class("hidden sm:block").children(LanguageSelect(h, { key: "studio-language", props: { tone: "dark" } })),
      ),
    );
});

export const StudioBannersFragment = BallotStudioDef.fragment((h) => {
  const { stateBanner, errorMessage, hasBackToSummary } = h.props;

  return [
    stateBanner
      ? h.div
          .class("flex shrink-0 items-center gap-3 border-b border-white/[0.08] bg-[#1a1a18] px-4 py-2 text-xs")
          .children(
            h.span
              .attr("aria-hidden", "true")
              .class(
                `flex size-6 shrink-0 items-center justify-center rounded-full ${
                  stateBanner.tone === "leaf" ? "bg-leaf/20 text-leaf" : "bg-white/10 text-white/70"
                }`,
              )
              .children(
                stateBanner.tone === "leaf" ? IconCheck(h, { size: 13, stroke: 2.6 }) : IconClock(h, { size: 13 }),
              ),
            h.span.class("font-medium text-white").children(stateBanner.title),
            h.span.class("text-white/60").children(stateBanner.body),
            hasBackToSummary
              ? h.button
                  .attr("type", "button")
                  .class(
                    "ms-auto rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs font-medium text-white transition-colors [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/14",
                  )
                  .on("click", StudioMessage.ClickedBackToSummary())
                  .children(m.vote_back_to_summary())
              : null,
          )
      : null,
    errorMessage
      ? h.div
          .attr("role", "alert")
          .class(
            "flex shrink-0 items-center justify-center border-b border-safelight/35 bg-safelight/18 px-4 py-2 text-xs font-medium text-white",
          )
          .children(errorMessage)
      : null,
  ];
});
