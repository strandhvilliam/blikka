import { beforeEach, expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Scope from "effect/Scope";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpApiEndpoint from "effect/http-api/HttpApiEndpoint";
import * as HttpApiGroup from "effect/http-api/HttpApiGroup";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { eq } from "drizzle-orm";
import { Api, User } from "../contract.ts";
import type { DrizzleClient } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { rolledBack } from "../db/testDb.ts";
import { PLATFORM_TERMS_VERSION } from "../kit/terms.ts";
import {
  Auth,
  AuthenticatedLive,
  type AuthSession,
  BallotSessionLive,
  clearGuestCookieIfPresent,
  disabledAuthPaths,
  LiveSessionLive,
  makeAuth,
  makeBackgroundTracker,
  setGuestCookie,
} from "./Auth.ts";
import { Authenticated } from "./Authenticated.ts";
import { BallotCaller, BallotSession } from "./BallotSession.ts";
import { CurrentUser } from "./CurrentUser.ts";
import { guestCookieName, LiveCaller, LiveSession } from "./LiveSession.ts";

const website = "https://blikka.test";

const authConfig = {
  secret: Redacted.make("s".repeat(32)),
  baseURL: "https://api.blikka.test",
  websiteURL: website,
  google: Option.none(),
};

const sessionUser = { id: "u1", email: "a@b.c", name: "A", platformRole: "superadmin" };

const FakeAuth = Layer.succeed(Auth)(
  Auth.of({
    trustedOrigins: [website],
    guestCookie: { domain: "blikka.test", secure: true },
    getSession: (headers: Headers) =>
      Effect.sync(() => {
        sessionLookups.push(headers.get("authorization"));

        // SAFETY: authenticate reads only session.user, which carries the User fields checked by these tests.
        return (
          headers.get("cookie")?.includes("session=ok") || headers.get("authorization") === "Bearer ok"
            ? { user: sessionUser, session: {} }
            : null
        ) as AuthSession;
      }),
    handleRequest: Effect.die(new Error("FakeAuth.handleRequest is unused in middleware tests")),
  }),
);

let handlerRuns = 0;
let sessionLookups: Array<string | null> = [];

beforeEach(() => {
  handlerRuns = 0;
  sessionLookups = [];
});

const TestApi = HttpApi.make("test")
  .add(
    HttpApiGroup.make("probe")
      .add(HttpApiEndpoint.get("read", "/read", { success: User }))
      .add(HttpApiEndpoint.post("write", "/write", { payload: Schema.Struct({}), success: User }))
      .middleware(Authenticated),
  )
  .add(
    HttpApiGroup.make("guest")
      .add(
        HttpApiEndpoint.post("register", "/register", {
          payload: Schema.Struct({}),
          success: Schema.Struct({ user: Schema.NullOr(User), guest_tokens: Schema.Array(Schema.String) }),
        }),
      )
      .add(
        HttpApiEndpoint.post("issue", "/issue", {
          payload: Schema.Struct({ competition_id: Schema.String, token: Schema.String }),
          success: Schema.Struct({ ok: Schema.Boolean }),
        }),
      )
      .add(
        HttpApiEndpoint.post("clear", "/clear", {
          payload: Schema.Struct({ competition_id: Schema.String }),
          success: Schema.Struct({ ok: Schema.Boolean }),
        }),
      )
      .middleware(LiveSession),
  )
  .add(
    HttpApiGroup.make("voter")
      .add(
        HttpApiEndpoint.post("ballot", "/ballot", {
          payload: Schema.Struct({}),
          success: Schema.Struct({
            user: Schema.NullOr(User),
            guest_tokens: Schema.Array(Schema.String),
            juror_token: Schema.NullOr(Schema.String),
          }),
        }),
      )
      .middleware(BallotSession),
  );

const returnCurrentUser = CurrentUser.useSync((user) => {
  handlerRuns++;

  return user;
});

const { handler } = HttpRouter.toWebHandler(
  HttpApiBuilder.layer(TestApi).pipe(
    Layer.provide(
      Layer.mergeAll(
        HttpApiBuilder.group(TestApi, "probe", (handlers) =>
          handlers.handle("read", () => returnCurrentUser).handle("write", () => returnCurrentUser),
        ).pipe(Layer.provide(AuthenticatedLive)),
        HttpApiBuilder.group(TestApi, "guest", (handlers) =>
          handlers
            .handle("register", () =>
              LiveCaller.useSync(({ user, guestTokens }) => {
                handlerRuns++;

                return { user, guest_tokens: [...guestTokens] };
              }),
            )
            .handle("issue", ({ payload }) =>
              Effect.gen(function* () {
                yield* setGuestCookie(payload.competition_id, payload.token);

                return { ok: true };
              }),
            )
            .handle("clear", ({ payload }) =>
              Effect.gen(function* () {
                yield* clearGuestCookieIfPresent(payload.competition_id);

                return { ok: true };
              }),
            ),
        ).pipe(Layer.provide(LiveSessionLive)),
        HttpApiBuilder.group(TestApi, "voter", (handlers) =>
          handlers.handle("ballot", () =>
            BallotCaller.useSync(({ user, guestTokens, jurorToken }) => {
              handlerRuns++;

              return { user, guest_tokens: [...guestTokens], juror_token: jurorToken };
            }),
          ),
        ).pipe(Layer.provide(BallotSessionLive)),
      ),
    ),
    Layer.provide(HttpServer.layerServices),
    Layer.provideMerge(FakeAuth),
  ),
  { disableLogger: true },
);

const request = (
  method: "GET" | "POST",
  path: string,
  headers: Record<string, string> = {},
  body: Record<string, string> = {},
) =>
  handler(
    new Request(
      `https://api.blikka.test${path}`,
      method === "POST"
        ? { method, headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) }
        : { method, headers },
    ),
  );

