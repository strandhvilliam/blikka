import { createFileRoute, redirect } from "@tanstack/react-router";
import { receivedInvitationsQuery } from "@/api/invitations.ts";
import { OnboardingPage } from "@/features/account/OnboardingPage.tsx";

export const Route = createFileRoute("/onboarding")({
  beforeLoad: ({ context }) => {
    if (!context.session) {
      throw redirect({ to: "/login" });
    }

    return { session: context.session };
  },
  loader: async ({ context }) => {
    await context.loadFresh(receivedInvitationsQuery);
  },
  component: OnboardingPage,
});
