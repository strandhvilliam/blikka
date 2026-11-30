import type { PageParams, Paginated, Pagination } from "./schemas.ts";

export const DEFAULT_PAGE_LIMIT = 50;

export const paginationOf = (totalCount: number, limit: number): Pagination => ({
  total_count: totalCount,
  max_page: Math.ceil(totalCount / limit),
});

export const pageWindow = (params?: PageParams) => {
  const page = params?.page ?? 1;
  const limit = params?.limit ?? DEFAULT_PAGE_LIMIT;

  return { page, limit, offset: (page - 1) * limit };
};

export const paginateSlice = <A>(rows: ReadonlyArray<A>, params?: PageParams): Paginated<A> => {
  const { limit, offset } = pageWindow(params);

  return {
    items: rows.slice(offset, offset + limit),
    pagination: paginationOf(rows.length, limit),
  };
};