test("no session is a 401, and the handler doesn't run", async () => {
  expect((await request("GET", "/read")).status).toBe(401);
  expect((await request("POST", "/write", { origin: website })).status).toBe(401);
  expect(handlerRuns).toBe(0);
});

test("a session reaches the handler as CurrentUser, encoded to the contract's fields only", async () => {
  const response = await request("GET", "/read", { cookie: "session=ok" });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ id: "u1", email: "a@b.c", name: "A" });
});

test("a cookie write from another origin is a 403, and the handler doesn't run", async () => {
  for (const origin of ["https://evil.blikka.test", "null"]) {
    const response = await request("POST", "/write", { cookie: "session=ok", origin });
    expect(response.status).toBe(403);
  }

  expect(handlerRuns).toBe(0);
});

test("writes from the website, and token writes with no Origin, go through", async () => {
  expect((await request("POST", "/write", { cookie: "session=ok", origin: website })).status).toBe(200);
  expect((await request("POST", "/write", { authorization: "Bearer ok" })).status).toBe(200);
});

test("the emailOTP endpoints the website doesn't use are 404, and the two it uses are not", async () => {
  const auth = makeAuth(
    // SAFETY: the requests below are refused or answered before Better Auth touches the database.
    {} as DrizzleClient,
    authConfig,
    undefined,
    async () => {},
    async () => {},
  );

  const status = async (path: string) =>
    (await auth.handler(new Request(`https://api.blikka.test/auth${path}`, { method: "POST" }))).status;

  for (const path of disabledAuthPaths) {
    expect(await status(path)).toBe(404);
  }

  expect(await status("/email-otp/send-verification-otp")).not.toBe(404);
  expect(await status("/sign-in/email-otp")).not.toBe(404);
});

