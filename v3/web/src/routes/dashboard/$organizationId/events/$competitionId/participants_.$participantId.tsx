import { createFileRoute } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { participantQuery, submissionsQuery } from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { ParticipantPage } from "@/features/participants/ParticipantPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/participants_/$participantId")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.load(participantQuery(params.competitionId, params.participantId)),
      context.load(submissionsQuery(params.competitionId, params.participantId)),
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
    ]);
  },
  component: ParticipantPage,
});
