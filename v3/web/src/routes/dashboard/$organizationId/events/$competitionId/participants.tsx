import { createFileRoute } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { participantsQuery } from "@/api/participants.ts";
import { topicsQuery } from "@/api/topics.ts";
import { ParticipantsPage } from "@/features/participants/ParticipantsPage.tsx";
import { parseParticipantSearch } from "@/features/participants/participantSearch.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/participants")({
  validateSearch: parseParticipantSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, params, deps }) => {
    await Promise.all([
      context.load(participantsQuery(params.competitionId, deps)),
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
    ]);
  },
  component: ParticipantsPage,
});
