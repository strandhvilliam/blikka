import { Navigate } from "@tanstack/react-router";
import type { LiveCompetition, LiveParticipant } from "@/api/live.ts";

// Registering on the landing goes on to the participant's own page for the day, which reads the participant itself.
export function YourRegistration({ competition }: { competition: LiveCompetition; participant: LiveParticipant }) {
  return <Navigate to="/e/$slug/live" params={{ slug: competition.slug }} replace />;
}
