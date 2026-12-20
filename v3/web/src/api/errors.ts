import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type { components, operations } from "@/api.gen.ts";

// What an operation answers with, and what it takes: ResponseOf<"topics.list">, BodyOf<"topics.update">.
export type ResponseOf<Operation extends keyof operations> = operations[Operation] extends {
  responses: { 200: { content: { "application/json": infer Body } } };
}
  ? Body
  : operations[Operation] extends {
        responses: { 201: { content: { "application/json": infer Body } } };
      }
    ? Body
    : operations[Operation] extends {
          responses: { 202: { content: { "application/json": infer Body } } };
        }
      ? Body
      : never;

export type BodyOf<Operation extends keyof operations> = operations[Operation] extends {
  requestBody?: { content: { "application/json": infer Body } };
}
  ? Body
  : never;

// oxlint-disable-next-line anti-slop-effect/no-manual-tagged-type -- extracts tagged error names from generated OpenAPI schema union
export type ErrorTag = Extract<components["schemas"][keyof components["schemas"]], { _tag: string }>["_tag"];

export class ApiError extends Schema.TaggedError<ApiError>()("ApiError", {
  status: Schema.Number,
  tag: Schema.UndefinedOr(Schema.String),
  detail: Schema.String,
}) {
  override get message() {
    return this.detail;
  }

  static fromResponse(response: Response, body?: ErrorBody) {
    return new ApiError({
      status: response.status,
      tag: body?._tag,
      detail: `The Api responded ${response.status} to ${response.url}`,
    });
  }

  static network(cause: Error) {
    return new ApiError({
      status: 0,
      tag: undefined,
      detail: cause.message || "Network request failed",
    });
  }
}

export const isApiError = (error: ApiError | Error | null | undefined, tag: ErrorTag): error is ApiError =>
  error instanceof ApiError && error.tag === tag;

// The sentence for a failed call: the one written for the Api's error, or the fallback for anything else.
export const errorText = (
  cause: ApiError | Error | null | undefined,
  messages: Partial<Record<ErrorTag, string>>,
  fallback: string,
) => {
  if (!(cause instanceof ApiError) || !cause.tag) {
    return fallback;
  }

  // SAFETY: every error tag emitted by the Api is part of ErrorTag from api.gen.ts.
  const tag = cause.tag as ErrorTag;

  return messages[tag] || fallback;
};

export async function unwrap<T>(result: Result<T> | Promise<Result<T>>): Promise<T> {
  const { data, error, response } = await result;

  if (!response.ok) {
    throw ApiError.fromResponse(response, error);
  }

  // SAFETY: the response is ok, so openapi-fetch has set data to the endpoint's success body.
  return data as T;
}

export async function unwrapItems<T>(
  result: Result<{ items: Array<T> }> | Promise<Result<{ items: Array<T> }>>,
): Promise<Array<T>> {
  return (await unwrap(result)).items;
}

export const unwrapEffect = <T>(call: () => Promise<Result<T>>): Effect.Effect<T, ApiError> =>
  Effect.tryPromise({
    try: () => unwrap(call()),
    catch: (cause) =>
      cause instanceof ApiError ? cause : ApiError.network(cause instanceof Error ? cause : new Error(String(cause))),
  });

export const unwrapItemsEffect = <T>(
  call: () => Promise<Result<{ items: Array<T> }>>,
): Effect.Effect<Array<T>, ApiError> => unwrapEffect(call).pipe(Effect.map((body) => body.items));

// oxlint-disable-next-line anti-slop-effect/no-manual-tagged-type -- models the raw openapi-fetch JSON error payload shape
type ErrorBody = { _tag?: ErrorTag | undefined };

type Result<T> = { data?: T | undefined; error?: ErrorBody | undefined; response: Response };
