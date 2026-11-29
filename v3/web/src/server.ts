import * as Sentry from "@sentry/cloudflare";
import handler from "@tanstack/react-start/server-entry";
import type { WebsiteEnv } from "@/lib/env.ts";
import { paraglideMiddleware } from "@/paraglide/server.js";

// The middleware works out the request's language and keeps it for the render, so getLocale() answers it. The handler
// gets the original request, as there is no language in the URL to take out.
export default Sentry.withSentry<WebsiteEnv>((env) => ({ dsn: env.SENTRY_DSN, environment: env.SENTRY_ENVIRONMENT }), {
  fetch: (request) => paraglideMiddleware(request, () => handler.fetch(request)),
} satisfies ExportedHandler<WebsiteEnv>);
