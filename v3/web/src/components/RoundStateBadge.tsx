import { roundState } from "@/lib/rounds.ts";
import { useNow } from "@/lib/useNow.ts";

const dots = {
  Draft: "border-[1.5px] border-muted-foreground",
  Open: "bg-safelight",
  Closed: "bg-muted-foreground",
};

export function RoundStateBadge({ round }: { round: { opens_at: string | null; closes_at: string | null } }) {
  const state = roundState(round, useNow());

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-(--ui-radius) border border-border bg-card px-2 py-0.5 text-xs font-medium ${state === "Closed" ? "text-muted-foreground" : ""}`}
    >
      <span aria-hidden data-live={state === "Open" || undefined} className={`size-2 rounded-full ${dots[state]}`} />
      {state}
    </span>
  );
}