test("a new account is stamped with when its owner agreed to Blikka's terms, and a sign-up can't set it", () =>
  rolledBack(async (tx) => {
    const auth = makeAuth(
      tx,
      authConfig,
      undefined,
      async () => {},
      async () => {},
    );

    const signUp = async (body: Record<string, string>) => {
      const email = `new-${crypto.randomUUID()}@blikka.test`;
      const otp = await auth.api.createVerificationOTP({ body: { email, type: "sign-in" } });

      const response = await auth.handler(
        new Request("https://api.blikka.test/auth/sign-in/email-otp", {
          method: "POST",
          headers: { "content-type": "application/json", origin: website },
          body: JSON.stringify({ email, otp, ...body }),
        }),
      );

      const [row] = await tx.select().from(model.user).where(eq(model.user.email, email));

      return { status: response.status, row };
    };

    const before = new Date();
    const created = await signUp({ name: "Ada" });
    expect(created.status).toBe(200);
    expect(created.row!.termsAcceptedAt!.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(created.row!.termsVersion).toBe(PLATFORM_TERMS_VERSION);

    const forged = await signUp({ name: "Eve", termsAcceptedAt: "2020-01-01T00:00:00Z" });
    expect(forged.status).toBe(400);
    expect(forged.row).toBeUndefined();

    const forgedVersion = await signUp({ name: "Eve", termsVersion: "1999-01-01" });
    expect(forgedVersion.status).toBe(400);
    expect(forgedVersion.row).toBeUndefined();
  }));

test("LiveSession lets a caller with nothing through, and a session as its user", async () => {
  expect(await (await request("POST", "/register", { origin: website })).json()).toEqual({
    user: null,
    guest_tokens: [],
  });
  const response = await request("POST", "/register", { cookie: "session=ok", origin: website });
  expect(await response.json()).toEqual({ user: { id: "u1", email: "a@b.c", name: "A" }, guest_tokens: [] });
});

test("LiveSession reads HttpOnly guest cookies and prefixed bearers, ignores noise, and caps cookie count", async () => {
  const cookie = [
    "other=ignored",
    `${guestCookieName("c1")}=blikka_pgt_one`,
    `${guestCookieName("c2")}=blikka_pgt_two`,
    `${guestCookieName("bad")}=not_a_guest_token`,
  ].join("; ");

  const fromCookies = await request("POST", "/register", { origin: website, cookie });
  expect(await fromCookies.json()).toEqual({
    user: null,
    guest_tokens: ["blikka_pgt_one", "blikka_pgt_two"],
  });

  const fromBearer = await request("POST", "/register", {
    origin: website,
    cookie: `${guestCookieName("c1")}=blikka_pgt_one`,
    authorization: "Bearer blikka_pgt_bearer",
  });

  expect(await fromBearer.json()).toEqual({
    user: null,
    guest_tokens: ["blikka_pgt_bearer", "blikka_pgt_one"],
  });
  expect(sessionLookups).toEqual([null, null]);

  const many = Array.from({ length: 25 }, (_, i) => `${guestCookieName(`e${i}`)}=blikka_pgt_${i}`).join("; ");
  const capped = await request("POST", "/register", { origin: website, cookie: many });
  expect(await capped.json()).toEqual({
    user: null,
    guest_tokens: Array.from({ length: 20 }, (_, i) => `blikka_pgt_${i}`),
  });
});

test("LiveSession gives a signed-in session precedence over guest cookies and guest bearers", async () => {
  const headers = {
    origin: website,
    cookie: `session=ok; ${guestCookieName("c1")}=blikka_pgt_cookie`,
    authorization: "Bearer blikka_pgt_abc",
  };

  expect(await (await request("POST", "/register", headers)).json()).toEqual({
    user: { id: "u1", email: "a@b.c", name: "A" },
    guest_tokens: [],
  });
  expect(sessionLookups).toEqual([null]);

  const session = await request("POST", "/register", { authorization: "Bearer ok" });
  expect(await session.json()).toEqual({ user: { id: "u1", email: "a@b.c", name: "A" }, guest_tokens: [] });
});

test("LiveSession refuses a cookie write from another origin, and the handler doesn't run", async () => {
  const response = await request("POST", "/register", { cookie: "session=ok", origin: "https://evil.blikka.test" });
  expect(response.status).toBe(403);
  expect(handlerRuns).toBe(0);
});

test("BallotSession enforces juror > user > guest precedence and keeps link and guest tokens from Better Auth", async () => {
  const juror = await request("POST", "/ballot", {
    origin: website,
    cookie: `session=ok; ${guestCookieName("c1")}=blikka_pgt_cookie`,
    authorization: "Bearer blikka_jvt_abc",
  });

  expect(await juror.json()).toEqual({ user: null, guest_tokens: [], juror_token: "blikka_jvt_abc" });
  expect(sessionLookups).toEqual([]);

  const signedIn = await request("POST", "/ballot", {
    origin: website,
    cookie: `session=ok; ${guestCookieName("c1")}=blikka_pgt_cookie`,
    authorization: "Bearer blikka_pgt_abc",
  });

  expect(await signedIn.json()).toEqual({
    user: { id: "u1", email: "a@b.c", name: "A" },
    guest_tokens: [],
    juror_token: null,
  });

  const guest = await request("POST", "/ballot", {
    origin: website,
    cookie: `${guestCookieName("c1")}=blikka_pgt_cookie`,
  });

  expect(await guest.json()).toEqual({
    user: null,
    guest_tokens: ["blikka_pgt_cookie"],
    juror_token: null,
  });
  expect(sessionLookups).toEqual([null, null]);
});

test("setGuestCookie sets an HttpOnly cookie and set-guest-token header; clearGuestCookieIfPresent expires only when present", async () => {
  const issued = await request(
    "POST",
    "/issue",
    { origin: website },
    { competition_id: "comp-1", token: "blikka_pgt_secret" },
  );

  expect(issued.status).toBe(200);
  expect(issued.headers.get("set-guest-token")).toBe("blikka_pgt_secret");
  const setCookie = issued.headers.get("set-cookie");
  expect(setCookie).toContain(`${guestCookieName("comp-1")}=blikka_pgt_secret`);
  expect(setCookie).toContain("HttpOnly");
  expect(setCookie).toContain("Secure");
  expect(setCookie).toContain("SameSite=Lax");
  expect(setCookie).toContain("Path=/");
  expect(setCookie).toContain("Domain=blikka.test");
  expect(setCookie).toContain("Max-Age=31536000");

  const absent = await request("POST", "/clear", { origin: website }, { competition_id: "comp-1" });
  expect(absent.headers.get("set-cookie")).toBeNull();

  const cleared = await request(
    "POST",
    "/clear",
    { origin: website, cookie: `${guestCookieName("comp-1")}=blikka_pgt_secret` },
    { competition_id: "comp-1" },
  );

  const expired = cleared.headers.get("set-cookie");
  expect(expired).toContain(`${guestCookieName("comp-1")}=;`);
  expect(expired).toContain("Max-Age=0");
  expect(expired).toContain("Domain=blikka.test");
  expect(expired).toContain("HttpOnly");
});

test("BallotSession refuses a cookie write from another origin, and the handler doesn't run", async () => {
  const response = await request("POST", "/ballot", { cookie: "session=ok", origin: "https://evil.blikka.test" });
  expect(response.status).toBe(403);
  expect(handlerRuns).toBe(0);
});

const publicEndpoints: ReadonlyArray<string> = [
  "live.competition",
  "live.reference",
  "live.register",
  "live.events",
  "live.list",
  "live.get",
  "live.update",
  "live.remove",
  "live.topics",
  "live.submit",
  "ballots.list",
  "ballots.get",
  "ballots.vote",
  "ballots.unvote",
  "ballots.reorder",
  "ballots.setStar",
  "ballots.clearStar",
  "ballots.submit",
];

test("every contract endpoint is behind Authenticated", () => {
  const unauthenticated = Object.values(Api.groups).flatMap((group) =>
    Object.values(group.endpoints)
      .filter((endpoint) => !endpoint.middlewares.has(Authenticated))
      .map((endpoint) => `${group.identifier}.${endpoint.identifier}`),
  );

  expect(unauthenticated).toEqual([...publicEndpoints]);
});

test("makeAuth disables runtime schema validation, reads cf-connecting-ip, and wires backgroundTasks", () => {
  const tracked: Array<Promise<unknown>> = [];

  const auth = makeAuth(
    // SAFETY: inspecting static options does not touch the database.
    {} as DrizzleClient,
    authConfig,
    undefined,
    async () => {},
    async () => {},
    (promise) => {
      tracked.push(promise);
    },
  );

  expect(auth.options.advanced?.database?.validateSchema).toBe(false);
  expect(auth.options.advanced?.ipAddress?.ipAddressHeaders).toEqual(["cf-connecting-ip"]);

  const task = Promise.resolve("done");
  auth.options.advanced?.backgroundTasks?.handler(task);
  expect(tracked).toEqual([task]);
});

test("makeBackgroundTracker drains chained background tasks before earlier scope finalizers close", async () => {
  const order: Array<string> = [];
  const scope = Scope.makeUnsafe();

  await Effect.runPromise(
    Effect.gen(function* () {
      const tracker = makeBackgroundTracker();

      // Simulates pool.end() registered during request execution before auth returns.
      yield* Scope.addFinalizer(
        scope,
        Effect.sync(() => {
          order.push("pool-closed");
        }),
      );

      tracker.track(
        Promise.resolve().then(() => {
          order.push("task-1");
          tracker.track(
            Promise.resolve().then(() => {
              order.push("task-2");
            }),
          );
        }),
      );

      yield* tracker.attachToScope(Option.some(scope));
      order.push("response-sent");
    }),
  );

  // Scope close runs in ctx.waitUntil after the HTTP response is sent.
  await Effect.runPromise(Scope.close(scope, Exit.void));

  expect(order).toEqual(["response-sent", "task-1", "task-2", "pool-closed"]);
});
