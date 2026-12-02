import { createFileRoute } from "@tanstack/react-router";
import { ballotQuery, ballotsQuery } from "@/api/ballots.ts";
import { jurorCaller } from "@/api/caller.ts";
import { JurorPage } from "@/features/live/JurorPage.tsx";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/judge/$token")({
  staticData: { translated: true, surface: "muted" },
  loader: async ({ context, params }) => {
    const caller = jurorCaller(params.token);
    const [ballot] = await context.load(ballotsQuery(caller));

    if (ballot) {
      await context.load(ballotQuery(caller, ballot.id));
    }
  },
  head: () => ({
    meta: [
      { title: `${m.vote_judging_title()} · Blikka` },
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: JurorPage,
});
