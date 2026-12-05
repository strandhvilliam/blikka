import { IconTrophy } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { toast } from "@ui-sdk/react/toast";
import { createRoundMutation, resultsQuery, type Round } from "@/api/rounds.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { Card } from "@/components/Card.tsx";
import { Counter } from "@/components/Counter.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { whileOpen } from "@/lib/live.ts";
import { fullName } from "@/lib/names.ts";
import { roundState, tiedForFirst } from "@/lib/rounds.ts";
import { useNow } from "@/lib/useNow.ts";

export function Results({ round, canWrite }: { round: Round; canWrite: boolean }) {
  const { data: results } = useSuspenseQuery({ ...resultsQuery(round), refetchInterval: () => whileOpen(round) });
  const create = useMutation(createRoundMutation(round.competition_id));
  const navigate = useNavigate();
  const { organization_id: organizationId } = useCompetition();
  const sorted = [...results].sort((a, b) => a.rank - b.rank);
  const closed = roundState(round, useNow()) === "Closed";
  const tied = closed ? tiedForFirst(results) : [];
  const isRating = round.rules.method === "rating";
  const isSeries = round.target === "series";

  const tiebreak = () =>
    create.mutate(
      {
        name: `${round.name} tiebreak`,
        target: round.target,
        voters: round.voters,
        rules: isRating ? round.rules : { method: "pick", max_votes: 1, favorite: false },
        source_round_id: round.id,
        entry_ids: tied.map((result) => result.entry_id),
      },
      {
        onSuccess: (created) =>
          navigate({
            to: "/dashboard/$organizationId/events/$competitionId/judging/$roundId",
            params: { organizationId, competitionId: round.competition_id, roundId: created.id },
          }),
        onError: () => toast.error("Couldn't create the tiebreak round. Try again."),
      },
    );

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 px-5 py-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 className="font-semibold">Results</h2>
          <p className="text-sm text-muted-foreground">
            {round.opens_at
              ? `Counted live. Voters see each ${isSeries ? "series" : "photo"} by its entry number, never who took it.`
              : "Shown once the round opens."}
          </p>
        </div>
        {canWrite && tied.length > 0 && (
          <Button disabled={create.isPending} onClick={tiebreak}>
            Tiebreak for {tied.length} tied
          </Button>
        )}
      </div>
      {sorted.length === 0 ? (
        <EmptyState
          icon={IconTrophy}
          title={isSeries ? "No series in this round yet" : "No photos in this round yet"}
          description={
            isSeries ? "The series are added when the round opens." : "The photos are added when the round opens."
          }
        />
      ) : (
        <table className="w-full text-sm">
          <thead className="border-y border-border bg-page text-xs text-muted-foreground">
            <tr>
              <th className="h-9 w-14 px-5 text-start font-medium">Rank</th>
              <th className="w-16 px-3 text-start font-medium">Entry</th>
              <th className="px-3 text-start font-medium">Participant</th>
              <th className="px-3 text-start font-medium max-sm:hidden">{isSeries ? "Photos" : "Topic"}</th>
              {isRating && <th className="w-24 px-3 text-end font-medium">Average</th>}
              {round.rules.favorite && <th className="w-24 px-3 text-end font-medium">Favorites</th>}
              <th className="w-20 px-5 text-end font-medium">{isRating ? "Ratings" : "Votes"}</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((result) => (
              <tr key={result.entry_id} className="border-b border-border last:border-0">
                <td className="h-10 px-5 font-mono text-xs">{result.votes > 0 ? result.rank : "–"}</td>
                <td className="px-3 font-mono text-xs text-muted-foreground">{result.number}</td>
                <td className="px-3 font-medium wrap-anywhere">
                  {fullName({ first_name: result.participant_first_name, last_name: result.participant_last_name })}
                </td>
                <td className="px-3 text-muted-foreground max-sm:hidden">
                  {isSeries ? (
                    <span className="font-mono text-xs tabular-nums">{result.photo_count}</span>
                  ) : (
                    `${result.topic_position}. ${result.topic_name}`
                  )}
                </td>
                {isRating && (
                  <td className="px-3 text-end font-mono text-xs">
                    {result.average === null ? "–" : result.average.toFixed(2)}
                  </td>
                )}
                {round.rules.favorite && <td className="px-3 text-end font-mono text-xs">{result.favorites}</td>}
                <td className="px-5 text-end font-mono text-xs">
                  <Counter value={result.votes} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
