import { IconArrowDown, IconArrowUp, IconCheck, IconCrownFilled, IconEyeOff, IconX } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { entryLabelText, entryMetaText, NoteField } from "../BallotControls.ts";
import {
  entryImageUrl,
  isFavoriteVote,
  moveInOrder,
  padEntry,
  progressSegments,
  sortedShortlist,
} from "../BallotView.logic.ts";
import { BallotDeckDef, BallotDeckMessage, type DeckSheetsContext } from "./BallotDeck.def.ts";
import { ballotDisplayTitle } from "./BallotView.def.ts";

export const DeckSheetsFragment = BallotDeckDef.fragment((h, ctx: DeckSheetsContext) => {
  const { detail, ballots, allEntries, locked, rulesLabel, deadlineText, showNotes } = h.props;
  const { model, isJury, isSeries, single, progress, current, vote, savedIds } = ctx;
  const { ballot, votes } = detail;
  const { ranking } = ballot;
  const roundTitle = ballotDisplayTitle(ballot, ballots);
  const voteSegments = progressSegments(progress.voted, progress.target, 24);
  const shortlist = sortedShortlist(allEntries, votes, ranking);
  const orderedIds = shortlist.map((item) => item.entry.id);

  const submitBlockedHint =
    !locked && !progress.canSubmit
      ? progress.remaining > 0
        ? m.vote_shortlist_remaining({ remaining: progress.remaining })
        : progress.needsFavorite
          ? m.vote_shortlist_needs_favorite()
          : null
      : null;

  return [
    SheetView(h, {
      key: "deck-info-sheet",
      open: model.infoOpen,
      onOpenChange: (open) => BallotDeckMessage.SetInfoOpen({ open }),
      title: roundTitle,
      description: ballot.competition_name,
      children: h.div.class("flex flex-col gap-5").children(
        !single
          ? h.div.class("flex flex-col gap-2").children(
              h.div
                .class("flex items-baseline justify-between gap-3")
                .children(
                  h.span
                    .class("text-sm font-medium")
                    .children(m.vote_progress_picked({ voted: progress.voted, max: progress.target })),
                  h.span
                    .class("font-mono text-xs text-muted-foreground tabular-nums")
                    .children(`${Math.round(progress.ratio * 100)}%`),
                ),
              h.ol
                .attr("aria-hidden", "true")
                .class(`flex ${voteSegments.count > 16 ? "gap-0.5" : "gap-1"}`)
                .children(
                  ...Array.from({ length: voteSegments.count }, (_, index) =>
                    h.li
                      .key(String(index))
                      .class(
                        `h-1 flex-1 rounded-full transition-colors duration-200 ease-(--ease-snappy) ${
                          index < voteSegments.filled
                            ? progress.complete
                              ? "bg-leaf"
                              : "bg-foreground"
                            : "bg-foreground/12"
                        }`,
                      ),
                  ),
                ),
            )
          : null,
        h.dl
          .class("divide-y divide-dashed divide-foreground/12 rounded-2xl bg-muted/55 px-4 [corner-shape:squircle]")
          .children(
            h.div
              .class("flex items-baseline justify-between gap-4 py-3 text-sm")
              .children(
                h.dt.class("shrink-0 text-muted-foreground").children(m.vote_info_rules()),
                h.dd.class("min-w-0 text-end font-medium text-pretty").children(rulesLabel),
              ),
            h.div
              .class("flex items-baseline justify-between gap-4 py-3 text-sm")
              .children(
                h.dt
                  .class("shrink-0 text-muted-foreground")
                  .children(isSeries ? m.vote_info_series() : m.vote_info_photos()),
                h.dd.class("font-mono font-medium tabular-nums").children(String(allEntries.length)),
              ),
            h.div
              .class("flex items-baseline justify-between gap-4 py-3 text-sm")
              .children(
                h.dt.class("shrink-0 text-muted-foreground").children(m.vote_info_anonymity()),
                h.dd
                  .class("inline-flex items-center gap-1.5 font-medium")
                  .children(IconEyeOff(h, { size: 14, class: "text-muted-foreground" }), m.vote_blind_note()),
              ),
            deadlineText
              ? h.div
                  .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                  .children(
                    h.dt.class("shrink-0 text-muted-foreground").children(m.vote_info_closes()),
                    h.dd.class("font-medium tabular-nums").children(deadlineText),
                  )
              : null,
            !locked && !isJury && savedIds.size > 0
              ? h.div
                  .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                  .children(
                    h.dt.class("shrink-0 text-muted-foreground").children(m.vote_filter_saved()),
                    h.dd.class("font-mono font-medium tabular-nums").children(String(savedIds.size)),
                  )
              : null,
          ),
        !locked && isJury
          ? h.p
              .class("px-1 text-xs leading-relaxed text-pretty text-muted-foreground")
              .children(m.vote_cull_private_hint())
          : !locked && (single || savedIds.size > 0)
            ? h.p
                .class("px-1 text-xs leading-relaxed text-pretty text-muted-foreground")
                .children(m.vote_saved_only_hint())
            : null,
        ballots && ballots.length > 1
          ? h.div.class("flex flex-col gap-2").children(
              h.span.class("px-1 text-xs font-medium text-muted-foreground").children(m.vote_switch_ballot()),
              h.div
                .class(
                  "flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-muted/55 [corner-shape:squircle]",
                )
                .children(
                  ...ballots.map((item) => {
                    const isCurrent = item.id === ballot.id;

                    return h.button
                      .key(item.id)
                      .attr("type", "button")
                      .class(
                        `flex items-center justify-between gap-3 px-4 py-3 text-start text-sm ${
                          isCurrent ? "font-semibold text-foreground" : "text-muted-foreground"
                        }`,
                      )
                      .on("click", BallotDeckMessage.SelectedBallot({ ballot: item }))
                      .children(
                        h.span.class("truncate").children(ballotDisplayTitle(item, ballots)),
                        item.submitted_at
                          ? IconCheck(h, { size: 15, class: "shrink-0 text-leaf" })
                          : isCurrent
                            ? h.span.class("size-2 shrink-0 rounded-full bg-foreground")
                            : null,
                      );
                  }),
                ),
            )
          : null,
        h.div
          .class("flex items-center justify-between gap-4 px-1")
          .children(
            h.span.class("text-sm font-medium text-muted-foreground").children(m.live_language()),
            LanguageSelect(h, { key: "deck-info-language", props: {} }),
          ),
        !locked && !single
          ? progress.canSubmit
            ? UiButton(h, {
                variant: "solid",
                class: "h-12 w-full rounded-full text-base",
                onClick: BallotDeckMessage.RequestedSubmitFromInfo(),
                children: m.vote_submit(),
              })
            : submitBlockedHint
              ? h.p.class("px-1 text-center text-xs text-muted-foreground").children(submitBlockedHint)
              : null
          : null,
      ),
    }),
    !single
      ? SheetView(h, {
          key: "deck-picks-sheet",
          open: model.picksOpen,
          onOpenChange: (open) => BallotDeckMessage.SetPicksOpen({ open }),
          title: m.vote_picks_label(),
          description: m.vote_progress_picked({ voted: progress.voted, max: progress.target }),
          children: h.div.class("flex flex-col gap-4").children(
            shortlist.length === 0
              ? h.p
                  .class(
                    "rounded-2xl border border-dashed border-border bg-muted/40 px-4 py-6 text-center text-sm text-muted-foreground",
                  )
                  .children(m.vote_not_picked())
              : ranking === "ranked"
                ? h.div.class("flex flex-col gap-2.5").children(
                    h.p.class("text-xs text-muted-foreground").children(m.vote_rank_hint()),
                    h.ol.class("flex max-h-[50dvh] flex-col gap-2 overflow-y-auto").children(
                      ...shortlist.map(({ entry, vote: entryVote }, index) => {
                        const rank = entryVote.rank ?? index + 1;
                        const upIds = moveInOrder(orderedIds, entry.id, -1);
                        const downIds = moveInOrder(orderedIds, entry.id, 1);

                        return h.li
                          .key(entry.id)
                          .class(
                            `flex items-center gap-2.5 rounded-2xl border p-2 ${
                              rank === 1 ? "border-golden-hour/60 bg-golden-hour/8" : "border-border bg-muted/40"
                            }`,
                          )
                          .children(
                            h.span
                              .class(
                                `flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-semibold tabular-nums ${
                                  rank === 1 ? "bg-golden-hour text-black" : "bg-foreground/10 text-foreground"
                                }`,
                              )
                              .children(String(rank)),
                            h.button
                              .attr("type", "button")
                              .class("flex min-w-0 flex-1 items-center gap-2.5 text-start")
                              .on("click", BallotDeckMessage.JumpedToEntry({ entryId: entry.id }))
                              .children(
                                h.img
                                  .attrs({
                                    src: entryImageUrl(entry, isSeries, "thumb"),
                                    alt: entryLabelText(entry, isSeries),
                                    loading: "lazy",
                                    decoding: "async",
                                  })
                                  .class("h-11 w-14 shrink-0 rounded-lg object-cover"),
                                h.span
                                  .class("truncate font-mono text-sm font-medium tabular-nums")
                                  .children(`#${padEntry(entry.number)}`),
                              ),
                            !locked
                              ? h.div.class("flex shrink-0 items-center gap-1").children(
                                  h.button
                                    .attr("type", "button")
                                    .attr("aria-label", m.vote_rank_move_up())
                                    .disabled(upIds === null)
                                    .class(
                                      "flex size-8 items-center justify-center rounded-full bg-card text-foreground ring-1 ring-border disabled:opacity-30",
                                    )
                                    .on(
                                      "click",
                                      upIds
                                        ? BallotDeckMessage.ReorderedVotes({ entryIds: upIds })
                                        : BallotDeckMessage.SetPicksOpen({ open: true }),
                                    )
                                    .children(IconArrowUp(h, { size: 15 })),
                                  h.button
                                    .attr("type", "button")
                                    .attr("aria-label", m.vote_rank_move_down())
                                    .disabled(downIds === null)
                                    .class(
                                      "flex size-8 items-center justify-center rounded-full bg-card text-foreground ring-1 ring-border disabled:opacity-30",
                                    )
                                    .on(
                                      "click",
                                      downIds
                                        ? BallotDeckMessage.ReorderedVotes({ entryIds: downIds })
                                        : BallotDeckMessage.SetPicksOpen({ open: true }),
                                    )
                                    .children(IconArrowDown(h, { size: 15 })),
                                  h.button
                                    .attr("type", "button")
                                    .attr("aria-label", m.vote_rank_remove())
                                    .class(
                                      "flex size-8 items-center justify-center rounded-full bg-card text-muted-foreground ring-1 ring-border",
                                    )
                                    .on("click", BallotDeckMessage.Unvoted({ entryId: entry.id }))
                                    .children(IconX(h, { size: 14 })),
                                )
                              : null,
                          );
                      }),
                    ),
                  )
                : h.div.class("grid max-h-[50dvh] grid-cols-3 gap-2 overflow-y-auto").children(
                    ...shortlist.map(({ entry, vote: entryVote }) => {
                      const isFav = isFavoriteVote(entryVote, ranking);

                      return h.div
                        .key(entry.id)
                        .class(
                          `relative aspect-[4/3] overflow-hidden rounded-xl bg-muted ring-1 ${
                            isFav ? "ring-2 ring-golden-hour" : "ring-border"
                          }`,
                        )
                        .children(
                          h.button
                            .attr("type", "button")
                            .class("block size-full")
                            .on("click", BallotDeckMessage.JumpedToEntry({ entryId: entry.id }))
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
                              "pointer-events-none absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-px font-mono text-[0.625rem] text-white tabular-nums",
                            )
                            .children(`#${padEntry(entry.number)}`),
                          isFav
                            ? h.span
                                .class(
                                  "pointer-events-none absolute top-1 left-1 flex size-5 items-center justify-center rounded-full bg-golden-hour text-black",
                                )
                                .children(IconCrownFilled(h, { size: 10 }))
                            : null,
                          !locked
                            ? h.button
                                .attr("type", "button")
                                .attr("aria-label", m.vote_rank_remove())
                                .class(
                                  "absolute top-1 right-1 flex size-6 items-center justify-center rounded-full bg-black/75 text-white",
                                )
                                .on("click", BallotDeckMessage.Unvoted({ entryId: entry.id }))
                                .children(IconX(h, { size: 12 }))
                            : null,
                        );
                    }),
                  ),
            !locked
              ? h.div.class("flex flex-col gap-2").children(
                  submitBlockedHint
                    ? h.p.class("text-center text-xs text-muted-foreground").children(submitBlockedHint)
                    : null,
                  UiButton(h, {
                    variant: "solid",
                    disabled: !progress.canSubmit,
                    class: "h-12 w-full rounded-full text-base",
                    onClick: BallotDeckMessage.RequestedSubmitFromPicks(),
                    children: m.vote_submit(),
                  }),
                )
              : null,
          ),
        })
      : null,
    current && showNotes
      ? SheetView(h, {
          key: "deck-note-sheet",
          open: model.noteOpen,
          onOpenChange: (open) => BallotDeckMessage.SetNoteOpen({ open }),
          title: `${m.vote_note_label()} · #${padEntry(current.number)}`,
          description: entryMetaText(current, isSeries),
          children: NoteField(h, {
            key: `deck-note-${current.id}`,
            props: { entryId: current.id, vote, locked },
            onEmit: {
              SavedNote: ({ note }) => BallotDeckMessage.Voted({ entryId: current.id, body: { note } }),
            },
          }),
        })
      : null,
  ];
});
