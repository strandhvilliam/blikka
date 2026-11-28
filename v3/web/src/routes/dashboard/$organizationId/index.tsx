import { createFileRoute } from "@tanstack/react-router";
import { competitionsQuery } from "@/api/competitions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { EventsPage } from "@/features/organization/EventsPage.tsx";
import { competitionStatus } from "@/lib/competitionStatus.ts";

export const Route = createFileRoute("/dashboard/$organizationId/")({
  loader: async ({ context, params }) => {
    const competitions = await context.load(competitionsQuery(params.organizationId));

    // The events at the top of the list show their topics.
    await Promise.all(
      competitions
        .filter((c) => ["Live", "Upcoming"].includes(competitionStatus(c)))
        .map((c) => context.load(topicsQuery(c.id))),
    );
  },
  component: EventsPage,
});
