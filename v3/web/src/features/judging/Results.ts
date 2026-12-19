import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { CreateRound, type Result, type Round } from "@/api/rounds.ts";
import { Card } from "@/components/Card.ts";
import { Counter } from "@/components/Counter.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconCrownFilled, IconMessage, IconTrophy } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastError } from "@/components/ui/toast.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { roundState, tiedForFirst } from "@/lib/rounds.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { jurorInitials } from "./coverage.logic.ts";

// mock: seeded Picsum photo stands in for uploaded files until submissions carry an image key.
const resultThumbUrl = (submissionId: string) => `https://picsum.photos/seed/${submissionId}/160/120`;
const resultFullUrl = (submissionId: string) => `https://picsum.photos/seed/${submissionId}/1200/800`;

const ResultsProps = Schema.Struct({
  round: trustedJson<Round>(),
  organizationId: Schema.String,
  results: trustedJson<ReadonlyArray<Result>>(),
  sliceLabel: Schema.NullOr(Schema.String),
  canWrite: Schema.Boolean,
  hideHeader: Schema.optionalKey(Schema.Boolean),
  filterJurorId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  filterJurorName: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const ResultsModel = Schema.Struct({
  showUnvoted: Schema.Boolean,
  previewEntryId: Schema.NullOr(Schema.String),
});

const ResultsMessage = UiSchema.TaggedEnum({
  ToggledUnvoted: {},
  OpenedPreview: { entryId: Schema.String },
  SetPreviewOpen: { open: Schema.Boolean },
  ClickedTiebreak: {},
  CreatedTiebreak: { roundId: Schema.String },
  FailedTiebreak: {},
});

const jurorVoteTitle = (vote: Result["juror_votes"][number], isRating: boolean): string => {
  const parts = [vote.juror_name];

  if (isRating) {
    parts.push(`Rated ${vote.value}`);
  } else {
    parts.push("Picked");
  }

  if (vote.favorite) {
    parts.push("Favorite");
  }

  if (vote.note) {
    parts.push(`“${vote.note}”`);
  }

  return parts.join(" · ");
};

export const Results = Html.component({
  name: "Results",
  props: ResultsProps,
  model: ResultsModel,
  message: ResultsMessage,
  reads: { now: NowShared },
}).make({
  init: () => ({ showUnvoted: false, previewEntryId: null }),
  update: {
    ToggledUnvoted: ($) => $.evolve({ showUnvoted: !$.model.showUnvoted }),
    OpenedPreview: ($, { entryId }) => $.evolve({ previewEntryId: entryId }),
    SetPreviewOpen: ($, { open }) => (open ? $.model : $.evolve({ previewEntryId: null })),
    ClickedTiebreak: ($) => {
      const { round, results, sliceLabel } = $.props;
      const closed = roundState(round, new Date($.reads.now)) === "Closed";
      const tied = closed ? tiedForFirst(results) : [];

      if (tied.length === 0) {
        return $.model;
      }

      const isRating = round.rules.method === "rating";
      const baseName = sliceLabel ? `${sliceLabel} tiebreak` : `${round.name} tiebreak`;

      return $.run(
        CreateRound.make({
          competitionId: round.competition_id,
          body: {
            name: baseName.slice(0, 100),
            target: round.target,
            split_by: "none",
            voters: round.voters,
            rules: isRating ? round.rules : { method: "pick", max_votes: 1, favorite: false },
            source_round_id: round.id,
            entry_ids: tied.map((result) => result.entry_id),
          },
        }).pipe(
          Command.match({
            onSuccess: (created) => ResultsMessage.CreatedTiebreak({ roundId: created.id }),
            onFailure: () => ResultsMessage.FailedTiebreak(),
          }),
        ),
      );
    },
    CreatedTiebreak: ($, { roundId }) =>
      $.run(
        AppNavigation.EventJudgingRound.push({
          params: {
            organizationId: $.props.organizationId,
            competitionId: $.props.round.competition_id,
            roundId,
          },
        }).pipe(Command.asNoop),
      ),
    FailedTiebreak: ($) => $.run(toastError("Couldn't create the tiebreak round. Try again.")),
  },
  view: (h, model) => {
    const { round, organizationId, results, sliceLabel, canWrite, hideHeader, filterJurorId, filterJurorName } =
      h.props;

    const sorted = [...results].sort((a, b) => a.rank - b.rank);
    const isJury = round.voters === "jury";
    const isRating = round.rules.method === "rating";
    const isSeries = round.target === "series";
    const showTopicColumn = !isSeries && round.split_by !== "topic";
    const creating = h.isRunning(CreateRound);

    const voted = filterJurorId
      ? sorted.filter((result) => result.juror_votes.some((vote) => vote.juror_id === filterJurorId))
      : sorted.filter((result) => result.votes > 0);

    const unvoted = filterJurorId
      ? sorted.filter((result) => !result.juror_votes.some((vote) => vote.juror_id === filterJurorId))
      : sorted.filter((result) => result.votes === 0);

    const visibleRows = model.showUnvoted ? sorted : voted;
    const closed = roundState(round, new Date(h.reads.now)) === "Closed";
    const tied = closed ? tiedForFirst(results) : [];
    const entryNoun = isSeries ? "series" : sorted.length === 1 ? "photo" : "photos";

    const subtitle = !round.opens_at
      ? "Results appear once the round opens."
      : filterJurorName
        ? `${voted.length} ${isRating ? "rated" : "picked"} by ${filterJurorName}`
        : voted.length > 0
          ? `${voted.length} ${isRating ? "rated" : "picked"} of ${sorted.length} ${entryNoun}`
          : `${sorted.length} ${entryNoun} in this ${sliceLabel ? "category" : "round"} · no votes yet`;

    const showHeaderBar = !hideHeader || (canWrite && tied.length > 0);

    const previewEntry = model.previewEntryId
      ? (sorted.find((item) => item.entry_id === model.previewEntryId) ?? null)
      : null;

    return h.div.children(
      Card(h, {
        class: "overflow-hidden",
        children: [
          showHeaderBar
            ? h.div.class("flex flex-wrap items-center justify-between gap-3 px-5 py-3.5").children(
                !hideHeader
                  ? h.div
                      .class("flex min-w-0 flex-1 flex-col gap-0.5")
                      .children(
                        h.h2.class("text-sm font-semibold text-foreground").children(sliceLabel ?? "Results"),
                        h.p.class("text-xs text-muted-foreground tabular-nums").children(subtitle),
                      )
                  : h.span.class("text-xs font-medium text-muted-foreground").children("Tied for first place"),
                canWrite && tied.length > 0
                  ? UiButton(h, {
                      disabled: creating,
                      pending: creating,
                      onClick: ResultsMessage.ClickedTiebreak(),
                      children: `Tiebreak for ${tied.length} tied`,
                    })
                  : null,
              )
            : null,
          sorted.length === 0
            ? EmptyState(h, {
                icon: IconTrophy,
                title: isSeries ? "No series in this round yet" : "No photos in this round yet",
                description: round.opens_at
                  ? isSeries
                    ? "No participant series match this scope."
                    : "No submitted photos match this scope."
                  : "Results appear once the round opens.",
              })
            : visibleRows.length === 0
              ? h.div
                  .class(showHeaderBar ? "border-t border-border px-5 py-10 text-center" : "px-5 py-10 text-center")
                  .children(
                    h.p
                      .class("text-sm font-medium text-foreground")
                      .children(filterJurorName ? `No votes from ${filterJurorName} yet` : "No votes yet"),
                    h.p
                      .class("mt-1 text-xs text-muted-foreground")
                      .children(
                        filterJurorName
                          ? "Click the juror chip again to view all votes."
                          : `Votes will appear here live as ${isJury ? "jurors" : "participants"} submit them.`,
                      ),
                    !filterJurorId && unvoted.length > 0
                      ? h.button
                          .attr("type", "button")
                          .class(
                            "mt-3 cursor-pointer text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground",
                          )
                          .on("click", ResultsMessage.ToggledUnvoted())
                          .children(`Show all ${unvoted.length} unvoted ${entryNoun}`)
                      : null,
                  )
              : h.div.children(
                  h.table.class("w-full text-sm").children(
                    h.thead
                      .class(
                        showHeaderBar
                          ? "border-y border-border bg-page text-xs text-muted-foreground"
                          : "border-b border-border bg-page text-xs text-muted-foreground",
                      )
                      .children(
                        h.tr.children(
                          h.th.class("h-9 w-14 px-5 text-start font-medium").children("Rank"),
                          !isSeries ? h.th.class("w-20 px-2 text-start font-medium").children("Photo") : null,
                          h.th.class("w-16 px-3 text-start font-medium").children("Entry"),
                          h.th.class("px-3 text-start font-medium").children("Participant"),
                          isSeries
                            ? h.th.class("px-3 text-start font-medium max-sm:hidden").children("Photos")
                            : showTopicColumn
                              ? h.th.class("px-3 text-start font-medium max-sm:hidden").children("Topic")
                              : null,
                          isJury ? h.th.class("px-3 text-start font-medium").children("Voted by") : null,
                          isRating ? h.th.class("w-20 px-3 text-end font-medium").children("Avg") : null,
                          round.rules.favorite
                            ? h.th.class("w-20 px-3 text-end font-medium").children("Favorite")
                            : null,
                          h.th.class("w-20 px-5 text-end font-medium").children(isRating ? "Ratings" : "Votes"),
                        ),
                      ),
                    h.tbody.children(
                      ...visibleRows.map((result) => {
                        const participantHref = AppRoute.EventParticipant.href({
                          params: {
                            organizationId,
                            competitionId: round.competition_id,
                            participantId: result.participant_id,
                          },
                        });

                        const isWinner = result.votes > 0 && result.rank === 1;

                        const shownVotes = filterJurorId
                          ? result.juror_votes.filter((vote) => vote.juror_id === filterJurorId)
                          : result.juror_votes;

                        return h.tr
                          .key(result.entry_id)
                          .class(
                            result.votes === 0
                              ? "border-b border-border text-muted-foreground transition-colors last:border-0 hover:bg-page/60"
                              : "border-b border-border transition-colors last:border-0 hover:bg-page/60",
                          )
                          .children(
                            h.td
                              .class(
                                isWinner
                                  ? "h-13 px-5 font-mono text-xs font-semibold text-foreground tabular-nums"
                                  : "h-13 px-5 font-mono text-xs tabular-nums",
                              )
                              .children(result.votes > 0 ? `#${result.rank}` : "–"),
                            !isSeries
                              ? h.td.class("px-2 py-1.5").children(
                                  result.submission_id
                                    ? h.button
                                        .attr("type", "button")
                                        .attr("aria-label", `Preview entry #${result.number}`)
                                        .class(
                                          "block cursor-pointer overflow-hidden rounded border border-border bg-muted",
                                        )
                                        .on("click", ResultsMessage.OpenedPreview({ entryId: result.entry_id }))
                                        .children(
                                          h.img
                                            .attrs({
                                              src: resultThumbUrl(result.submission_id),
                                              alt: `Entry ${result.number}`,
                                              width: "56",
                                              height: "40",
                                              loading: "lazy",
                                            })
                                            .class("block h-10 w-14 object-cover transition-transform hover:scale-105"),
                                        )
                                    : h.span.class("inline-block h-10 w-14 rounded border border-border bg-muted"),
                                )
                              : null,
                            h.td
                              .class("px-3 font-mono text-xs text-muted-foreground tabular-nums")
                              .children(`#${result.number}`),
                            h.td.class("px-3 font-medium wrap-anywhere").children(
                              h.a
                                .attr("href", participantHref)
                                .class("text-foreground no-underline hover:underline")
                                .children(
                                  fullName({
                                    first_name: result.participant_first_name,
                                    last_name: result.participant_last_name,
                                  }),
                                ),
                            ),
                            isSeries
                              ? h.td
                                  .class("px-3 font-mono text-xs text-muted-foreground tabular-nums max-sm:hidden")
                                  .children(String(result.photo_count))
                              : showTopicColumn
                                ? h.td
                                    .class("px-3 text-muted-foreground max-sm:hidden")
                                    .children(`${result.topic_position}. ${result.topic_name}`)
                                : null,
                            isJury
                              ? h.td.class("px-3").children(
                                  shownVotes.length === 0
                                    ? h.span.class("text-xs text-muted-foreground/50").children("–")
                                    : h.div.class("flex flex-wrap items-center gap-1.5").children(
                                        ...shownVotes.map((vote) =>
                                          h.button
                                            .key(vote.juror_id)
                                            .attr("type", "button")
                                            .attr("title", jurorVoteTitle(vote, isRating))
                                            .class(
                                              vote.favorite
                                                ? "inline-flex cursor-pointer items-center gap-1 rounded-full border border-golden-hour/35 bg-golden-hour/10 px-2 py-0.5 text-[11px] font-medium text-golden-hour-ink transition-colors hover:border-golden-hour"
                                                : "inline-flex cursor-pointer items-center gap-1 rounded-full border border-border bg-page px-2 py-0.5 text-[11px] text-foreground transition-colors hover:bg-muted",
                                            )
                                            .on("click", ResultsMessage.OpenedPreview({ entryId: result.entry_id }))
                                            .children(
                                              h.span.children(
                                                shownVotes.length === 1
                                                  ? vote.juror_name
                                                  : jurorInitials(vote.juror_name),
                                              ),
                                              isRating
                                                ? h.span
                                                    .class("font-mono text-[10px] text-muted-foreground tabular-nums")
                                                    .children(String(vote.value))
                                                : null,
                                              vote.favorite
                                                ? IconCrownFilled(h, { size: 11, class: "shrink-0 text-golden-hour" })
                                                : null,
                                              vote.note
                                                ? IconMessage(h, {
                                                    size: 11,
                                                    class: "shrink-0 text-muted-foreground",
                                                  })
                                                : null,
                                            ),
                                        ),
                                      ),
                                )
                              : null,
                            isRating
                              ? h.td
                                  .class("px-3 text-end font-mono text-xs tabular-nums")
                                  .children(result.average === null ? "–" : result.average.toFixed(2))
                              : null,
                            round.rules.favorite
                              ? h.td
                                  .class("px-3 text-end font-mono text-xs tabular-nums")
                                  .children(
                                    result.favorites > 0
                                      ? h.span
                                          .class(
                                            "inline-flex items-center justify-end gap-1 font-medium text-golden-hour-ink",
                                          )
                                          .children(
                                            IconCrownFilled(h, { size: 13, class: "text-golden-hour" }),
                                            result.favorites > 1 ? String(result.favorites) : null,
                                          )
                                      : h.span.class("text-muted-foreground/50").children("–"),
                                  )
                              : null,
                            h.td
                              .class("px-5 text-end font-mono text-xs tabular-nums")
                              .children(Counter(h, result.votes)),
                          );
                      }),
                    ),
                  ),
                  !filterJurorId && unvoted.length > 0
                    ? h.div.class("flex justify-center border-t border-border bg-page/40 px-5 py-2.5").children(
                        h.button
                          .attr("type", "button")
                          .class(
                            "cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
                          )
                          .on("click", ResultsMessage.ToggledUnvoted())
                          .children(
                            model.showUnvoted
                              ? `Hide ${unvoted.length} unvoted ${entryNoun}`
                              : `Show ${unvoted.length} unvoted ${entryNoun}`,
                          ),
                      )
                    : null,
                ),
        ],
      }),
      FormDialogView(h, {
        key: "result-preview-dialog",
        open: previewEntry !== null,
        onOpenChange: (open) => ResultsMessage.SetPreviewOpen({ open }),
        title: previewEntry
          ? `Entry #${previewEntry.number} · ${fullName({
              first_name: previewEntry.participant_first_name,
              last_name: previewEntry.participant_last_name,
            })}`
          : "Entry preview",
        description: previewEntry
          ? `${sliceLabel ?? round.name} · ${previewEntry.votes > 0 ? `Rank #${previewEntry.rank}` : "Unvoted"} · ${previewEntry.votes} ${previewEntry.votes === 1 ? "vote" : "votes"}`
          : undefined,
        class: "max-w-2xl",
        children: previewEntry
          ? h.div.class("flex flex-col gap-4").children(
              !isSeries && previewEntry.submission_id
                ? h.div.class("overflow-hidden rounded-lg border border-border bg-muted").children(
                    h.img
                      .attrs({
                        src: resultFullUrl(previewEntry.submission_id),
                        alt: `Entry ${previewEntry.number}`,
                      })
                      .class("max-h-[55vh] w-full object-cover"),
                  )
                : null,
              isJury
                ? previewEntry.juror_votes.length === 0
                  ? h.p.class("text-xs text-muted-foreground").children("No jury votes on this entry yet.")
                  : h.div.class("flex flex-col gap-2").children(
                      h.span.class("text-xs font-medium text-muted-foreground").children("Jury votes"),
                      h.ul
                        .class("divide-y divide-border overflow-hidden rounded-lg border border-border bg-page/50")
                        .children(
                          ...previewEntry.juror_votes.map((vote) =>
                            h.li
                              .key(vote.juror_id)
                              .class("flex flex-col gap-1 px-3.5 py-2.5 text-xs")
                              .children(
                                h.div
                                  .class("flex items-center justify-between gap-2")
                                  .children(
                                    h.span.class("font-medium text-foreground").children(vote.juror_name),
                                    h.div
                                      .class("flex items-center gap-2")
                                      .children(
                                        vote.favorite
                                          ? h.span
                                              .class(
                                                "inline-flex items-center gap-1 rounded-full bg-golden-hour/12 px-2 py-0.5 text-[11px] font-medium text-golden-hour-ink",
                                              )
                                              .children(
                                                IconCrownFilled(h, { size: 11, class: "text-golden-hour" }),
                                                "Favorite",
                                              )
                                          : null,
                                        h.span
                                          .class("font-mono text-muted-foreground tabular-nums")
                                          .children(isRating ? `Rated ${vote.value}` : "Picked"),
                                      ),
                                  ),
                                vote.note ? h.p.class("text-xs text-muted-foreground").children(vote.note) : null,
                              ),
                          ),
                        ),
                    )
                : null,
            )
          : null,
      }),
    );
  },
});
