import * as cf from "cloudflare:workers";

export type ApiServiceBinding = {
  readonly fetch: (request: Request) => Promise<Response>;
};

export type WebsiteEnv = {
  API?: ApiServiceBinding;
  API_URL: string;
  SENTRY_DSN: string;
  SENTRY_ENVIRONMENT: string;
};

declare global {
  namespace Cloudflare {
    interface Env extends WebsiteEnv {}
  }
}

export const env = (): WebsiteEnv => cf.env;
