import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import createClient from "openapi-fetch";
import type { components, operations, paths } from "@/api.gen.ts";
import { env } from "@/lib/env.ts";
import { meta } from "@/lib/meta.ts";
import type { Caller } from "./caller.ts";

export const api = createIsomorphicFn()
  .server((caller?: Caller) => {
    const cookie = caller?.credentials === "omit" ? undefined : getRequestHeader("cookie");

    return createClient<paths>({ baseUrl: env().API_URL, headers: { ...caller?.headers, ...(cookie && { cookie }) } });
  })
  .client((caller?: Caller) =>
    createClient<paths>({
      baseUrl: meta("api-url"),
      headers: caller?.headers,
      credentials: caller?.credentials ?? "include",
    }),
  );

// What an operation answers with, and what it takes: ResponseOf<"topics.list">, BodyOf<"topics.update">.
export type ResponseOf<Operation extends keyof operations> = operations[Operation] extends {
  responses: { 200: { content: { "application/json": infer Body } } };
}
  ? Body
  : never;

export type BodyOf<Operation extends keyof operations> = operations[Operation] extends {
  requestBody?: { content: { "application/json": infer Body } };
}
  ? Body
  : never;

export type ErrorTag = Extract<components["schemas"][keyof components["schemas"]], { _tag: string }>["_tag"];

export class ApiError extends Error {
  readonly status: number;
  readonly tag: ErrorTag | undefined;
  constructor(response: Response, body?: ErrorBody) {
    super(`The Api responded ${response.status} to ${response.url}`);
    this.status = response.status;
    this.tag = body?._tag;
  }
}

export const isApiError = (error: unknown, tag: ErrorTag): error is ApiError =>
  error instanceof ApiError && error.tag === tag;

// The sentence for a failed call: the one written for the Api's error, or the fallback for anything else.
export const errorText = (cause: unknown, messages: Partial<Record<ErrorTag, string>>, fallback: string) =>
  (cause instanceof ApiError && cause.tag && messages[cause.tag]) || fallback;

export async function unwrap<T>(result: Result<T> | Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await result;

  if (!response.ok) {
    throw new ApiError(response, error);
  }

  // SAFETY: the response is ok, so openapi-fetch has set data to the endpoint's success body.
  return data as T;
}

export async function unwrapItems<T>(
  result: Result<{ items: Array<T> }> | Promise<Result<{ items: Array<T> }>>,
): Promise<Array<T>> {
  return (await unwrap(result)).items;
}

type ErrorBody = { _tag?: ErrorTag };

type Result<T> = { data?: T; error?: ErrorBody; response: Response };
