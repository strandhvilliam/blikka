import type { RoundRules } from "../rounds/schemas.ts";
import type { VoteInput, VoteInvalidReason } from "./schemas.ts";

export type CheckedVote =
  | { readonly ok: true; readonly value: number; readonly favorite?: boolean }
  | { readonly ok: false; readonly reason: typeof VoteInvalidReason.Type };

export const checkVote = (rules: RoundRules, input: VoteInput, existingValue?: number): CheckedVote => {
  if (input.favorite && !rules.favorite) {
    return { ok: false, reason: "favorite_not_allowed" };
  }

  if (rules.method === "pick") {
    if (input.value !== undefined && input.value !== 1) {
      return { ok: false, reason: "value_out_of_range" };
    }

    return { ok: true, value: 1, favorite: input.favorite };
  }

  const value = input.value ?? existingValue;

  if (value === undefined) {
    return { ok: false, reason: "value_required" };
  }

  if (value < 1 || value > rules.scale) {
    return { ok: false, reason: "value_out_of_range" };
  }

  return { ok: true, value, favorite: input.favorite };
};
