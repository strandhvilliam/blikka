import { createFileRoute, redirect } from "@tanstack/react-router";
import { ballotsQuery } from "@/api/ballots.ts";
import { participantCaller } from "@/api/caller.ts";
import { liveTopicsQuery, myParticipantQuery } from "@/api/live.ts";
import { LivePage } from "@/features/live/LivePage.tsx";

export const Route = createFileRoute("/e/$slug/live")({
  staticData: { surface: "muted" },
  loader: async ({ context, params }) => {
    const { competition } = context;
    const participant = await context.load(myParticipantQuery(competition.id));

    if (!participant) {
      throw redirect({ to: "/e/$slug", params });
    }

    await Promise.all([
      context.load(liveTopicsQuery(participant.id)),
      context.load(ballotsQuery(participantCaller(competition.id), competition.id)),
    ]);

    return { competition, participant };
  },
  component: LivePage,
});
