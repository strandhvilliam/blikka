import * as Sentry from "@sentry/cloudflare";

export const captureServerError = (cause: Error | string) => {
  Sentry.captureException(cause, { mechanism: { type: "auto.effect-ui", handled: false } });
};
