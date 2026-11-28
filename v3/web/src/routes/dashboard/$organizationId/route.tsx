import { createFileRoute } from "@tanstack/react-router";
import { organizationQuery } from "@/api/organizations.ts";
import { OrganizationLayout } from "@/features/organization/OrganizationLayout.tsx";

export const Route = createFileRoute("/dashboard/$organizationId")({
  loader: async ({ context, params }) => {
    await context.load(organizationQuery(params.organizationId));
  },
  component: OrganizationLayout,
});
