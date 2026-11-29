import type { RoundRules } from "../rounds/schemas.ts";
import type { VoteInput, VoteInvalidReason } from "./schemas.ts";

export type CheckedVote =
  | { readonly ok: true; readonly value: number; readonly favorite?: boolean }
  | { readonly ok: false; readonly reason: typeof VoteInvalidReason.Type };

export const checkVote = (rules: RoundRules, input: VoteInput): CheckedVote => {
  if (rules.method === "pick") {
    if (input.value !== undefined && input.value !== 1) {
      return { ok: false, reason: "value_out_of_range" };
    }

    if (input.favorite && !rules.favorite) {
      return { ok: false, reason: "favorite_not_allowed" };
    }

    return { ok: true, value: 1, favorite: input.favorite };
  }

  if (input.favorite) {
    return { ok: false, reason: "favorite_not_allowed" };
  }

  if (input.value === undefined) {
    return { ok: false, reason: "value_required" };
  }

  if (input.value < 1 || input.value > rules.scale) {
    return { ok: false, reason: "value_out_of_range" };
  }

  return { ok: true, value: input.value, favorite: input.favorite };
};
