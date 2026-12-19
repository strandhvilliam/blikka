import * as Alchemy from "alchemy";
import * as Axiom from "@alchemy.run/axiom";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { ALCHEMY_DEV } from "alchemy/Phase";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { SentryDsn } from "./server/src/observability.ts";
import { Hostnames } from "./domain.ts";
import Api from "./server/src/api.ts";

export const Website = Cloudflare.Website.Vite(
  "Website",
  Effect.gen(function* () {
    const api = yield* Api;

    return {
      rootDir: "web",
      main: "src/server.ts",
      domain: (yield* Hostnames)?.website,
      dev: { port: 5173, strictPort: true },
      env: {
        API: api,
        API_URL: api.url.as<string>(),
        SENTRY_DSN: Option.match(yield* SentryDsn, {
          onNone: () => "",
          onSome: (dsn) => Redacted.value(dsn),
        }),
        SENTRY_ENVIRONMENT: yield* Stage,
      },
    };
  }).pipe(Effect.orDie),
);

export default Alchemy.Stack(
  "Blikka",
  {
    providers: Layer.provideMerge(Cloudflare.providers(), Axiom.providers()),
    state: Layer.unwrap(
      Effect.gen(function* () {
        return (yield* ALCHEMY_DEV) ? Alchemy.localState() : Cloudflare.state();
        // oxlint-disable-next-line anti-slop-effect/no-ordie-in-service-construction -- Alchemy.Stack state requires Layer<State, never>
      }).pipe(Effect.orDie),
    ),
  },
  Effect.gen(function* () {
    const api = yield* Api;
    const website = yield* Website;

    return {
      apiUrl: api.url.as<string>(),
      websiteUrl: website.url.as<string>(),
    };
  }),
);
