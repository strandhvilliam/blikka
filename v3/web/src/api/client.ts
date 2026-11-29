import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import createClient from "openapi-fetch";
import type { paths } from "@/api.gen.ts";
import { env } from "@/lib/env.ts";
import { meta } from "@/lib/meta.ts";
import type { Caller } from "./caller.ts";

export {
  ApiError,
  type BodyOf,
  type ErrorTag,
  errorText,
  isApiError,
  type ResponseOf,
  unwrap,
  unwrapItems,
} from "./errors.ts";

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
