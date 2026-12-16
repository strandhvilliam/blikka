import { IconEyeOff } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { entryMetaText, NoteField } from "../BallotControls.ts";
import { padEntry, progressSegments } from "../BallotView.logic.ts";
import { BallotDeckDef, BallotDeckMessage, type DeckSheetsContext } from "./BallotDeck.def.ts";

export const DeckSheetsFragment = BallotDeckDef.fragment((h, ctx: DeckSheetsContext) => {
  const { detail, allEntries, locked, rulesLabel, deadlineText, showNotes } = h.props;
  const { model, isSeries, single, progress, current, vote, savedIds } = ctx;
  const { ballot, votes } = detail;
  const { rules } = ballot;
  const voteSegments = progressSegments(progress.voted, progress.target, 24);

  return [
    SheetView(h, {
      key: "deck-info-sheet",
      open: model.infoOpen,
      onOpenChange: (open) => BallotDeckMessage.SetInfoOpen({ open }),
      title: ballot.round_name,
      description: ballot.competition_name,
      children: h.div.class("flex flex-col gap-5").children(
        !single
          ? h.div.class("flex flex-col gap-2").children(
              h.div
                .class("flex items-baseline justify-between gap-3")
                .children(
                  h.span
                    .class("text-sm font-medium")
                    .children(m.vote_reviewed_of({ voted: progress.voted, total: progress.target })),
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
            !locked && savedIds.size > 0
              ? h.div
                  .class("flex items-baseline justify-between gap-4 py-3 text-sm")
                  .children(
                    h.dt.class("shrink-0 text-muted-foreground").children(m.vote_filter_saved()),
                    h.dd.class("font-mono font-medium tabular-nums").children(String(savedIds.size)),
                  )
              : null,
          ),
        !locked && (single || savedIds.size > 0)
          ? h.p
              .class("px-1 text-xs leading-relaxed text-pretty text-muted-foreground")
              .children(m.vote_saved_only_hint())
          : null,
        h.div
          .class("flex items-center justify-between gap-4 px-1")
          .children(
            h.span.class("text-sm font-medium text-muted-foreground").children(m.live_language()),
            LanguageSelect(h, { key: "deck-info-language", props: {} }),
          ),
        !locked && !single && votes.length > 0
          ? UiButton(h, {
              variant: "solid",
              class: "h-12 w-full text-base",
              onClick: BallotDeckMessage.RequestedSubmitFromInfo(),
              children: m.vote_submit(),
            })
          : null,
      ),
    }),
    current && showNotes
      ? SheetView(h, {
          key: "deck-note-sheet",
          open: model.noteOpen,
          onOpenChange: (open) => BallotDeckMessage.SetNoteOpen({ open }),
          title: `${m.vote_note_label()} · #${padEntry(current.number)}`,
          description: entryMetaText(current, isSeries),
          children: NoteField(h, {
            key: `deck-note-${current.id}`,
            props: { entryId: current.id, rules, vote, locked },
            onEmit: {
              SavedNote: ({ note }) => BallotDeckMessage.Voted({ entryId: current.id, body: { note } }),
            },
          }),
        })
      : null,
  ];
});
