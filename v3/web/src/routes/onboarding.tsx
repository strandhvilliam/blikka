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
  // Always asked for again: the page starts from whether there are invitations right now.
  loader: ({ context }) => context.queryClient.fetchQuery({ ...receivedInvitationsQuery, staleTime: 0 }),
  component: OnboardingPage,
});
