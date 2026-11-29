import { createFileRoute } from "@tanstack/react-router";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { liveCompetitionQuery, liveTopicsQuery, myParticipantQuery } from "@/api/live.ts";
import { PortalEventPage } from "@/features/portal/PortalEventPage.tsx";
import { parsePortalSearch } from "@/features/portal/portalSearch.ts";
import { m } from "@/paraglide/messages.js";

// One event in a participant's portal: their photos, where the event stands and its voting. Signed out, the page
// signs them in where it is, so they land on this event without another step.
export const Route = createFileRoute("/portal/$slug")({
  staticData: { translated: true },
  validateSearch: parsePortalSearch,
  loader: async ({ context, params }) => {
    const competition = await context.load(liveCompetitionQuery(params.slug));

    if (!context.session) {
      return { competition, participant: null };
    }

    const participant = await context.queryClient.fetchQuery(myParticipantQuery(competition.id));

    if (participant) {
      await Promise.all([
        context.queryClient.prefetchQuery(liveTopicsQuery(competition.id, participant.id)),
        context.queryClient.prefetchQuery(ballotsQuery(guestCaller(competition.id), competition.id)),
      ]);
    }

    return { competition, participant };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.competition.name} · ${m.portal_title()} · Blikka` : "Blikka" }],
  }),
  component: PortalEventPage,
});
