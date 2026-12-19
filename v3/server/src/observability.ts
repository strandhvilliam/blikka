import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { ALCHEMY_DEV } from "alchemy/Phase";
import * as AdoptPolicy from "alchemy/AdoptPolicy";
import * as RemovalPolicy from "alchemy/RemovalPolicy";
import { Stage } from "alchemy/Stage";
import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { sentryProject } from "../../sentry-project.ts";

const TRACES = "blikka-traces";
const LOGS = "blikka-logs";

export const Traces = Axiom.Dataset("Traces", { name: TRACES, kind: "otel:traces:v1" }).pipe(
  AdoptPolicy.adopt(),
  RemovalPolicy.retain(),
);

export const Logs = Axiom.Dataset("Logs", { name: LOGS, kind: "otel:logs:v1" }).pipe(
  AdoptPolicy.adopt(),
  RemovalPolicy.retain(),
);

export const Ingest = Effect.gen(function* () {
  const stage = yield* Stage;

  return yield* Axiom.ApiToken("Ingest", {
    name: `blikka-ingest-${stage}`,
    datasetCapabilities: {
      [TRACES]: { ingest: ["create"] },
      [LOGS]: { ingest: ["create"] },
    },
  });
});

export const Telemetry = Layer.unwrap(
  Effect.gen(function* () {
    if (yield* ALCHEMY_DEV) {
      return Layer.empty;
    }

    return Axiom.Telemetry({ token: Ingest, traces: Traces, logs: Logs });
  }),
);

export const SentryDsn = Config.all({
  dsn: Config.option(Config.Redacted("SENTRY_DSN")),
  dev: ALCHEMY_DEV,
}).pipe(Config.map(({ dsn, dev }) => (dev ? Option.none() : dsn)));

const loadSentryRollupPlugin = () => import("@sentry/rollup-plugin");

export const SentrySourceMaps = Effect.gen(function* () {
  if (!globalThis.__ALCHEMY_RUNTIME__) {
    const { dev, authToken } = yield* Config.all({
      dev: ALCHEMY_DEV,
      authToken: Config.option(Config.Redacted("SENTRY_AUTH_TOKEN")),
    });

    if (!dev && Option.isSome(authToken)) {
      // oxlint-disable-next-line enfect/effect-promise-vs-trypromise -- build-time optional plugin load should die on missing dependency
      const { sentryRollupPlugin } = yield* Effect.promise(loadSentryRollupPlugin);

      const plugin = sentryRollupPlugin({
        ...sentryProject,
        authToken: Redacted.value(authToken.value),
      });

      return { input: { plugins: [plugin] } } satisfies Cloudflare.WorkerProps["build"];
    }
  }

  return undefined;
});
