import { useQuery } from "@tanstack/react-query";
import { Navigate } from "@tanstack/react-router";
import { type LiveCompetition, myParticipantQuery } from "@/api/live.ts";
import { windowState } from "@/lib/window.ts";
import { Welcome } from "./Welcome.tsx";

export function Registration({ competition }: { competition: LiveCompetition }) {
  const { data: participant } = useQuery(myParticipantQuery(competition.id));

  if (participant === undefined) {
    return null;
  }

  if (participant !== null) {
    return <Navigate to="/e/$slug/live" params={{ slug: competition.slug }} replace />;
  }

  if (windowState(competition) === "closed") {
    return null;
  }

  return <Welcome competition={competition} />;
}
