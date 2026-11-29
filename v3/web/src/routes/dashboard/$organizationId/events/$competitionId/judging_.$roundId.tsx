import { createFileRoute, notFound } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { resultsQuery, roundsQuery, votersQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { RoundPage } from "@/features/judging/RoundPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/judging_/$roundId")({
  loader: async ({ context, params }) => {
    const [cached] = await Promise.all([
      context.load(roundsQuery(params.competitionId)),
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
    ]);

    const isThisRound = (round: { id: string }) => round.id === params.roundId;
    const rounds = cached.some(isThisRound) ? cached : await context.loadFresh(roundsQuery(params.competitionId));
    const round = rounds.find(isThisRound);

    if (!round) {
      throw notFound();
    }

    await Promise.all([
      context.load(resultsQuery(round)),
      ...(round.voters === "participants" ? [] : [context.load(votersQuery(round))]),
    ]);
  },
  component: RoundPage,
});
