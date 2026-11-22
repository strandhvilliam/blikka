import * as cf from "cloudflare:workers";

export type WebsiteEnv = {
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
