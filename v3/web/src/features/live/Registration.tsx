import { useQuery } from "@tanstack/react-query";
import { type LiveCompetition, myParticipantQuery } from "@/api/live.ts";
import { windowState } from "@/lib/window.ts";
import { Welcome } from "./Welcome.tsx";
import { YourRegistration } from "./YourRegistration.tsx";

// Entering happens a step per screen at /e/$slug/join/$step; the landing shows the way in, or the registration.
export function Registration({ competition }: { competition: LiveCompetition }) {
  const { data: participant } = useQuery(myParticipantQuery(competition.id));

  // undefined while the Api hasn't said whether this browser has registered.
  if (participant === undefined) {
    return null;
  }

  if (participant !== null) {
    return <YourRegistration competition={competition} participant={participant} />;
  }

  if (windowState(competition) === "closed") {
    return null;
  }

  return <Welcome competition={competition} />;
}
