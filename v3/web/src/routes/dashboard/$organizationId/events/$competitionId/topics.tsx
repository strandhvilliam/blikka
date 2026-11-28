import { createFileRoute } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { topicsQuery } from "@/api/topics.ts";
import { TopicsPage } from "@/features/topics/TopicsPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/topics")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.load(topicsQuery(params.competitionId)),
      context.load(classesQuery(params.competitionId)),
    ]);
  },
  component: TopicsPage,
});
