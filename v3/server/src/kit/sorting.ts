import * as Schema from "effect/Schema";

export type SortValue<K extends string> = K | `-${K}`;

export type ParsedSort<K extends string> = {
  readonly key: K;
  readonly descending: boolean;
};

export type Sorting<K extends string> = {
  readonly schema: Schema.Literals<Array<SortValue<K>>>;
  readonly parse: (value: SortValue<K>) => ParsedSort<K>;
};

export const defineSorting = <const K extends readonly [string, ...Array<string>]>(keys: K): Sorting<K[number]> => {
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

  return { schema, parse };
};
