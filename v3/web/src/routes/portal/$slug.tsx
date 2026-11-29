import { createFileRoute } from "@tanstack/react-router";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { liveCompetitionQuery, liveTopicsQuery, myParticipantQuery } from "@/api/live.ts";
import { PortalEventPage } from "@/features/portal/PortalEventPage.tsx";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/portal/$slug")({
  loader: async ({ context, params }) => {
    const competition = await context.load(liveCompetitionQuery(params.slug));

    if (!context.session) {
      return { competition, participant: null };
    }

    const participant = await context.load(myParticipantQuery(competition.id));

    if (participant) {
      await Promise.all([
        context.load(liveTopicsQuery(competition.id, participant.id)),
        context.load(ballotsQuery(guestCaller(competition.id), competition.id)),
      ]);
    }

    return { competition, participant };
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${loaderData.competition.name} · ${m.portal_title()} · Blikka` : "Blikka" }],
  }),
  component: PortalEventPage,
});
