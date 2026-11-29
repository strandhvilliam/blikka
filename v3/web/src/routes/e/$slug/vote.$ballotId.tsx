import { createFileRoute } from "@tanstack/react-router";
import { ballotQuery } from "@/api/ballots.ts";
import { guestCaller } from "@/api/caller.ts";
import { ApiError } from "@/api/client.ts";
import { VotePage } from "@/features/live/VotePage.tsx";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/e/$slug/vote/$ballotId")({
  loader: async ({ context, params }) => {
    const { competition } = context;
    const caller = guestCaller(competition.id);

    try {
      await context.queryClient.query(ballotQuery(caller, params.ballotId));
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
