import { AsyncLocalStorage } from "node:async_hooks";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { bearer, emailOTP } from "better-auth/plugins";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { ALCHEMY_DEV } from "alchemy/Phase";
import type * as Cause from "effect/Cause";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as HttpApiError from "effect/http-api/HttpApiError";
import * as HttpEffect from "effect/http/HttpEffect";
import type * as HttpServerError from "effect/http/HttpServerError";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpServerResponse from "effect/http/HttpServerResponse";
import type * as Types from "effect/Types";
import { Pool, type PoolClient } from "pg";
import { Db, type DrizzleClient } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { Email } from "../email/Email.ts";
import { otpEmail } from "../email/templates.ts";
import { PLATFORM_TERMS_VERSION } from "../kit/terms.ts";
import { ParticipantsService } from "../participants/service.ts";
import { reportCause, reportErrorIfScoped, SentryScope } from "../sentry/SentryScope.ts";
import { Authenticated } from "./Authenticated.ts";
import { BallotCaller, BallotSession, JUROR_TOKEN_PREFIX } from "./BallotSession.ts";
import { CurrentUser } from "./CurrentUser.ts";
import { EXPORT_TOKEN_PREFIX, ExportCaller, ExportSession } from "./ExportSession.ts";
import { GUEST_COOKIE_PREFIX, GUEST_TOKEN_PREFIX, guestCookieName, LiveCaller, LiveSession } from "./LiveSession.ts";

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

export type SendVerificationOtpParams = {
  readonly email: string;
  readonly otp: string;
  readonly type: string;
};

const BACKGROUND_DRAIN_TIMEOUT = Duration.seconds(10);

class BackgroundDrainError extends Schema.TaggedError<BackgroundDrainError>()("BackgroundDrainError", {
  cause: Schema.Defect(),
}) {}

export const makeBackgroundTracker = () => {
  const pending = new Set<Promise<unknown>>();

  const track = (promise: Promise<unknown>) => {
    pending.add(promise);

    const remove = () => {
      pending.delete(promise);
    };

    promise.then(remove, remove);
  };

  const drain = Effect.tryPromise({
    try: async () => {
      while (pending.size > 0) {
        await Promise.allSettled(pending);
      }
    },
    catch: (cause) => new BackgroundDrainError({ cause }),
  }).pipe(
    Effect.timeoutOption(BACKGROUND_DRAIN_TIMEOUT),
    Effect.catch((error) => Effect.logWarning("auth background task drain failed", error)),
    Effect.asVoid,
  );

  const attachToScope = (scope: Option.Option<Scope.Scope>) => {
    if (pending.size === 0) {
      return Effect.void;
    }

    if (Option.isSome(scope)) {
      return Scope.addFinalizer(scope.value, drain);
    }

    return drain;
  };

  return { track, attachToScope };
};

export const makeAuth = (
  db: DrizzleClient,
  config: Config.Success<typeof AuthConfig>,
  cookieDomain: CookieDomain,
  claimGuestParticipants: (userId: string) => Promise<void>,
  sendVerificationOtp: (params: SendVerificationOtpParams) => Promise<void>,
  onBackgroundTask?: (promise: Promise<unknown>) => void,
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
      database: { generateId: "uuid", validateSchema: false },
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      ...(onBackgroundTask !== undefined && {
        backgroundTasks: { handler: onBackgroundTask },
      }),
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
        termsVersion: { type: "string", required: false, input: false, returned: false },
      },
    },
    session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
    plugins: [
      bearer({ requireSignature: true }),
      emailOTP({
        sendVerificationOTP: ({ email, otp, type }) => sendVerificationOtp({ email, otp, type }),
      }),
    ],
    databaseHooks: {
      user: {
        create: {
          before: async () => ({ data: { termsAcceptedAt: new Date(), termsVersion: PLATFORM_TERMS_VERSION } }),
        },
      },
      session: {
        create: {
          after: (session) => claimGuestParticipants(session.userId),
        },
      },
    },
  });

export type AuthInstance = ReturnType<typeof makeAuth>;

export type AuthSession = Awaited<ReturnType<AuthInstance["api"]["getSession"]>>;

type AuthRequestContext = {
  readonly getPool: () => Promise<Pool>;
  readonly claimGuest: (userId: string) => Promise<void>;
  readonly sendVerificationOtp: (params: SendVerificationOtpParams) => Promise<void>;
  readonly trackBackground: (promise: Promise<unknown>) => void;
};

type PoolConnectCallback = (
  err: Error | undefined,
  client: PoolClient | undefined,
  done: (release?: boolean | Error) => void,
) => void;

class RequestPool extends Pool {
  readonly #store: AsyncLocalStorage<AuthRequestContext>;

  constructor(store: AsyncLocalStorage<AuthRequestContext>) {
    super();
    this.#store = store;
  }

