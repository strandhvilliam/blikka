import { createFileRoute, redirect } from "@tanstack/react-router";
import { ballotsQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { liveCompetitionQuery, liveTopicsQuery, myParticipantQuery } from "@/api/live.ts";
import { LivePage } from "@/features/live/LivePage.tsx";

// A registered participant's page for the event day. Anyone else goes to the event's landing.
export const Route = createFileRoute("/e/$slug_/live")({
  staticData: { translated: true },
  loader: async ({ context, params }) => {
    const competition = await context.load(liveCompetitionQuery(params.slug));
    const participant = await context.queryClient.fetchQuery(myParticipantQuery(competition.id));

    if (!participant) {
      throw redirect({ to: "/e/$slug", params });
    }

    await Promise.all([
      context.queryClient.prefetchQuery(liveTopicsQuery(competition.id, participant.id)),
      context.queryClient.prefetchQuery(ballotsQuery(guestCaller(competition.id), competition.id)),
    ]);

    return { competition, participant };
  },
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.competition.name} · Blikka` : "Blikka" }] }),
  component: LivePage,
});
