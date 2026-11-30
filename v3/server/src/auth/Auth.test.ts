import { beforeEach, expect, test } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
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
import {
  Auth,
  AuthenticatedLive,
  type AuthSession,
  BallotSessionLive,
  disabledAuthPaths,
  LiveSessionLive,
  makeAuth,
} from "./Auth.ts";
import { Authenticated } from "./Authenticated.ts";
import { BallotCaller, BallotSession } from "./BallotSession.ts";
import { CurrentUser } from "./CurrentUser.ts";
import { LiveCaller, LiveSession } from "./LiveSession.ts";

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
    getSession: (headers: Headers) =>
      Effect.sync(() => {
        sessionLookups.push(headers.get("authorization"));

        // SAFETY: authenticate reads only session.user, which carries the User fields checked by these tests.
        return (
          headers.get("cookie") === "session=ok" || headers.get("authorization") === "Bearer ok"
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
          success: Schema.Struct({ user: Schema.NullOr(User), guest_token: Schema.NullOr(Schema.String) }),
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
            guest_token: Schema.NullOr(Schema.String),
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
          handlers.handle("register", () =>
            LiveCaller.useSync(({ user, guestToken }) => {
              handlerRuns++;

              return { user, guest_token: guestToken };
            }),
          ),
        ).pipe(Layer.provide(LiveSessionLive)),
        HttpApiBuilder.group(TestApi, "voter", (handlers) =>
          handlers.handle("ballot", () =>
            BallotCaller.useSync(({ user, guestToken, jurorToken }) => {
              handlerRuns++;

              return { user, guest_token: guestToken, juror_token: jurorToken };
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

const request = (method: "GET" | "POST", path: string, headers: Record<string, string> = {}) =>
  handler(
    new Request(
      `https://api.blikka.test${path}`,
      method === "POST"
        ? { method, headers: { "content-type": "application/json", ...headers }, body: "{}" }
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
    const auth = makeAuth(tx, authConfig, undefined, async () => {});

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

    const forged = await signUp({ name: "Eve", termsAcceptedAt: "2020-01-01T00:00:00Z" });
    expect(forged.status).toBe(400);
    expect(forged.row).toBeUndefined();
  }));

test("LiveSession lets a caller with nothing through, and a session as its user", async () => {
  expect(await (await request("POST", "/register", { origin: website })).json()).toEqual({
    user: null,
    guest_token: null,
  });
  const response = await request("POST", "/register", { cookie: "session=ok", origin: website });
  expect(await response.json()).toEqual({ user: { id: "u1", email: "a@b.c", name: "A" }, guest_token: null });
});

test("LiveSession hands a prefixed bearer to the handler as a guest token, and keeps it from Better Auth", async () => {
  const headers = { origin: website, cookie: "session=ok", authorization: "Bearer blikka_pgt_abc" };
  expect(await (await request("POST", "/register", headers)).json()).toEqual({
    user: { id: "u1", email: "a@b.c", name: "A" },
    guest_token: "blikka_pgt_abc",
  });
  expect(sessionLookups).toEqual([null]);
  const session = await request("POST", "/register", { authorization: "Bearer ok" });
  expect(await session.json()).toEqual({ user: { id: "u1", email: "a@b.c", name: "A" }, guest_token: null });
});

test("LiveSession refuses a cookie write from another origin, and the handler doesn't run", async () => {
  const response = await request("POST", "/register", { cookie: "session=ok", origin: "https://evil.blikka.test" });
  expect(response.status).toBe(403);
  expect(handlerRuns).toBe(0);
});

test("BallotSession hands a juror's or a guest's bearer to the handler, and keeps both from Better Auth", async () => {
  const juror = await request("POST", "/ballot", { authorization: "Bearer blikka_jvt_abc" });
  expect(await juror.json()).toEqual({ user: null, guest_token: null, juror_token: "blikka_jvt_abc" });

  const guest = await request("POST", "/ballot", {
    origin: website,
    cookie: "session=ok",
    authorization: "Bearer blikka_pgt_abc",
  });

  expect(await guest.json()).toEqual({
    user: { id: "u1", email: "a@b.c", name: "A" },
    guest_token: "blikka_pgt_abc",
    juror_token: null,
  });
  expect(sessionLookups).toEqual([null, null]);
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