  override connect(): Promise<PoolClient>;
  override connect(callback: PoolConnectCallback): void;
  override connect(callback?: PoolConnectCallback): Promise<PoolClient> | void {
    const active = this.#store.getStore();

    if (active === undefined) {
      const error = new Error("Auth request scope is not initialized");

      if (callback) {
        callback(error, undefined, () => {});

        return;
      }

      return Promise.reject(error);
    }

    if (callback) {
      active.getPool().then(
        (pool) => {
          pool.connect(callback);
        },
        (cause) => {
          callback(Predicate.isError(cause) ? cause : new Error(String(cause)), undefined, () => {});
        },
      );

      return;
    }

    return active.getPool().then((pool) => pool.connect());
  }
}

class AuthSessionError extends Schema.TaggedError<AuthSessionError>()("AuthSessionError", {
  cause: Schema.Defect(),
}) {}

export class Auth extends Context.Service<
  Auth,
  {
    readonly trustedOrigins: ReadonlyArray<string>;
    readonly guestCookie: {
      readonly domain: CookieDomain;
      readonly secure: boolean;
    };
    readonly getSession: (headers: Headers) => Effect.Effect<AuthSession>;
    readonly handleRequest: Effect.Effect<
      HttpServerResponse.HttpServerResponse,
      HttpServerError.HttpServerError,
      HttpServerRequest.HttpServerRequest
    >;
  }
>()("blikka/auth/Auth") {}

export const AuthLive = (config: Config.Success<typeof AuthConfig>, cookieDomain: CookieDomain) =>
  Layer.effect(
    Auth,
    Effect.gen(function* () {
      const db = yield* Db;
      const emailService = yield* Email;
      const participants = yield* ParticipantsService;
      const store = new AsyncLocalStorage<AuthRequestContext>();

      const rawAuth = makeAuth(
        drizzle({ client: new RequestPool(store) }),
        config,
        cookieDomain,
        (userId) => {
          const active = store.getStore();

          if (active === undefined) {
            return Promise.reject(new Error("Auth request scope is not initialized"));
          }

          return active.claimGuest(userId);
        },
        (params) => {
          const active = store.getStore();

          if (active === undefined) {
            return Promise.reject(new Error("Auth request scope is not initialized"));
          }

          return active.sendVerificationOtp(params);
        },
        (promise) => {
          store.getStore()?.trackBackground(promise);
        },
      );

      const buildRequestContext = Effect.gen(function* () {
        const context = yield* Effect.context<never>();
        const scope = Context.getOption(context, Scope.Scope);
        const sentryScope = Context.getOption(context, SentryScope);
        const run = Effect.runPromiseWith(context);
        const background = makeBackgroundTracker();

        const getPool = () => run(db.pool);

        const claimGuest = (userId: string) => {
          const report = (cause: Cause.Cause<never>) =>
            Option.match(sentryScope, {
              onNone: () => Effect.logError(cause),
              onSome: (scopes) => Effect.provideService(reportCause(cause), SentryScope, scopes),
            });

          return run(Effect.catchCause(participants.claimGuestParticipants(userId), report));
        };

        const sendVerificationOtp = ({ email, otp, type }: SendVerificationOtpParams) => {
          const rendered = otpEmail({ otp });

          const send = emailService
            .send({
              to: email,
              ...rendered,
              idempotencyKey: `otp/${email.toLowerCase()}/${otp}`,
              tags: [
                { name: "category", value: "auth-otp" },
                { name: "type", value: type },
              ],
            })
            .pipe(
              Effect.tapError((error) =>
                Option.match(sentryScope, {
                  onNone: () => Effect.logError(error),
                  onSome: (scopes) => Effect.provideService(reportErrorIfScoped(error), SentryScope, scopes),
                }),
              ),
              Effect.asVoid,
            );

          return run(send);
        };

        return {
          requestContext: {
            getPool,
            claimGuest,
            sendVerificationOtp,
            trackBackground: background.track,
          } satisfies AuthRequestContext,
          attachDrain: Effect.suspend(() => background.attachToScope(scope)),
        };
      });

      const getSession = Effect.fn("Auth.service.getSession")(function* (headers: Headers) {
        const { requestContext, attachDrain } = yield* buildRequestContext;

        return yield* Effect.tryPromise({
          try: () => store.run(requestContext, () => rawAuth.api.getSession({ headers })),
          catch: (cause) => new AuthSessionError({ cause }),
        }).pipe(Effect.orDie, Effect.ensuring(attachDrain));
      });

      const handleRequest = Effect.gen(function* () {
        const { requestContext, attachDrain } = yield* buildRequestContext;

        return yield* HttpEffect.fromWebHandler((request) =>
          store.run(requestContext, () => rawAuth.handler(request)),
        ).pipe(Effect.ensuring(attachDrain));
      });

      return Auth.of({
        trustedOrigins: rawAuth.options.trustedOrigins,
        guestCookie: {
          domain: cookieDomain,
          secure: config.baseURL.startsWith("https://"),
        },
        getSession,
        handleRequest,
      });
    }),
  );

export const getSession = Effect.fn("Auth.getSession")(function* (headers?: Headers) {
  const auth = yield* Auth;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const sessionHeaders = headers ?? new Headers(request.headers);

  return yield* auth.getSession(sessionHeaders);
});

