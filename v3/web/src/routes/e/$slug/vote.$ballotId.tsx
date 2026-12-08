import { createFileRoute } from "@tanstack/react-router";
import { ballotQuery, ballotsQuery } from "@/api/ballots.ts";
import { participantCaller } from "@/api/caller.ts";
import { ApiError } from "@/api/client.ts";
import { VotePage } from "@/features/live/VotePage.tsx";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/e/$slug/vote/$ballotId")({
  staticData: { surface: "muted" },
  loader: async ({ context, params }) => {
    const { competition } = context;
    const caller = participantCaller(competition.id);

    try {
      await Promise.all([
        context.load(ballotQuery(caller, params.ballotId)),
        context.load(ballotsQuery(caller, competition.id)),
      ]);
    } catch (error) {
      if (!(error instanceof ApiError && (error.status === 403 || error.status === 404))) {
        throw error;
      }
    }

    return competition;
  },
  head: ({ loaderData }) => ({
    meta: [{ title: loaderData ? `${m.vote_title()} · ${loaderData.name} · Blikka` : "Blikka" }],
  }),
  component: VotePage,
});
