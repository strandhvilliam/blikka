import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { NumberField } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { CreateRound, type Result, type Round, type RoundRanking } from "@/api/rounds.ts";
import { Card } from "@/components/Card.ts";
import { Counter } from "@/components/Counter.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { IconCrownFilled, IconMessage, IconPlus, IconTrophy } from "@/components/icons.ts";
import { UiButton, UiCheckbox, UiSegmentedControl } from "@/components/ui/kit.ts";
import { toastError } from "@/components/ui/toast.ts";
import { fullName } from "@/lib/names.ts";
import { roundNumber, tiedForTop } from "@/lib/rounds.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { jurorInitials } from "./coverage.logic.ts";

// mock: seeded Picsum photo stands in for uploaded files until submissions carry an image key.
const resultThumbUrl = (submissionId: string) => `https://picsum.photos/seed/${submissionId}/160/120`;
const resultFullUrl = (submissionId: string) => `https://picsum.photos/seed/${submissionId}/1200/800`;

const VotersSchema = Schema.Literals(["jury", "participants"]);
const RankingSchema = Schema.Literals(["none", "favorite", "ranked"]);

const ResultsProps = Schema.Struct({
  round: trustedJson<Round>(),
  rounds: Schema.optionalKey(trustedJson<ReadonlyArray<Round>>()),
  organizationId: Schema.String,
  results: trustedJson<ReadonlyArray<Result>>(),
  sliceLabel: Schema.NullOr(Schema.String),
  sliceTopicId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  sliceClassId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  sliceDivisionId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  canWrite: Schema.Boolean,
  hideHeader: Schema.optionalKey(Schema.Boolean),
  filterJurorId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  filterJurorName: Schema.optionalKey(Schema.NullOr(Schema.String)),
});

const ResultsModel = Schema.Struct({
  showUnvoted: Schema.Boolean,
  previewEntryId: Schema.NullOr(Schema.String),
  selectedIds: Schema.Array(Schema.String),
  followUpOpen: Schema.Boolean,
  followUpVoters: VotersSchema,
  followUpSize: Schema.Int,
  followUpRanking: RankingSchema,
});

const ResultsMessage = UiSchema.TaggedEnum({
  ToggledUnvoted: {},
  OpenedPreview: { entryId: Schema.String },
  SetPreviewOpen: { open: Schema.Boolean },
  ToggledEntry: { entryId: Schema.String },
  SelectedIds: { ids: Schema.Array(Schema.String) },
  OpenedFollowUp: { presetIds: Schema.optionalKey(Schema.Array(Schema.String)) },
  SetFollowUpOpen: { open: Schema.Boolean },
  SetFollowUpVoters: { voters: VotersSchema },
  SetFollowUpSize: { value: Schema.NullOr(Schema.Number) },
  SetFollowUpRanking: { ranking: RankingSchema },
  SubmittedFollowUp: {},
  CreatedFollowUp: { roundId: Schema.String },
  FailedFollowUp: {},
});

const voteBadgeLabel = (vote: Result["juror_votes"][number], ranking: RoundRanking): string | null => {
  if (ranking === "ranked" && vote.rank !== null) {
    return `#${vote.rank}`;
  }

  return null;
};

const jurorVoteTitle = (vote: Result["juror_votes"][number], ranking: RoundRanking): string => {
  const parts = [vote.juror_name];

  if (ranking === "ranked" && vote.rank !== null) {
    parts.push(`#${vote.rank}`);
  } else if (ranking === "favorite" && vote.rank === 1) {
    parts.push("Favorite");
  } else {
    parts.push("Shortlisted");
  }

  if (vote.note) {
    parts.push(`“${vote.note}”`);
  }

  return parts.join(" · ");
};

