import * as Context from "effect/Context";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";
import type * as HttpRouter from "effect/http/HttpRouter";
import type { User } from "../contract.ts";
import type { Auth } from "./Auth.ts";

export const GUEST_TOKEN_PREFIX = "blikka_pgt_";

export class LiveCaller extends Context.Service<LiveCaller, { user: User | null; guestToken: string | null }>()(
  "blikka/auth/LiveCaller",
) {}

export class LiveSession extends HttpApiMiddleware.Service<
  LiveSession,
  { provides: LiveCaller; requires: HttpRouter.Request<"Requires", Auth> }
>()("blikka/auth/LiveSession", {
  error: [HttpApiError.ForbiddenNoContent],
}) {}
