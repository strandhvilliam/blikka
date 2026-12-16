import { asc, desc, type SQL } from "drizzle-orm";
import type { ParsedSort, Sorting, SortValue } from "../kit/sorting.ts";

export const orderBySort = <K extends string>(
  sorting: Sorting<K>,
  value: SortValue<K>,
  columns: Record<K, SQL>,
): ParsedSort<K> & { readonly sql: SQL } => {
  const parsed = sorting.parse(value);

  return {
    ...parsed,
    sql: parsed.descending ? desc(columns[parsed.key]) : asc(columns[parsed.key]),
  };
};
