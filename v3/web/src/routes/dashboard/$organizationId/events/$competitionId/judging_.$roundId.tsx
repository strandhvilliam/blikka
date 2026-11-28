import { createFileRoute, notFound } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { resultsQuery, roundsQuery, votersQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { RoundPage } from "@/features/judging/RoundPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/judging_/$roundId")({
  loader: async ({ context, params }) => {
    const isThisRound = (round: { id: string }) => round.id === params.roundId;
    const cached = await context.load(roundsQuery(params.competitionId));
    const rounds = cached.some(isThisRound) ? cached : await context.loadFresh(roundsQuery(params.competitionId));

    if (!rounds.some(isThisRound)) {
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
