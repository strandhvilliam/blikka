import { StatusPill, type StatusTone } from "@/components/StatusPill.tsx";
import { type RoundState, roundState } from "@/lib/rounds.ts";
import { useNow } from "@/lib/useNow.ts";

const tones: Record<RoundState, StatusTone> = { Draft: "draft", Open: "live", Closed: "closed" };

export function RoundStateBadge({ round }: { round: { opens_at: string | null; closes_at: string | null } }) {
  const state = roundState(round, useNow());

  return <StatusPill tone={tones[state]}>{state}</StatusPill>;
}
