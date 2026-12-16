import { expect, test } from "bun:test";
import * as Schema from "effect/Schema";
import { checkSchema } from "../kit/property.ts";
import { rank, type Tally } from "./rank.ts";
import type { RoundRules } from "./schemas.ts";

const tally = (id: string, votes: number, favorites = 0, average: number | null = null) => ({
  id,
  votes,
  favorites,
  average,
});

const ranks = (ranked: ReadonlyArray<{ id: string; rank: number }>) => ranked.map((r) => `${r.rank}:${r.id}`);

const NonNegInt = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0), Schema.isLessThanOrEqualTo(500));

const TallyInput = Schema.Struct({
  votes: NonNegInt,
  favorites: NonNegInt,
  average: Schema.NullOr(Schema.Finite.check(Schema.isGreaterThanOrEqualTo(1), Schema.isLessThanOrEqualTo(10))),
});

const MethodSchema = Schema.Literals(["pick", "rating"]);

const scoreTuple = (method: RoundRules["method"], item: Tally): readonly [number, number] =>
  method === "pick" ? [item.favorites, item.votes] : [item.average ?? -1, item.votes];

const isDescendingOrEqual = (a: readonly [number, number], b: readonly [number, number]): boolean =>
  a[0] > b[0] || (a[0] === b[0] && a[1] >= b[1]);

const sameScore = (a: readonly [number, number], b: readonly [number, number]): boolean =>
  a[0] === b[0] && a[1] === b[1];

test("a pick round ranks by votes, and equal votes share a rank", () => {
  const ranked = rank("pick", [tally("a", 2), tally("b", 5), tally("c", 2), tally("d", 0)]);

  expect(ranks(ranked)).toEqual(["1:b", "2:a", "2:c", "4:d"]);
});

test("favorites rank before votes in a pick round", () => {
  const ranked = rank("pick", [tally("a", 6, 0), tally("b", 3, 2), tally("c", 4, 2)]);

  expect(ranks(ranked)).toEqual(["1:c", "2:b", "3:a"]);
});

test("a rating round ranks by average, then by how many rated it, with unrated entries last", () => {
  const ranked = rank("rating", [
    tally("a", 2, 0, 4),
    tally("b", 0, 0, null),
    tally("c", 3, 0, 4),
    tally("d", 1, 0, 5),
  ]);

  expect(ranks(ranked)).toEqual(["1:d", "2:c", "3:a", "4:b"]);
});

test("rank preserves every entry, sorts descending by method score, and assigns standard competition ranks", () =>
  checkSchema(
    Schema.Struct({
      method: MethodSchema,
      items: Schema.Array(TallyInput).check(Schema.isMaxLength(40)),
    }),
    ({ method, items }) => {
      const tagged = items.map((item, index) => ({ ...item, id: index }));
      const ranked = rank(method, tagged);

      if (ranked.length !== tagged.length) {
        return false;
      }

      const seenIds = new Set(ranked.map((item) => item.id));

      if (seenIds.size !== tagged.length) {
        return false;
      }

      for (let index = 0; index < ranked.length; index++) {
        const current = ranked[index]!;

        if (index === 0) {
          if (current.rank !== 1) {
            return false;
          }

          continue;
        }

        const previous = ranked[index - 1]!;
        const prevScore = scoreTuple(method, previous);
        const currScore = scoreTuple(method, current);

        if (!isDescendingOrEqual(prevScore, currScore)) {
          return false;
        }

        const expectedRank = sameScore(prevScore, currScore) ? previous.rank : index + 1;

        if (current.rank !== expectedRank) {
          return false;
        }
      }

      return true;
    },
  ));

test("rank produces the same score and rank sequence regardless of input order", () =>
  checkSchema(
    Schema.Struct({
      method: MethodSchema,
      items: Schema.Array(TallyInput).check(Schema.isMaxLength(30)),
    }),
    ({ method, items }) => {
      const forward = rank(method, items);
      const reversed = rank(method, [...items].reverse());

      return forward.every((item, index) => {
        const other = reversed[index]!;

        return item.rank === other.rank && sameScore(scoreTuple(method, item), scoreTuple(method, other));
      });
    },
  ));
