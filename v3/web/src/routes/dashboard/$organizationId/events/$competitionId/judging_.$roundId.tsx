import { createFileRoute, notFound } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { resultsQuery, roundsQuery, votersQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { RoundPage } from "@/features/judging/RoundPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/judging_/$roundId")({
  loader: async ({ context, params }) => {
    const listed = await context.load(roundsQuery(params.competitionId));

    // The cached list may be from before the round was made, so a miss is checked against a fresh one.
    const rounds = listed.some((round) => round.id === params.roundId)
      ? listed
      : await context.queryClient.fetchQuery({ ...roundsQuery(params.competitionId), staleTime: 0 });

    if (!rounds.some((round) => round.id === params.roundId)) {
      throw notFound();
    }

    const round = { id: params.roundId, competition_id: params.competitionId };

    await Promise.all([
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
      context.load(resultsQuery(round)),
      context.load(votersQuery(round)),
    ]);
  },
  component: RoundPage,
});
