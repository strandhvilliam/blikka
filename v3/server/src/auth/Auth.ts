import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { bearer, emailOTP } from "better-auth/plugins";
import { sql } from "drizzle-orm";
import { ALCHEMY_DEV } from "alchemy/Phase";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import type * as HttpServerResponse from "effect/http/HttpServerResponse";
import type * as Types from "effect/Types";
import { Db, type DrizzleClient } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { ParticipantsService } from "../participants/service.ts";
import { reportCause, SentryScope } from "../sentry/SentryScope.ts";
import { Authenticated } from "./Authenticated.ts";
import { BallotCaller, BallotSession, JUROR_TOKEN_PREFIX } from "./BallotSession.ts";
import { CurrentUser } from "./CurrentUser.ts";
import { LiveCaller, LiveSession, GUEST_TOKEN_PREFIX } from "./LiveSession.ts";

const GoogleConfig = Config.all({
  clientId: Config.String("GOOGLE_CLIENT_ID"),
  clientSecret: Config.Redacted("GOOGLE_CLIENT_SECRET"),
});

export const AuthConfig = Config.all({
  secret: Config.Redacted("BETTER_AUTH_SECRET"),
  baseURL: Config.String("BETTER_AUTH_URL"),
  websiteURL: Config.String("WEBSITE_URL"),
  google: Config.flatMap(ALCHEMY_DEV, (dev) =>
    dev ? Config.option(GoogleConfig) : Config.map(GoogleConfig, Option.some),
  ),
});

type CookieDomain = string | undefined;

export const disabledAuthPaths = [
  "/email-otp/check-verification-otp",
  "/email-otp/verify-email",
  "/email-otp/request-password-reset",
  "/email-otp/reset-password",
  "/forget-password/email-otp",
];

const MAX_CODES_PER_HOUR = 5;

const decodeOtpRequest = Schema.decodeUnknownOption(Schema.Struct({ email: Schema.String }));

export const makeAuth = (
  db: DrizzleClient,
  config: Config.Success<typeof AuthConfig>,
  cookieDomain: CookieDomain,
  claimGuestParticipants: (userId: string) => Promise<void>,
) =>
  betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema: model }),
    secret: Redacted.value(config.secret),
    baseURL: config.baseURL,
    basePath: "/auth",
    trustedOrigins: [config.websiteURL],
    disabledPaths: disabledAuthPaths,
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const request = decodeOtpRequest(ctx.body);

        if (ctx.path !== "/email-otp/send-verification-otp" || Option.isNone(request)) {
          return;
        }

        const { email } = request.value;

        const { otpSends } = model;
        const expired = sql`${otpSends.windowStart} < now() - interval '1 hour'`;

        const [sent] = await db
          .insert(otpSends)
          .values({ email: email.toLowerCase(), count: 1, windowStart: sql`now()` })
          .onConflictDoUpdate({
            target: otpSends.email,
            set: {
              count: sql`case when ${expired} then 1 else ${otpSends.count} + 1 end`,
              windowStart: sql`case when ${expired} then now() else ${otpSends.windowStart} end`,
            },
          })
          .returning({ count: otpSends.count });

        if (sent!.count > MAX_CODES_PER_HOUR) {
          throw new APIError("TOO_MANY_REQUESTS", {
            message: "Too many codes requested. Try again in an hour.",
          });
        }
      }),
    },
    advanced: {
      crossSubDomainCookies: { enabled: cookieDomain !== undefined, domain: cookieDomain },
      database: { generateId: "uuid" },
    },
    socialProviders: Option.match(config.google, {
      onNone: () => ({}),
      onSome: ({ clientId, clientSecret }) => ({
        google: { clientId, clientSecret: Redacted.value(clientSecret), prompt: "select_account" as const },
      }),
    }),
    user: {
      additionalFields: {
        platformRole: { type: "string", required: false, defaultValue: "user", input: false },
        termsAcceptedAt: { type: "date", required: false, input: false, returned: false },
      },
    },
    session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
    plugins: [
      bearer({ requireSignature: true }),
      emailOTP({
        sendVerificationOTP: async ({ email, otp, type }) => {
          console.log(`[auth] ${type} OTP for ${email}: ${otp}`);
        },
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async () => ({ data: { termsAcceptedAt: new Date() } }),
        },
      },
      session: {
        create: {
          after: (session) => claimGuestParticipants(session.userId),
        },
      },
    },
  });

