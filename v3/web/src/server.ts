import * as Sentry from "@sentry/cloudflare";
import { assets } from "virtual:blikka-assets";
import type { WebsiteEnv } from "@/lib/env.ts";
import { paraglideMiddleware } from "@/paraglide/server.js";
import { handleServerRequest } from "@/routes/serverHandler.ts";

export default Sentry.withSentry<WebsiteEnv>((env) => ({ dsn: env.SENTRY_DSN, environment: env.SENTRY_ENVIRONMENT }), {
  fetch: (request, env) => paraglideMiddleware(request, () => handleServerRequest(request, env, assets)),
} satisfies ExportedHandler<WebsiteEnv>);
