import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { CreateRound, type Result, type Round } from "@/api/rounds.ts";
import { Card } from "@/components/Card.ts";
import { Counter } from "@/components/Counter.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { IconTrophy } from "@/components/icons.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastError } from "@/components/ui/toast.ts";
import { fullName } from "@/lib/names.ts";
import { NowShared } from "@/lib/now.ts";
import { roundState, tiedForFirst } from "@/lib/rounds.ts";
import { AppNavigation } from "@/routes/routes.ts";

const ResultsProps = Schema.Struct({
  round: trustedJson<Round>(),
  organizationId: Schema.String,
  results: trustedJson<ReadonlyArray<Result>>(),
  canWrite: Schema.Boolean,
});

const ResultsMessage = UiSchema.TaggedEnum({
  ClickedTiebreak: {},
  CreatedTiebreak: { roundId: Schema.String },
  FailedTiebreak: {},
});

export const Results = Html.component({
  name: "Results",
  props: ResultsProps,
  model: Schema.Null,
  message: ResultsMessage,
  reads: { now: NowShared },
}).make({
  init: () => null,
  update: {
    ClickedTiebreak: ($) => {
      const { round, results } = $.props;
      const closed = roundState(round, new Date($.reads.now)) === "Closed";
      const tied = closed ? tiedForFirst(results) : [];

      if (tied.length === 0) {
        return $.model;
      }

      const isRating = round.rules.method === "rating";

      return $.run(
        CreateRound.make({
          competitionId: round.competition_id,
          body: {
            name: `${round.name} tiebreak`,
            target: round.target,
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
  view: (h) => {
    const { round, results, canWrite } = h.props;
    const sorted = [...results].sort((a, b) => a.rank - b.rank);
    const closed = roundState(round, new Date(h.reads.now)) === "Closed";
    const tied = closed ? tiedForFirst(results) : [];
    const isRating = round.rules.method === "rating";
    const isSeries = round.target === "series";
    const creating = h.isRunning(CreateRound);

    return Card(h, {
      class: "overflow-hidden",
      children: [
        h.div.class("flex flex-wrap items-center gap-3 px-5 py-4").children(
          h.div
            .class("flex min-w-0 flex-1 flex-col gap-0.5")
            .children(
              h.h2.class("font-semibold").children("Results"),
              h.p
                .class("text-sm text-muted-foreground")
                .children(
                  round.opens_at
                    ? `Counted live. Voters see each ${isSeries ? "series" : "photo"} by its entry number, never who took it.`
                    : "Shown once the round opens.",
                ),
            ),
          canWrite && tied.length > 0
            ? UiButton(h, {
                disabled: creating,
                pending: creating,
                onClick: ResultsMessage.ClickedTiebreak(),
                children: `Tiebreak for ${tied.length} tied`,
              })
            : null,
        ),
        sorted.length === 0
          ? EmptyState(h, {
              icon: IconTrophy,
              title: isSeries ? "No series in this round yet" : "No photos in this round yet",
              description: isSeries
                ? "The series are added when the round opens."
                : "The photos are added when the round opens.",
            })
          : h.table.class("w-full text-sm").children(
              h.thead
                .class("border-y border-border bg-page text-xs text-muted-foreground")
                .children(
                  h.tr.children(
                    h.th.class("h-9 w-14 px-5 text-start font-medium").children("Rank"),
                    h.th.class("w-16 px-3 text-start font-medium").children("Entry"),
                    h.th.class("px-3 text-start font-medium").children("Participant"),
                    h.th.class("px-3 text-start font-medium max-sm:hidden").children(isSeries ? "Photos" : "Topic"),
                    isRating ? h.th.class("w-24 px-3 text-end font-medium").children("Average") : null,
                    round.rules.favorite ? h.th.class("w-24 px-3 text-end font-medium").children("Favorites") : null,
                    h.th.class("w-20 px-5 text-end font-medium").children(isRating ? "Ratings" : "Votes"),
                  ),
                ),
              h.tbody.children(
                ...sorted.map((result) =>
                  h.tr
                    .key(result.entry_id)
                    .class("border-b border-border last:border-0")
                    .children(
                      h.td.class("h-10 px-5 font-mono text-xs").children(result.votes > 0 ? String(result.rank) : "–"),
                      h.td.class("px-3 font-mono text-xs text-muted-foreground").children(String(result.number)),
                      h.td.class("px-3 font-medium wrap-anywhere").children(
                        fullName({
                          first_name: result.participant_first_name,
                          last_name: result.participant_last_name,
                        }),
                      ),
                      h.td
                        .class("px-3 text-muted-foreground max-sm:hidden")
                        .children(
                          isSeries
                            ? h.span.class("font-mono text-xs tabular-nums").children(String(result.photo_count))
                            : `${result.topic_position}. ${result.topic_name}`,
                        ),
                      isRating
                        ? h.td
                            .class("px-3 text-end font-mono text-xs")
                            .children(result.average === null ? "–" : result.average.toFixed(2))
                        : null,
                      round.rules.favorite
                        ? h.td.class("px-3 text-end font-mono text-xs").children(String(result.favorites))
                        : null,
                      h.td.class("px-5 text-end font-mono text-xs").children(Counter(h, result.votes)),
                    ),
                ),
              ),
            ),
      ],
    });
  },
});
