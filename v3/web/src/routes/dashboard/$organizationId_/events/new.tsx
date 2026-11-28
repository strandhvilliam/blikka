import { createFileRoute } from "@tanstack/react-router";
import { organizationQuery } from "@/api/organizations.ts";
import { NewEventPage } from "@/features/setup/NewEventPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId_/events/new")({
  beforeLoad: async ({ context, params }) => {
    await context.load(organizationQuery(params.organizationId));
  },
  component: NewEventPage,
});
