import { IconArrowRight } from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { type LiveCompetition, myParticipantQuery } from "@/api/live.ts";
import { windowState } from "@/lib/window.ts";
import { m } from "@/paraglide/messages.js";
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
    return (
      <div className="flex flex-col gap-3">
        <p className="text-center text-sm text-balance text-muted-foreground">{m.live_closed_entry_body()}</p>
        <Button
          className="h-12 gap-2 text-base no-underline [--button-bg:var(--ui-card)]"
          render={<Link to="/portal/$slug" params={{ slug: competition.slug }} />}
        >
          {m.live_closed_entry_action()}
          <IconArrowRight aria-hidden size={18} />
        </Button>
      </div>
    );
  }

  return <Welcome competition={competition} />;
}
