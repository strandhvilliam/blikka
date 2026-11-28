import { createFileRoute } from "@tanstack/react-router";
import { OrganizationSettingsPage } from "@/features/organization/OrganizationSettingsPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/settings")({
  component: OrganizationSettingsPage,
});
