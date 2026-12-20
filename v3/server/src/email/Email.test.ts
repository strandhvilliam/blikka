import { expect, test } from "bun:test";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientError from "effect/http/HttpClientError";
import type * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as TestClock from "effect/testing/TestClock";
import { Email, EmailSendError, sanitizeTagPart } from "./Email.ts";
import {
  escapeHtml,
  jurorInvitationEmail,
  organizationInvitationEmail,
  otpEmail,
  participantGuestLinkEmail,
} from "./templates.ts";

type CapturedRequest = {
  readonly url: string;
  readonly method: string;
  readonly authorization: string | undefined;
  readonly idempotencyKey: string | undefined;
  readonly body: string;
};

type FakeOutcome =
  | Response
  | HttpClientError.HttpClientError
  | Effect.Effect<Response, HttpClientError.HttpClientError>;

const makeFakeHttpClient = (
  respond: (request: HttpClientRequest.HttpClientRequest, attempt: number) => FakeOutcome,
) => {
  const captured: Array<CapturedRequest> = [];

  const client = HttpClient.make((request) =>
    Effect.gen(function* () {
      const attempt = captured.length + 1;

      const bodyText = Match.value(request.body).pipe(
        Match.tag("Uint8Array", (body) => new TextDecoder().decode(body.body)),
        Match.orElse(() => ""),
      );

      captured.push({
        url: request.url,
        method: request.method,
        authorization: request.headers["authorization"],
        idempotencyKey: request.headers["idempotency-key"],
        body: bodyText,
      });

      const outcome = respond(request, attempt);

      if (HttpClientError.isHttpClientError(outcome)) {
        return yield* outcome;
      }

      if (Effect.isEffect(outcome)) {
        const response = yield* outcome;

        return HttpClientResponse.fromWeb(request, response);
      }

      return HttpClientResponse.fromWeb(request, outcome);
    }),
  );

  return { captured, layer: Layer.succeed(HttpClient.HttpClient, client) };
};

const resendOptions = {
  apiKey: Redacted.make("re_test_secret_key"),
  from: "Blikka <support@blikka.app>",
};