export class Auth extends Context.Service<Auth, ReturnType<typeof makeAuth>>()("blikka/auth/Auth") {}

export const AuthLive = (config: Config.Success<typeof AuthConfig>, cookieDomain: CookieDomain) =>
  Layer.effect(
    Auth,
    Effect.gen(function* () {
      const participants = yield* ParticipantsService;
      const run = Effect.runPromiseWith(yield* Effect.context<SentryScope>());

      const claimGuestParticipants = (userId: string) => {
        const claim = participants.claimGuestParticipants(userId);

        return run(Effect.catchCause(claim, reportCause));
      };

      const db = yield* Db;
      const client = yield* db.client;

      return makeAuth(client, config, cookieDomain, claimGuestParticipants);
    }),
  );

export const getSession = Effect.fn("Auth.getSession")(function* (headers?: Headers) {
  const auth = yield* Auth;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const sessionHeaders = headers ?? new Headers(request.headers);

  return yield* Effect.promise(() => auth.api.getSession({ headers: sessionHeaders }));
});

const checkOrigin = Effect.fn("Auth.checkOrigin")(function* () {
  const auth = yield* Auth;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const origin = request.headers["origin"];
  const safeMethod = request.method === "GET" || request.method === "HEAD";

  if (!safeMethod && origin !== undefined && !auth.options.trustedOrigins.includes(origin)) {
    return yield* new HttpApiError.Forbidden();
  }
});

const authenticate = Effect.fn("Auth.authenticate")(function* (
  httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, Types.unhandled, CurrentUser>,
) {
  yield* checkOrigin();
  const session = yield* getSession();

  if (!session) {
    return yield* new HttpApiError.Unauthorized();
  }

  return yield* Effect.provideService(httpEffect, CurrentUser, session.user);
});

const tokenCaller = Effect.fn("Auth.tokenCaller")(function* () {
  yield* checkOrigin();
  const request = yield* HttpServerRequest.HttpServerRequest;
  const bearerMatch = request.headers["authorization"]?.match(/^Bearer (\S+)$/);
  const bearer = bearerMatch?.[1];
  const guestToken = bearer?.startsWith(GUEST_TOKEN_PREFIX) ? bearer : null;
  const jurorToken = bearer?.startsWith(JUROR_TOKEN_PREFIX) ? bearer : null;

  const headers = new Headers(request.headers);

  if (guestToken || jurorToken) {
    headers.delete("authorization");
  }

  const session = yield* getSession(headers);

  return { user: session?.user ?? null, guestToken, jurorToken };
});

const liveSession = Effect.fn("Auth.liveSession")(function* (
  httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, Types.unhandled, LiveCaller>,
) {
  const { user, guestToken } = yield* tokenCaller();

  return yield* Effect.provideService(httpEffect, LiveCaller, { user, guestToken });
});

const ballotSession = Effect.fn("Auth.ballotSession")(function* (
  httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, Types.unhandled, BallotCaller>,
) {
  const caller = yield* tokenCaller();

  return yield* Effect.provideService(httpEffect, BallotCaller, caller);
});

// SAFETY: Effect types a per-request requirement as the marker HttpRouter.Request<"Requires", Auth>, which no
// value can carry; the router provides Auth on each request, so the cast only swaps Auth for that marker.
export const AuthenticatedLive = Layer.succeed(Authenticated)(authenticate as Authenticated["Service"]);

// SAFETY: as for AuthenticatedLive.
export const LiveSessionLive = Layer.succeed(LiveSession)(liveSession as LiveSession["Service"]);

// SAFETY: as for AuthenticatedLive.
export const BallotSessionLive = Layer.succeed(BallotSession)(ballotSession as BallotSession["Service"]);
