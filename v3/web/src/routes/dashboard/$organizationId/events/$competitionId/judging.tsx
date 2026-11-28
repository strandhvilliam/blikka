import { createFileRoute } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { roundsQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { JudgingPage } from "@/features/judging/JudgingPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/judging")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.load(roundsQuery(params.competitionId)),
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
    ]);
  },
  component: JudgingPage,
});
