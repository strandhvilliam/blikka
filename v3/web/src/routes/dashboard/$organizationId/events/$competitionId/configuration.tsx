import { createFileRoute } from "@tanstack/react-router";
import { topicsQuery } from "@/api/topics.ts";
import { SettingsPage } from "@/features/event/SettingsPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/configuration")({
  loader: async ({ context, params }) => {
    await context.load(topicsQuery(params.competitionId));
  },
  component: SettingsPage,
});