test("Email.resend posts JSON to Resend with bearer auth, idempotency key, sanitized tags, and returns id", async () => {
  const fake = makeFakeHttpClient(
    () =>
      new Response(JSON.stringify({ id: "email_123" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const email = yield* Email;

      return yield* email.send({
        to: "ada@example.com",
        subject: "Hello Ada",
        html: "<p>Hi</p>",
        text: "Hi",
        replyTo: "organizer@example.com",
        idempotencyKey: "otp/ada@example.com/123456",
        tags: [{ name: "Event Type!", value: "Åre Photo Marathon" }],
      });
    }).pipe(Effect.provide(Email.resend(resendOptions).pipe(Layer.provide(fake.layer)))),
  );

  expect(result).toEqual({ id: "email_123" });
  expect(fake.captured).toHaveLength(1);
  expect(fake.captured[0]!.url).toBe("https://api.resend.com/emails");
  expect(fake.captured[0]!.method).toBe("POST");
  expect(fake.captured[0]!.authorization).toBe("Bearer re_test_secret_key");
  expect(fake.captured[0]!.idempotencyKey).toBe("otp/ada@example.com/123456");

  const parsed = JSON.parse(fake.captured[0]!.body);
  expect(parsed).toEqual({
    from: "Blikka <support@blikka.app>",
    to: ["ada@example.com"],
    subject: "Hello Ada",
    html: "<p>Hi</p>",
    text: "Hi",
    reply_to: "organizer@example.com",
    tags: [{ name: "Event-Type", value: "Are-Photo-Marathon" }],
  });
});

test("Email.resend retries on 429 rate limits using TestClock and honors Retry-After", async () => {
  const fake = makeFakeHttpClient((_request, attempt) => {
    if (attempt < 2) {
      return new Response(JSON.stringify({ name: "rate_limit_exceeded", message: "Too many requests" }), {
        status: 429,
        headers: { "content-type": "application/json", "retry-after": "3" },
      });
    }

    return new Response(JSON.stringify({ id: "email_after_retry" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  const program = Effect.gen(function* () {
    const email = yield* Email;

    const fiber = yield* email
      .send({
        to: "ada@example.com",
        subject: "Retry me",
        html: "<p>Hi</p>",
        text: "Hi",
      })
      .pipe(Effect.forkChild);

    // After 1s, Retry-After (3s) has not elapsed yet so attempt 2 should not have fired.
    yield* TestClock.adjust(Duration.seconds(1));
    expect(fake.captured).toHaveLength(1);

    // Advancing another 2s reaches 3s and completes the retry.
    yield* TestClock.adjust(Duration.seconds(2));

    return yield* Fiber.join(fiber);
  });

  const result = await Effect.runPromise(
    program.pipe(
      Effect.provide(Layer.mergeAll(Email.resend(resendOptions).pipe(Layer.provide(fake.layer)), TestClock.layer())),
    ),
  );

  expect(result).toEqual({ id: "email_after_retry" });
  expect(fake.captured).toHaveLength(2);
});

test("Email.resend does not retry non-429 errors such as 500 and returns EmailRejected reason", async () => {
  const fake = makeFakeHttpClient(
    () =>
      new Response(JSON.stringify({ name: "internal_server_error", message: "Upstream error" }), {
        status: 500,
        headers: { "content-type": "application/json" },
      }),
  );

  const error = await Effect.runPromise(
    Effect.gen(function* () {
      const email = yield* Email;

      return yield* Effect.flip(
        email.send({
          to: "ada@example.com",
          subject: "Fail once",
          html: "<p>Hi</p>",
          text: "Hi",
        }),
      );
    }).pipe(Effect.provide(Email.resend(resendOptions).pipe(Layer.provide(fake.layer)))),
  );

  expect(error).toBeInstanceOf(EmailSendError);

  if (!Predicate.isTagged(error.reason, "EmailRejected")) {
    throw new Error(`Expected EmailRejected, got ${error.reason._tag}`);
  }

  expect(error.reason.status).toBe(500);
  expect(error.message).toContain("Upstream error");
  expect(fake.captured).toHaveLength(1);
});

test("Email.resend fails with EmailTimeout without retrying when upstream hangs", async () => {
  const fake = makeFakeHttpClient(() => Effect.never);

  const program = Effect.gen(function* () {
    const email = yield* Email;

    const fiber = yield* Effect.flip(
      email.send({
        to: "ada@example.com",
        subject: "Slow upstream",
        html: "<p>Hi</p>",
        text: "Hi",
      }),
    ).pipe(Effect.forkChild);

    yield* TestClock.adjust(Duration.seconds(10));

    return yield* Fiber.join(fiber);
  });

  const error = await Effect.runPromise(
    program.pipe(
      Effect.provide(Layer.mergeAll(Email.resend(resendOptions).pipe(Layer.provide(fake.layer)), TestClock.layer())),
    ),
  );

  expect(error).toBeInstanceOf(EmailSendError);
  expect(Predicate.isTagged(error.reason, "EmailTimeout")).toBe(true);
  expect(fake.captured).toHaveLength(1);
});

test("Email.resend fails with EmailInvalidResponse and preserves cause on malformed 200 body", async () => {
  const fake = makeFakeHttpClient(
    () =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
  );

  const error = await Effect.runPromise(
    Effect.gen(function* () {
      const email = yield* Email;

      return yield* Effect.flip(
        email.send({
          to: "ada@example.com",
          subject: "Bad payload",
          html: "<p>Hi</p>",
          text: "Hi",
        }),
      );
    }).pipe(Effect.provide(Email.resend(resendOptions).pipe(Layer.provide(fake.layer)))),
  );

  expect(error).toBeInstanceOf(EmailSendError);

  if (!Predicate.isTagged(error.reason, "EmailInvalidResponse")) {
    throw new Error(`Expected EmailInvalidResponse, got ${error.reason._tag}`);
  }

  expect(error.reason.status).toBe(200);
  expect(error.reason.cause).toBeDefined();
});

test("sanitizeTagPart normalizes unicode and strips unsupported characters", () => {
  expect(sanitizeTagPart("Åre Photo/2026")).toBe("Are-Photo-2026");
  expect(sanitizeTagPart("!!!")).toBe("unknown");
});

test("email templates escape HTML and include required copy", () => {
  expect(escapeHtml(`<script>"&'</script>`)).toBe("&lt;script&gt;&quot;&amp;&#39;&lt;/script&gt;");

  const otp = otpEmail({ otp: "482910" });
  expect(otp.subject).toBe("Your Blikka sign-in code: 482910");
  expect(otp.html).toContain("482910");
  expect(otp.text).toContain("482910");
  expect(otp.text).toContain("5 minutes");

  const orgInvite = organizationInvitationEmail({
    organizationName: `Photo <Club> & Co`,
    organizationAvatarUrl: "https://api.blikka.app/media/avatar-png/organizations/org-1/asset-1",
    inviterName: "Ada",
    inviterEmail: "ada@example.com",
    invitedEmail: "bob@example.com",
    loginUrl: "https://blikka.app/login",
  });

  expect(orgInvite.html).toContain("Photo &lt;Club&gt; &amp; Co");
  expect(orgInvite.html).toContain("https://api.blikka.app/media/avatar-png/organizations/org-1/asset-1");
  expect(orgInvite.html).toContain("bob@example.com");
  expect(orgInvite.html).toContain("https://blikka.app/login");
  expect(orgInvite.text).toContain("bob@example.com");

  const jurorInvite = jurorInvitationEmail({
    jurorName: "Eve",
    competitionName: "Stockholm Marathon",
    organizationName: "Photo Club",
    organizationAvatarUrl: "https://api.blikka.app/media/avatar-png/organizations/org-1/asset-1",
    roundNames: ["1. Morning light", "2. Shadows"],
    judgeUrl: "https://blikka.app/judge/blikka_jvt_secret",
    renewed: false,
  });

  expect(jurorInvite.subject).toBe("You're invited to judge Stockholm Marathon");
  expect(jurorInvite.html).toContain("1. Morning light");
  expect(jurorInvite.html).toContain("https://api.blikka.app/media/avatar-png/organizations/org-1/asset-1");
  expect(jurorInvite.html).toContain("https://blikka.app/judge/blikka_jvt_secret");

  const renewed = jurorInvitationEmail({
    jurorName: "Eve",
    competitionName: "Stockholm Marathon",
    roundNames: [],
    judgeUrl: "https://blikka.app/judge/blikka_jvt_new",
    renewed: true,
  });

  expect(renewed.subject).toBe("Your new judging link for Stockholm Marathon");
  expect(renewed.text).toContain("previous link is no longer active");

  const guestLink = participantGuestLinkEmail({
    participantName: "Ada Lovelace",
    reference: "SW-0042",
    competitionName: "Stockholm Marathon",
    organizationName: "Photo <Club>",
    organizationAvatarUrl: "https://api.blikka.app/media/avatar-png/organizations/org-1/asset-1",
    guestUrl: "https://blikka.app/e/stockholm/guest/blikka_pgt_fresh",
  });

  expect(guestLink.subject).toBe("Your link for Stockholm Marathon");
  expect(guestLink.html).toContain("Ada Lovelace");
  expect(guestLink.html).toContain("SW-0042");
  expect(guestLink.html).toContain("Photo &lt;Club&gt;");
  expect(guestLink.html).toContain("https://blikka.app/e/stockholm/guest/blikka_pgt_fresh");
  expect(guestLink.text).toContain("previous guest link is no longer active");
  expect(guestLink.text).toContain("https://blikka.app/e/stockholm/guest/blikka_pgt_fresh");
});
