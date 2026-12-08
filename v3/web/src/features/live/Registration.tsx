import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Navigate } from "@tanstack/react-router";
import { type LiveCompetition, myParticipantQuery } from "@/api/live.ts";
import { useSignOut } from "@/api/session.ts";
import { useNow } from "@/lib/useNow.ts";
import { windowState } from "@/lib/window.ts";
import { ClosedRegistration } from "./ClosedRegistration.tsx";
import { Welcome } from "./Welcome.tsx";

const route = getRouteApi("/e/$slug/");

export function Registration({ competition }: { competition: LiveCompetition }) {
  const { session } = route.useRouteContext();
  const { data: participant } = useSuspenseQuery(myParticipantQuery(competition.id));
  const now = useNow();
  const signOut = useSignOut();

  if (participant !== null) {
    return <Navigate to="/e/$slug/live" params={{ slug: competition.slug }} replace />;
  }

  if (windowState(competition, now) === "closed") {
    return (
      <ClosedRegistration
        slug={competition.slug}
        signedInEmail={session?.email ?? null}
        onSignOut={() => void signOut()}
      />
    );
  }

  return <Welcome competition={competition} />;
}
