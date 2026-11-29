import { createFileRoute } from "@tanstack/react-router";
import { liveCompetitionQuery } from "@/api/live.ts";
import { VotePage } from "@/features/live/VotePage.tsx";

export const Route = createFileRoute("/e/$slug_/vote/$ballotId")({
  staticData: { translated: true },
  loader: ({ context, params }) => context.load(liveCompetitionQuery(params.slug)),
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `Vote · ${loaderData.name} · Blikka` : "Blikka" }] }),
  component: VotePage,
});
