import { ALCHEMY_DEV } from "alchemy/Phase";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import { flow } from "effect/Function";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Predicate from "effect/Predicate";
import * as Redacted from "effect/Redacted";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import * as FetchHttpClient from "effect/http/FetchHttpClient";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import * as HttpClientResponse from "effect/http/HttpClientResponse";

const RESEND_BASE_URL = "https://api.resend.com";
const DEFAULT_EMAIL_FROM = "Blikka <support@blikka.app>";
const DEFAULT_REQUEST_TIMEOUT = Duration.seconds(10);
const MAX_RETRY_AFTER_SECONDS = 5;

export const EmailConfig = Config.all({
  apiKey: Config.flatMap(ALCHEMY_DEV, (dev) =>
    dev ? Config.option(Config.Redacted("RESEND_API_KEY")) : Config.map(Config.Redacted("RESEND_API_KEY"), Option.some),
  ),
  from: Config.withDefault(Config.String("EMAIL_FROM"), DEFAULT_EMAIL_FROM),
});

export type EmailConfigValues = Config.Success<typeof EmailConfig>;

export type EmailTag = {
  readonly name: string;
  readonly value: string;
};

export type EmailAttachment = {
  readonly filename: string;
  readonly content?: string | undefined;
  readonly path?: string | undefined;
  readonly contentType?: string | undefined;
};

export type EmailMessage = {
  readonly to: string | ReadonlyArray<string>;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly from?: string | undefined;
  readonly replyTo?: string | undefined;
  readonly tags?: ReadonlyArray<EmailTag> | undefined;
  readonly attachments?: ReadonlyArray<EmailAttachment> | undefined;
  /**
   * Resend idempotency key (`<event-type>/<entity-id>`). Same key + same payload
   * returns the original response without resending. Keys expire after 24 hours.
   */
  readonly idempotencyKey?: string | undefined;
};

export type SentEmail = {
  readonly id: string;
};

export class EmailRateLimited extends Schema.TaggedError<EmailRateLimited>()("EmailRateLimited", {
  status: Schema.Int,
  message: Schema.String,
  retryAfterSeconds: Schema.NullOr(Schema.Finite),
}) {}

export class EmailRejected extends Schema.TaggedError<EmailRejected>()("EmailRejected", {
  status: Schema.Int,
  message: Schema.String,
}) {}

export class EmailTimeout extends Schema.TaggedError<EmailTimeout>()("EmailTimeout", {
  message: Schema.String,
}) {}

export class EmailTransportError extends Schema.TaggedError<EmailTransportError>()("EmailTransportError", {
  message: Schema.String,
  cause: Schema.Defect(),
}) {}

export class EmailInvalidResponse extends Schema.TaggedError<EmailInvalidResponse>()("EmailInvalidResponse", {
  status: Schema.Int,
  message: Schema.String,
  cause: Schema.optionalKey(Schema.Defect()),
}) {}

export const EmailSendReason = Schema.Union([
  EmailRateLimited,
  EmailRejected,
  EmailTimeout,
  EmailTransportError,
  EmailInvalidResponse,
]);

export type EmailSendReason = typeof EmailSendReason.Type;

export class EmailSendError extends Schema.TaggedError<EmailSendError>()("EmailSendError", {
  reason: EmailSendReason,
}) {
  override get message(): string {
    return this.reason.message;
  }
}

const ResendSuccess = Schema.Struct({
  id: Schema.String,
});

const ResendErrorBody = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  message: Schema.optionalKey(Schema.String),
  statusCode: Schema.optionalKey(Schema.Finite),
});

const decodeResendError = Schema.decodeUnknownOption(Schema.fromJsonString(ResendErrorBody));
const decodeResendSuccess = HttpClientResponse.schemaBodyJson(ResendSuccess);

