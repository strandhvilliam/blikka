import { asc, desc, type SQL } from "drizzle-orm";
import * as Schema from "effect/Schema";

export type SortValue<K extends string> = K | `-${K}`;

export type ParsedSort<K extends string> = {
  readonly key: K;
  readonly descending: boolean;
};

export const defineSorting = <const K extends readonly [string, ...Array<string>]>(keys: K) => {
  const literals: Array<SortValue<K[number]>> = [];

  for (const key of keys) {
    literals.push(key, `-${key}`);
  }

  const schema = Schema.Literals(literals);

  const parse = (value: SortValue<K[number]>): ParsedSort<K[number]> => {
    for (const key of keys) {
      if (value === key) {
        return { key, descending: false };
      }

      if (value === `-${key}`) {
        return { key, descending: true };
      }
    }

    return { key: keys[0], descending: false };
  };

  const order = (value: SortValue<K[number]>, columns: Record<K[number], SQL>) => {
    const parsed = parse(value);

    return {
      ...parsed,
      sql: parsed.descending ? desc(columns[parsed.key]) : asc(columns[parsed.key]),
    };
  };

  return { schema, parse, order };
};
