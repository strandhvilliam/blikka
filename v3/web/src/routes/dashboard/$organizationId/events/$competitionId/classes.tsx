import { createFileRoute } from "@tanstack/react-router";
import { classesQuery } from "@/api/classes.ts";
import { divisionsQuery } from "@/api/divisions.ts";
import { topicsQuery } from "@/api/topics.ts";
import { ClassesPage } from "@/features/classes/ClassesPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/classes")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.load(classesQuery(params.competitionId)),
      context.load(divisionsQuery(params.competitionId)),
      context.load(topicsQuery(params.competitionId)),
    ]);
  },
  component: ClassesPage,
});