export const sanitizeTagPart = (value: string): string => {
  const normalized = value
    .normalize("NFKD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 256);

  return normalized || "unknown";
};

const sanitizeTags = (tags: ReadonlyArray<EmailTag> | undefined) =>
  tags?.map((tag) => ({
    name: sanitizeTagPart(tag.name),
    value: sanitizeTagPart(tag.value),
  }));

const parseRetryAfterSeconds = (header: string | undefined): number | null => {
  if (header === undefined) {
    return null;
  }

  const trimmed = header.trim();

  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return null;
  }

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Only retry HTTP 429 rate-limit rejections, where Resend refused the request before accepting it.
 * Honors Resend's `Retry-After` header (clamped to MAX_RETRY_AFTER_SECONDS) when larger than backoff.
 * Never retry ambiguous 5xx, timeout, or transport failures in-process, since Resend may have queued the email.
 * `Schedule.max` stops as soon as either schedule finishes, so `recurs(4)` bounds the retries.
 */
const rateLimitRetry = {
  while: (error: EmailSendError) => Predicate.isTagged(error.reason, "EmailRateLimited"),
  schedule: Schedule.max([Schedule.exponential(Duration.millis(500)).pipe(Schedule.jittered), Schedule.recurs(4)]).pipe(
    Schedule.setInputType<EmailSendError>(),
    Schedule.modifyDelay(({ input, duration }) => {
      if (Predicate.isTagged(input.reason, "EmailRateLimited") && input.reason.retryAfterSeconds !== null) {
        const clamped = Math.min(Math.max(input.reason.retryAfterSeconds, 0), MAX_RETRY_AFTER_SECONDS);

        return Effect.succeed(Duration.max(duration, Duration.seconds(clamped)));
      }

      return Effect.succeed(duration);
    }),
  ),
};

export type ResendOptions = {
  readonly apiKey: Redacted.Redacted<string>;
  readonly from: string;
  readonly baseUrl?: string | undefined;
  readonly timeout?: Duration.Duration | undefined;
};

const makeResendEmail = (options: ResendOptions) =>
  Effect.gen(function* () {
    const baseClient = yield* HttpClient.HttpClient;
    const timeout = options.timeout ?? DEFAULT_REQUEST_TIMEOUT;

    const client = baseClient.pipe(
      HttpClient.mapRequest(
        flow(
          HttpClientRequest.prependUrl(options.baseUrl ?? RESEND_BASE_URL),
          HttpClientRequest.bearerToken(Redacted.value(options.apiKey)),
          HttpClientRequest.acceptJson,
        ),
      ),
    );

    const sendOnce = Effect.fn("Email.sendOnce")(function* (message: EmailMessage) {
      const to = Predicate.isString(message.to) ? [message.to] : [...message.to];
      const tags = sanitizeTags(message.tags);

      const attachments = message.attachments?.map((attachment) => ({
        filename: attachment.filename,
        ...(attachment.content !== undefined && { content: attachment.content }),
        ...(attachment.path !== undefined && { path: attachment.path }),
        ...(attachment.contentType !== undefined && { content_type: attachment.contentType }),
      }));

      const payload = {
        from: message.from ?? options.from,
        to,
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(message.replyTo !== undefined && { reply_to: message.replyTo }),
        ...(tags !== undefined && tags.length > 0 && { tags }),
        ...(attachments !== undefined && attachments.length > 0 && { attachments }),
      };

      const requestWithBody = yield* HttpClientRequest.post("/emails").pipe(
        HttpClientRequest.bodyJson(payload),
        Effect.mapError(
          (cause) =>
            new EmailSendError({
              reason: new EmailTransportError({
                message: `Could not serialize email payload: ${cause.message}`,
                cause,
              }),
            }),
        ),
      );

      const request =
        message.idempotencyKey !== undefined
          ? HttpClientRequest.setHeader(requestWithBody, "Idempotency-Key", message.idempotencyKey)
          : requestWithBody;

      const response = yield* client.execute(request).pipe(
        Effect.mapError(
          (cause) =>
            new EmailSendError({
              reason: new EmailTransportError({
                message: `Resend request failed: ${cause.message}`,
                cause,
              }),
            }),
        ),
        Effect.timeoutOrElse({
          duration: timeout,
          orElse: () =>
            Effect.fail(
              new EmailSendError({
                reason: new EmailTimeout({
                  message: `Resend request timed out after ${Duration.toMillis(timeout)}ms`,
                }),
              }),
            ),
        }),
      );

      if (response.status < 200 || response.status >= 300) {
        const body = yield* response.text.pipe(
          Effect.mapError(
            (cause) =>
              new EmailSendError({
                reason: new EmailTransportError({
                  message: `Could not read Resend error response: ${cause.message}`,
                  cause,
                }),
              }),
          ),
        );

        const parsedError = decodeResendError(body);

        const isRateLimited =
          response.status === 429 || (Option.isSome(parsedError) && parsedError.value.name === "rate_limit_exceeded");

        const detail =
          Option.isSome(parsedError) && parsedError.value.message !== undefined
            ? parsedError.value.message
            : body.slice(0, 300) || `HTTP ${response.status}`;

        if (isRateLimited) {
          return yield* new EmailSendError({
            reason: new EmailRateLimited({
              status: response.status,
              message: `Resend rate limited email (${response.status}): ${detail}`,
              retryAfterSeconds: parseRetryAfterSeconds(response.headers["retry-after"]),
            }),
          });
        }

        return yield* new EmailSendError({
          reason: new EmailRejected({
            status: response.status,
            message: `Resend rejected email (${response.status}): ${detail}`,
          }),
        });
      }

      const decoded = yield* decodeResendSuccess(response).pipe(
        Effect.mapError(
          (cause) =>
            new EmailSendError({
              reason: new EmailInvalidResponse({
                status: response.status,
                message: `Invalid Resend response: ${cause.message}`,
                cause,
              }),
            }),
        ),
      );

      return { id: decoded.id };
    });

    const send = Effect.fn("Email.send")(function* (message: EmailMessage) {
      const category = message.tags?.find((tag) => tag.name === "category")?.value;

      yield* Effect.annotateCurrentSpan({
        "email.recipient_count": Predicate.isString(message.to) ? 1 : message.to.length,
        "email.has_attachments": (message.attachments?.length ?? 0) > 0,
        ...(category !== undefined && { "email.category": sanitizeTagPart(category) }),
      });

      return yield* sendOnce(message);
    }, Effect.retry(rateLimitRetry));

    return Email.of({ send });
  });

const makeConsoleEmail = (): Email["Service"] =>
  Email.of({
    send: Effect.fn("Email.send")(function* (message: EmailMessage) {
      const recipients = Predicate.isString(message.to) ? message.to : message.to.join(", ");

      yield* Effect.logInfo(`[email] to=${recipients} subject="${message.subject}"\n${message.text}`);

      return { id: `dev-${crypto.randomUUID()}` };
    }),
  });

export type MemoryEmailOptions = {
  readonly sent?: Array<EmailMessage> | undefined;
  readonly failWith?: EmailSendError | undefined;
};

const makeMemoryEmail = (options?: MemoryEmailOptions): Email["Service"] => {
  const sent = options?.sent ?? [];

  return Email.of({
    send: Effect.fn("Email.send")(function* (message: EmailMessage) {
      if (options?.failWith !== undefined) {
        return yield* options.failWith;
      }

      sent.push(message);

      return { id: `test-${sent.length}` };
    }),
  });
};

export class Email extends Context.Service<
  Email,
  {
    readonly send: (message: EmailMessage) => Effect.Effect<SentEmail, EmailSendError>;
  }
>()("blikka/email/Email") {
  static readonly resend = (options: ResendOptions) => Layer.effect(Email, makeResendEmail(options));

  static readonly fromResend = (options: ResendOptions) =>
    Email.resend(options).pipe(Layer.provide(FetchHttpClient.layer));

  static readonly console = () => Layer.sync(Email, makeConsoleEmail);

  static readonly fromConfig = (config: EmailConfigValues) =>
    Option.match(config.apiKey, {
      onNone: () => Email.console(),
      onSome: (apiKey) =>
        Email.fromResend({
          apiKey,
          from: config.from,
        }),
    });

  static readonly memory = (options?: MemoryEmailOptions) => Layer.sync(Email, () => makeMemoryEmail(options));
}
