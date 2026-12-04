import { createFileRoute } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { participantsQuery } from "@/api/participants.ts";
import { roundsQuery } from "@/api/rounds.ts";
import { topicsQuery } from "@/api/topics.ts";
import { OverviewPage } from "@/features/event/OverviewPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.load(participantsQuery(params.competitionId, { sorting: "-last_submitted_at" })),
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
      context.load(roundsQuery(params.competitionId)),
    ]);
  },
  component: OverviewPage,
});