const checkOrigin = Effect.fn("Auth.checkOrigin")(function* () {
  const auth = yield* Auth;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const origin = request.headers["origin"];
  const safeMethod = request.method === "GET" || request.method === "HEAD";

  if (!safeMethod && origin !== undefined && !auth.trustedOrigins.includes(origin)) {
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

const MAX_GUEST_COOKIES = 20;

const GUEST_COOKIE_MAX_AGE = Duration.days(365);

const guestCookieOptions = (auth: Auth["Service"]) => ({
  path: "/",
  httpOnly: true,
  sameSite: "lax" as const,
  secure: auth.guestCookie.secure,
  ...(auth.guestCookie.domain !== undefined && { domain: auth.guestCookie.domain }),
});

export const setGuestCookie = Effect.fn("Auth.setGuestCookie")(function* (competitionId: string, token: string) {
  const auth = yield* Auth;
  const options = { ...guestCookieOptions(auth), maxAge: GUEST_COOKIE_MAX_AGE };

  yield* HttpEffect.appendPreResponseHandler((_req, response) =>
    Effect.succeed(
      response.pipe(
        HttpServerResponse.setCookieUnsafe(guestCookieName(competitionId), token, options),
        HttpServerResponse.setHeader("set-guest-token", token),
      ),
    ),
  );
});

export const clearGuestCookieIfPresent = Effect.fn("Auth.clearGuestCookieIfPresent")(function* (competitionId: string) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const name = guestCookieName(competitionId);

  if (request.cookies[name] === undefined) {
    return;
  }

  const auth = yield* Auth;
  const options = guestCookieOptions(auth);

  yield* HttpEffect.appendPreResponseHandler((_req, response) =>
    Effect.succeed(HttpServerResponse.expireCookieUnsafe(response, name, options)),
  );
});

const guestCookieTokens = (cookies: Readonly<Record<string, string>>) => {
  const tokens: Array<string> = [];

  for (const [name, value] of Object.entries(cookies)) {
    if (name.startsWith(GUEST_COOKIE_PREFIX) && value.startsWith(GUEST_TOKEN_PREFIX)) {
      tokens.push(value);

      if (tokens.length >= MAX_GUEST_COOKIES) {
        break;
      }
    }
  }

  return tokens;
};

const tokenCaller = Effect.fn("Auth.tokenCaller")(function* () {
  yield* checkOrigin();
  const request = yield* HttpServerRequest.HttpServerRequest;
  const bearerMatch = request.headers["authorization"]?.match(/^Bearer (\S+)$/);
  const bearer = bearerMatch?.[1];
  const bearerGuest = bearer?.startsWith(GUEST_TOKEN_PREFIX) ? bearer : null;
  const jurorToken = bearer?.startsWith(JUROR_TOKEN_PREFIX) ? bearer : null;

  if (jurorToken) {
    return { user: null, guestTokens: [], jurorToken };
  }

  const headers = new Headers(request.headers);

  if (bearerGuest) {
    headers.delete("authorization");
  }

  const session = yield* getSession(headers);

  if (session) {
    return { user: session.user, guestTokens: [], jurorToken: null };
  }

  const cookieTokens = guestCookieTokens(request.cookies);

  const guestTokens =
    bearerGuest && !cookieTokens.includes(bearerGuest) ? [bearerGuest, ...cookieTokens] : cookieTokens;

  return { user: null, guestTokens, jurorToken: null };
});

const liveSession = Effect.fn("Auth.liveSession")(function* (
  httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, Types.unhandled, LiveCaller>,
) {
  const { user, guestTokens } = yield* tokenCaller();

  return yield* Effect.provideService(httpEffect, LiveCaller, { user, guestTokens });
});

const ballotSession = Effect.fn("Auth.ballotSession")(function* (
  httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, Types.unhandled, BallotCaller>,
) {
  const caller = yield* tokenCaller();

  return yield* Effect.provideService(httpEffect, BallotCaller, caller);
});

const exportSession = Effect.fn("Auth.exportSession")(function* (
  httpEffect: Effect.Effect<HttpServerResponse.HttpServerResponse, Types.unhandled, ExportCaller>,
) {
  const request = yield* HttpServerRequest.HttpServerRequest;
  const bearerMatch = request.headers["authorization"]?.match(/^Bearer (\S+)$/);
  const token = bearerMatch?.[1];

  if (!token || !token.startsWith(EXPORT_TOKEN_PREFIX)) {
    return yield* new HttpApiError.Unauthorized();
  }

  return yield* Effect.provideService(httpEffect, ExportCaller, { exportToken: token });
});

// SAFETY: Effect types a per-request requirement as the marker HttpRouter.Request<"Requires", Auth>, which no
// value can carry; the router provides Auth on each request, so the cast only swaps Auth for that marker.
export const AuthenticatedLive = Layer.succeed(Authenticated)(authenticate as Authenticated["Service"]);

// SAFETY: as for AuthenticatedLive.
export const LiveSessionLive = Layer.succeed(LiveSession)(liveSession as LiveSession["Service"]);

// SAFETY: as for AuthenticatedLive.
export const BallotSessionLive = Layer.succeed(BallotSession)(ballotSession as BallotSession["Service"]);

export const ExportSessionLive = Layer.succeed(ExportSession)(exportSession);
