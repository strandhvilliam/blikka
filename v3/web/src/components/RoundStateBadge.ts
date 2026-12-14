import type * as Html from "effect/ui/html/Html";
import { type RoundState, roundState } from "@/lib/rounds.ts";
import { StatusPill, type StatusTone } from "./StatusPill.ts";

const tones: Readonly<Record<RoundState, StatusTone>> = {
  Draft: "draft",
  Open: "live",
  Closed: "closed",
};

export const RoundStateBadge = <M>(
  h: Html.H<M>,
  round: { readonly opens_at: string | null; readonly closes_at: string | null },
  now = Date.now(),
) => {
  const state = roundState(round, new Date(now));

  return StatusPill(h, { tone: tones[state], children: state });
};