const clampSize = (value: number | null, max: number, fallback: number): number => {
  if (value === null || !Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(1, Math.min(Math.max(1, max), Math.round(value)));
};

export const Results = Html.component({
  name: "Results",
  props: ResultsProps,
  model: ResultsModel,
  message: ResultsMessage,
}).make({
  init: ($) => ({
    showUnvoted: false,
    previewEntryId: null,
    selectedIds: [],
    followUpOpen: false,
    followUpVoters: $.props.round.voters,
    followUpSize: 1,
    followUpRanking: "none",
  }),
  update: {
    ToggledUnvoted: ($) => $.evolve({ showUnvoted: !$.model.showUnvoted }),
    OpenedPreview: ($, { entryId }) => $.evolve({ previewEntryId: entryId }),
    SetPreviewOpen: ($, { open }) => (open ? $.model : $.evolve({ previewEntryId: null })),
    ToggledEntry: ($, { entryId }) => {
      const exists = $.model.selectedIds.includes(entryId);

      return $.evolve({
        selectedIds: exists ? $.model.selectedIds.filter((id) => id !== entryId) : [...$.model.selectedIds, entryId],
      });
    },
    SelectedIds: ($, { ids }) => $.evolve({ selectedIds: [...ids] }),
    OpenedFollowUp: ($, { presetIds }) => {
      const ids = presetIds ?? $.model.selectedIds;

      if (ids.length === 0) {
        return $.model;
      }

      return $.evolve({
        selectedIds: [...ids],
        followUpOpen: true,
        followUpVoters: $.props.round.voters,
        followUpSize: 1,
        followUpRanking: "none",
      });
    },
    SetFollowUpOpen: ($, { open }) => $.evolve({ followUpOpen: open }),
    SetFollowUpVoters: ($, { voters }) =>
      $.evolve({
        followUpVoters: voters,
        followUpRanking:
          voters === "participants"
            ? "none"
            : $.model.followUpSize > 1 && $.model.followUpRanking === "none"
              ? "ranked"
              : $.model.followUpRanking,
      }),
    SetFollowUpSize: ($, { value }) => {
      const next = clampSize(value, $.model.selectedIds.length, $.model.followUpSize);

      return $.evolve({
        followUpSize: next,
        followUpRanking:
          next === 1
            ? "none"
            : $.model.followUpRanking === "none" && $.model.followUpVoters === "jury"
              ? "ranked"
              : $.model.followUpRanking,
      });
    },
    SetFollowUpRanking: ($, { ranking }) => $.evolve({ followUpRanking: ranking }),
    SubmittedFollowUp: ($) => {
      const { round, sliceTopicId, sliceClassId, sliceDivisionId } = $.props;
      const entryIds = $.model.selectedIds;

      if (entryIds.length === 0) {
        return $.model;
      }

      const shortlistSize = Math.min($.model.followUpSize, entryIds.length);

      const ranking: RoundRanking =
        shortlistSize === 1 || $.model.followUpVoters === "participants" ? "none" : $.model.followUpRanking;

      return $.run(
        CreateRound.make({
          competitionId: round.competition_id,
          body: {
            target: round.target,
            split_by: "none",
            voters: $.model.followUpVoters,
            shortlist_size: shortlistSize,
            ranking,
            source_round_id: round.id,
            entry_ids: [...entryIds],
            topic_id: sliceTopicId ?? null,
            class_id: sliceTopicId ? null : (sliceClassId ?? null),
            division_id: sliceTopicId || sliceClassId ? null : (sliceDivisionId ?? null),
          },
        }).pipe(
          Command.match({
            onSuccess: (created) => ResultsMessage.CreatedFollowUp({ roundId: created.id }),
            onFailure: () => ResultsMessage.FailedFollowUp(),
          }),
        ),
      );
    },
    CreatedFollowUp: ($, { roundId }) =>
      $.evolve({ followUpOpen: false, selectedIds: [] }).run(
        AppNavigation.EventJudgingRound.push({
          params: {
            organizationId: $.props.organizationId,
            competitionId: $.props.round.competition_id,
            roundId,
          },
        }).pipe(Command.asNoop),
      ),
    FailedFollowUp: ($) => $.run(toastError("Couldn't create the follow-up round. Try again.")),
  },
  view: (h, model) => {
    const { round, rounds, organizationId, results, sliceLabel, canWrite, hideHeader, filterJurorId, filterJurorName } =
      h.props;

    const isJury = round.voters === "jury";
    const isSeries = round.target === "series";
    const showTopicColumn = !isSeries && round.split_by !== "topic" && !round.topic_id;
    const creating = h.isRunning(CreateRound);
    const hasTopColumn = round.ranking === "favorite" || round.ranking === "ranked";

    const voted = filterJurorId
      ? results.filter((result) => result.juror_votes.some((vote) => vote.juror_id === filterJurorId))
      : results.filter((result) => result.picks > 0);

    const unvoted = filterJurorId
      ? results.filter((result) => !result.juror_votes.some((vote) => vote.juror_id === filterJurorId))
      : results.filter((result) => result.picks === 0);

    const visibleRows = model.showUnvoted ? results : voted;
    const tied = tiedForTop(results);
    const entryNoun = isSeries ? "series" : results.length === 1 ? "photo" : "photos";
    const selectedSet = new Set(model.selectedIds);
    const nextRoundNum = roundNumber(round, rounds) + 1;

    const subtitle = !round.opens_at
      ? "Results appear once the round opens."
      : filterJurorName
        ? `${voted.length} shortlisted by ${filterJurorName}`
        : voted.length > 0
          ? `${voted.length} shortlisted of ${results.length} ${entryNoun}`
          : `${results.length} ${entryNoun} in this ${sliceLabel ? "category" : "round"} · no picks yet`;

    const showHeaderBar = !hideHeader || (canWrite && (tied.length > 0 || model.selectedIds.length > 0));

    const previewEntry = model.previewEntryId
      ? (results.find((item) => item.entry_id === model.previewEntryId) ?? null)
      : null;

    const followUpNotice =
      round.split_by === "none" && round.opens_at && !round.closes_at
        ? "Creating this follow-up round will close the current round automatically."
        : "The new round starts as a draft so you can assign jurors and open when ready.";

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
                  : h.span
                      .class("text-xs font-medium text-muted-foreground")
                      .children(
                        model.selectedIds.length > 0
                          ? `${model.selectedIds.length} selected for Round ${nextRoundNum}`
                          : `${tied.length} tied at the top`,
                      ),
                canWrite
                  ? h.div.class("flex flex-wrap items-center gap-2").children(
                      model.selectedIds.length > 0
                        ? [
                            UiButton(h, {
                              variant: "ghost",
                              onClick: ResultsMessage.SelectedIds({ ids: [] }),
                              children: "Clear",
                            }),
                            UiButton(h, {
                              variant: "solid",
                              disabled: creating,
                              onClick: ResultsMessage.OpenedFollowUp({}),
                              children: [
                                IconPlus(h, { size: 14 }),
                                `Start Round ${nextRoundNum} (${model.selectedIds.length})`,
                              ],
                            }),
                          ]
                        : tied.length > 0
                          ? UiButton(h, {
                              disabled: creating,
                              onClick: ResultsMessage.OpenedFollowUp({
                                presetIds: tied.map((item) => item.entry_id),
                              }),
                              children: `Start Round ${nextRoundNum} for ${tied.length} tied`,
                            })
                          : null,
                    )
                  : null,
              )
            : null,
          results.length === 0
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
                      .children(filterJurorName ? `No picks from ${filterJurorName} yet` : "No picks yet"),
                    h.p
                      .class("mt-1 text-xs text-muted-foreground")
                      .children(
                        filterJurorName
                          ? "Click the juror chip again to view all picks."
                          : `Shortlist picks will appear here live as ${isJury ? "jurors" : "participants"} vote.`,
                      ),
                    !filterJurorId && unvoted.length > 0
                      ? h.button
                          .attr("type", "button")
                          .class(
                            "mt-3 cursor-pointer text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground",
                          )
                          .on("click", ResultsMessage.ToggledUnvoted())
                          .children(`Show all ${unvoted.length} unpicked ${entryNoun}`)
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
                          canWrite ? h.th.class("h-9 w-10 ps-4 text-start font-medium").children("") : null,
                          !isSeries ? h.th.class("w-20 px-2 text-start font-medium").children("Photo") : null,
                          h.th.class("w-16 px-3 text-start font-medium").children("Entry"),
                          h.th.class("px-3 text-start font-medium").children("Participant"),
                          isSeries
                            ? h.th.class("px-3 text-start font-medium max-sm:hidden").children("Photos")
                            : showTopicColumn
                              ? h.th.class("px-3 text-start font-medium max-sm:hidden").children("Topic")
                              : null,
                          isJury ? h.th.class("px-3 text-start font-medium").children("Shortlisted by") : null,
                          hasTopColumn
                            ? h.th
                                .class("w-20 px-3 text-end font-medium")
                                .children(round.ranking === "ranked" ? "#1" : "Favorite")
                            : null,
                          h.th.class("w-20 px-5 text-end font-medium").children("Picks"),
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

                        const checked = selectedSet.has(result.entry_id);

                        const shownVotes = filterJurorId
                          ? result.juror_votes.filter((vote) => vote.juror_id === filterJurorId)
                          : result.juror_votes;

                        return h.tr
                          .key(result.entry_id)
                          .class(
                            checked
                              ? "border-b border-border bg-blue-hour/[0.04] transition-colors last:border-0"
                              : result.picks === 0
                                ? "border-b border-border text-muted-foreground transition-colors last:border-0 hover:bg-page/60"
                                : "border-b border-border transition-colors last:border-0 hover:bg-page/60",
                          )
                          .children(
                            canWrite
                              ? h.td.class("ps-4").children(
                                  UiCheckbox(h, {
                                    key: `select-${result.entry_id}`,
                                    checked,
                                    "aria-label": `Select entry #${result.number} for follow-up round`,
                                    onToggle: ResultsMessage.ToggledEntry({ entryId: result.entry_id }),
                                  }),
                                )
                              : null,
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
                                        ...shownVotes.map((vote) => {
                                          const isTop = vote.rank === 1;
                                          const badge = voteBadgeLabel(vote, round.ranking);

                                          return h.button
                                            .key(vote.juror_id)
                                            .attr("type", "button")
                                            .attr("title", jurorVoteTitle(vote, round.ranking))
                                            .class(
                                              isTop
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
                                              badge
                                                ? h.span.class("font-mono text-[10px] tabular-nums").children(badge)
                                                : null,
                                              round.ranking === "favorite" && isTop
                                                ? IconCrownFilled(h, { size: 11, class: "shrink-0 text-golden-hour" })
                                                : null,
                                              vote.note
                                                ? IconMessage(h, {
                                                    size: 11,
                                                    class: "shrink-0 text-muted-foreground",
                                                  })
                                                : null,
                                            );
                                        }),
                                      ),
                                )
                              : null,
                            hasTopColumn
                              ? h.td
                                  .class("px-3 text-end font-mono text-xs tabular-nums")
                                  .children(
                                    result.top_picks > 0
                                      ? h.span
                                          .class(
                                            "inline-flex items-center justify-end gap-1 font-medium text-golden-hour-ink",
                                          )
                                          .children(
                                            IconCrownFilled(h, { size: 13, class: "text-golden-hour" }),
                                            result.top_picks > 1 ? String(result.top_picks) : null,
                                          )
                                      : h.span.class("text-muted-foreground/50").children("–"),
                                  )
                              : null,
                            h.td
                              .class("px-5 text-end font-mono text-xs tabular-nums")
                              .children(Counter(h, result.picks)),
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
                              ? `Hide ${unvoted.length} unpicked ${entryNoun}`
                              : `Show ${unvoted.length} unpicked ${entryNoun}`,
                          ),
                      )
                    : null,
                ),
        ],
      }),
      FormDialogView(h, {
        key: "follow-up-round-dialog",
        open: model.followUpOpen,
        onOpenChange: (open) => ResultsMessage.SetFollowUpOpen({ open }),
        title: `Start Round ${nextRoundNum}${sliceLabel ? ` · ${sliceLabel}` : ""}`,
        description: `${model.selectedIds.length} selected ${isSeries ? "series" : model.selectedIds.length === 1 ? "photo" : "photos"}. ${followUpNotice}`,
        class: "max-w-md",
        children: h.form
          .class("flex flex-col gap-5")
          .on("submit", ResultsMessage.SubmittedFollowUp())
          .children(
            h.div.class("flex flex-col gap-2").children(
              h.span.class("text-sm font-medium text-foreground").children("Who votes?"),
              UiSegmentedControl(h, {
                key: "follow-up-voters",
                "aria-label": "Who votes in this round",
                value: model.followUpVoters,
                options: [
                  { value: "jury", label: "Jury" },
                  { value: "participants", label: "Participants" },
                ],
                onChange: (voters) => ResultsMessage.SetFollowUpVoters({ voters }),
              }),
            ),
            h.div.class("flex items-center justify-between gap-4").children(
              h.div
                .class("flex flex-col gap-0.5")
                .children(
                  h.span.class("text-sm font-medium text-foreground").children("Shortlist size"),
                  h.span
                    .class("text-xs text-muted-foreground")
                    .children("Pick 1 for a tiebreak, or more for a final shortlist."),
                ),
              NumberField(h, {
                key: "follow-up-size",
                props: { value: model.followUpSize, min: 1, max: Math.max(1, model.selectedIds.length), step: 1 },
                onEmit: {
                  Updated: ({ value }) => ResultsMessage.SetFollowUpSize({ value }),
                  Committed: ({ value }) => ResultsMessage.SetFollowUpSize({ value }),
                },
                view: (num) =>
                  num
                    .root(h.div.attr("data-slot", "number-input"))
                    .children(
                      num
                        .group(h.div.attr("data-slot", "number-input-group").class("w-20"))
                        .children(
                          num.input(
                            h.input
                              .attr("data-slot", "number-input-control")
                              .attr("aria-label", "Shortlist size")
                              .class("h-9 text-center font-mono text-sm"),
                          ),
                        ),
                    ),
              }),
            ),
            model.followUpSize > 1 && model.followUpVoters === "jury"
              ? h.div.class("flex flex-col gap-2").children(
                  h.span.class("text-sm font-medium text-foreground").children("Ordering"),
                  UiSegmentedControl(h, {
                    key: "follow-up-ranking",
                    "aria-label": "Follow-up shortlist ordering",
                    value: model.followUpRanking,
                    options: [
                      { value: "ranked", label: "Ranked 1–N" },
                      { value: "favorite", label: "+ 1 favorite" },
                      { value: "none", label: "Unordered" },
                    ],
                    onChange: (ranking) => ResultsMessage.SetFollowUpRanking({ ranking }),
                  }),
                )
              : null,
            UiButton(h, {
              type: "submit",
              variant: "solid",
              class: "self-end",
              disabled: creating || model.selectedIds.length === 0,
              pending: creating,
              children: `Create Round ${nextRoundNum}`,
            }),
          ),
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
          ? `${sliceLabel ?? "Results"} · ${previewEntry.picks} ${previewEntry.picks === 1 ? "pick" : "picks"}`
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
                      .class("max-h-[55vh] w-full object-contain"),
                  )
                : null,
              isJury
                ? previewEntry.juror_votes.length === 0
                  ? h.p.class("text-xs text-muted-foreground").children("No jury picks on this entry yet.")
                  : h.div.class("flex flex-col gap-2").children(
                      h.span.class("text-xs font-medium text-muted-foreground").children("Jury picks"),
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
                                        round.ranking === "favorite" && vote.rank === 1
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
                                          .children(
                                            round.ranking === "ranked" && vote.rank !== null
                                              ? `#${vote.rank}`
                                              : "Shortlisted",
                                          ),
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
