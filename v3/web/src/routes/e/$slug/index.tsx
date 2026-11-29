import { createFileRoute, redirect } from "@tanstack/react-router";
import { myParticipantQuery } from "@/api/live.ts";
import { EventPage } from "@/features/live/EventPage.tsx";
import { parseEventNumberSearch } from "@/features/live/eventSearch.ts";

export const Route = createFileRoute("/e/$slug/")({
  validateSearch: parseEventNumberSearch,
  loader: async ({ context, params }) => {
    const participant = await context.load(myParticipantQuery(context.competition.id));

    if (participant) {
      throw redirect({ to: "/e/$slug/live", params });
    }

    return context.competition;
  },
  component: EventPage,
});
