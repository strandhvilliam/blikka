import * as Context from "effect/Context";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpApiMiddleware from "effect/http-api/HttpApiMiddleware";

export const EXPORT_TOKEN_PREFIX = "blk_exp_";

export class ExportCaller extends Context.Service<ExportCaller, { readonly exportToken: string }>()(
  "blikka/auth/ExportCaller",
) {}

export class ExportSession extends HttpApiMiddleware.Service<ExportSession, { provides: ExportCaller }>()(
  "blikka/auth/ExportSession",
  {
    error: [HttpApiError.UnauthorizedNoContent],
  },
) {}
