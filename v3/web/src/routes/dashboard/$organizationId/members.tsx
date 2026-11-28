import { createFileRoute } from "@tanstack/react-router";
import { invitationsQuery } from "@/api/invitations.ts";
import { membersQuery } from "@/api/members.ts";
import { MembersPage } from "@/features/organization/MembersPage.tsx";

export const Route = createFileRoute("/dashboard/$organizationId/members")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.load(membersQuery(params.organizationId)),
      context.load(invitationsQuery(params.organizationId)),
    ]);
  },
  component: MembersPage,
});
