import { createFileRoute, redirect } from "@tanstack/react-router";
import { organizationsQuery } from "@/api/organizations.ts";

export const Route = createFileRoute("/dashboard/")({
  beforeLoad: async ({ context }) => {
    // Always asked for again: where to land can't come from a list cached before an organization was left or deleted.
    const [first] = await context.queryClient.fetchQuery({ ...organizationsQuery, staleTime: 0 });

    if (!first) {
      throw redirect({ to: "/onboarding" });
    }

    throw redirect({ to: "/dashboard/$organizationId", params: { organizationId: first.id } });
  },
});
