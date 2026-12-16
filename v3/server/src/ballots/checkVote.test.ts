import { expect, test } from "bun:test";
import * as Schema from "effect/Schema";
import { checkSchema } from "../kit/property.ts";
import { RoundRules } from "../rounds/schemas.ts";
import { checkVote } from "./checkVote.ts";
import { VoteInput } from "./schemas.ts";

const pick = { method: "pick", max_votes: 3, favorite: false } as const;
const shortlist = { method: "pick", max_votes: 10, favorite: true } as const;
const stars = { method: "rating", scale: 5, favorite: false } as const;
const starsFavorite = { method: "rating", scale: 5, favorite: true } as const;

test("a pick stores 1 and refuses any other value", () => {
  expect(checkVote(pick, {})).toEqual({ ok: true, value: 1, favorite: undefined });
  expect(checkVote(pick, { value: 1 })).toEqual({ ok: true, value: 1, favorite: undefined });
  expect(checkVote(pick, { value: 4 })).toEqual({ ok: false, reason: "value_out_of_range" });
});

test("a favorite needs a round that allows one", () => {
  expect(checkVote(pick, { favorite: true })).toEqual({ ok: false, reason: "favorite_not_allowed" });
  expect(checkVote(pick, { favorite: false })).toEqual({ ok: true, value: 1, favorite: false });
  expect(checkVote(shortlist, { favorite: true })).toEqual({ ok: true, value: 1, favorite: true });
});

test("a rating needs a value from 1 to the scale, and allows a favorite when enabled", () => {
  expect(checkVote(stars, { value: 5 })).toEqual({ ok: true, value: 5, favorite: undefined });
  expect(checkVote(stars, {})).toEqual({ ok: false, reason: "value_required" });
  expect(checkVote(stars, { value: 0 })).toEqual({ ok: false, reason: "value_out_of_range" });
  expect(checkVote(stars, { value: 6 })).toEqual({ ok: false, reason: "value_out_of_range" });
  expect(checkVote(stars, { value: 3, favorite: true })).toEqual({ ok: false, reason: "favorite_not_allowed" });
  expect(checkVote(starsFavorite, { value: 5, favorite: true })).toEqual({ ok: true, value: 5, favorite: true });
  expect(checkVote(starsFavorite, { favorite: true })).toEqual({ ok: false, reason: "value_required" });
  expect(checkVote(starsFavorite, { favorite: true }, 4)).toEqual({ ok: true, value: 4, favorite: true });
});

const SmallVoteInput = Schema.Struct({
  value: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(-5), Schema.isLessThanOrEqualTo(15))),
  favorite: Schema.optionalKey(Schema.Boolean),
});

test("checkVote enforces favorite rules and method bounds across all schema-valid rules and inputs", () =>
  checkSchema(
    Schema.Struct({
      rules: RoundRules,
      input: Schema.Union([VoteInput, SmallVoteInput]),
      existingValue: Schema.optionalKey(
        Schema.Int.check(Schema.isGreaterThanOrEqualTo(-5), Schema.isLessThanOrEqualTo(15)),
      ),
    }),
    ({ rules, input, existingValue }) => {
      const checked = checkVote(rules, input, existingValue);

      if (input.favorite && !rules.favorite) {
        return !checked.ok && checked.reason === "favorite_not_allowed";
      }

      if (rules.method === "pick") {
        if (input.value !== undefined && input.value !== 1) {
          return !checked.ok && checked.reason === "value_out_of_range";
        }

        return checked.ok && checked.value === 1 && checked.favorite === input.favorite;
      }

      const resolved = input.value ?? existingValue;

      if (resolved === undefined) {
        return !checked.ok && checked.reason === "value_required";
      }

      if (resolved < 1 || resolved > rules.scale) {
        return !checked.ok && checked.reason === "value_out_of_range";
      }

      return checked.ok && checked.value === resolved && checked.favorite === input.favorite;
    },
    { runs: 250 },
  ));
