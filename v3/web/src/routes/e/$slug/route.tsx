import { createFileRoute } from "@tanstack/react-router";
import { liveCompetitionQuery } from "@/api/live.ts";

export const Route = createFileRoute("/e/$slug")({
  staticData: { translated: true },
  beforeLoad: async ({ context, params }) => ({
    competition: await context.load(liveCompetitionQuery(params.slug)),
  }),
  loader: ({ context }) => context.competition,
  head: ({ loaderData }) => ({ meta: [{ title: loaderData ? `${loaderData.name} · Blikka` : "Blikka" }] }),
});
