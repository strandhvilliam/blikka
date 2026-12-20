import * as Cloudflare from "@alchemy.run/cloudflare";
import { RuntimeContext } from "alchemy/RuntimeContext";
import * as Cause from "effect/Cause";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as HttpClientRequest from "effect/http/HttpClientRequest";
import { type RenderContactSheetRequest, RenderContactSheetResponse } from "./schemas.ts";

const RENDERER_PORT = 8080;
const CONTAINER_INACTIVITY_TIMEOUT_MS = 5 * 60 * 1000;

export class ContactSheetRenderError extends Schema.TaggedError<ContactSheetRenderError>()("ContactSheetRenderError", {
  message: Schema.String,
}) {}

const RendererFailureBody = Schema.Struct({
  error: Schema.String,
});

const decodeSuccess = Schema.decodeUnknownOption(Schema.fromJsonString(RenderContactSheetResponse));
const decodeFailure = Schema.decodeUnknownOption(Schema.fromJsonString(RendererFailureBody));

export class ContactSheetContainer extends Cloudflare.Container<ContactSheetContainer>()("ContactSheetContainer", {
  context: `${import.meta.dirname}/../../contact-sheet-renderer`,
  ports: [{ name: "http", port: RENDERER_PORT }],
  instanceType: "standard-1",
  maxInstances: 4,
}) {}

export class ContactSheetRunner extends Cloudflare.DurableObject<ContactSheetRunner>()(
  "ContactSheetRunner",
  Effect.gen(function* () {
    const container = yield* ContactSheetContainer;

    // oxlint-disable-next-line effecttsgo/return-effect-in-gen -- Cloudflare.DurableObject init effect returns the per-instance runtime effect
    return Effect.gen(function* () {
      const port = yield* container.getTcpPort(RENDERER_PORT);

      return {
        render: Effect.fn("ContactSheetRunner.render")(function* (
          payload: RenderContactSheetRequest,
        ): Effect.fn.Return<RenderContactSheetResponse, ContactSheetRenderError, RuntimeContext> {
          yield* container
            .start({ enableInternet: true })
            .pipe(
              Effect.mapError(
                (error) => new ContactSheetRenderError({ message: `Container start failed: ${String(error)}` }),
              ),
            );

          yield* container
            .setInactivityTimeout(CONTAINER_INACTIVITY_TIMEOUT_MS)
            .pipe(
              Effect.catch((error) =>
                Effect.logWarning(`Could not set container inactivity timeout: ${String(error)}`),
              ),
            );

          const request = HttpClientRequest.post("http://container/render").pipe(
            HttpClientRequest.bodyJsonUnsafe(payload),
          );

          const response = yield* port
            .fetch(request)
            .pipe(
              Effect.mapError(
                (error) => new ContactSheetRenderError({ message: `Renderer request failed: ${String(error)}` }),
              ),
            );

          const text = yield* response.text.pipe(
            Effect.mapError(
              (error) => new ContactSheetRenderError({ message: `Could not read response: ${String(error)}` }),
            ),
          );

          if (response.status < 200 || response.status >= 300) {
            const parsedError = decodeFailure(text);
            const detail = Option.isSome(parsedError) ? parsedError.value.error : text.slice(0, 300);

            return yield* new ContactSheetRenderError({
              message: `Renderer returned ${response.status}: ${detail}`,
            });
          }

          const decoded = decodeSuccess(text);

          if (Option.isNone(decoded)) {
            return yield* new ContactSheetRenderError({
              message: `Invalid renderer response: ${text.slice(0, 300)}`,
            });
          }

          return decoded.value;
        }),
      };
    });
  }),
) {}

const RequestRenderer = Context.Reference<Effect.Effect<ContactSheetRenderer["Service"]>>(
  "blikka/contactSheets/RequestRenderer",
  {
    defaultValue: () =>
      Effect.die(
        new ContactSheetRenderError({
          message: "ContactSheetRenderer request scope is not initialized; wrap with withContactSheetRenderer",
        }),
      ),
  },
);

const makeDelegatingRenderer = (
  resolveTarget: Effect.Effect<ContactSheetRenderer["Service"]>,
): ContactSheetRenderer["Service"] =>
  ContactSheetRenderer.of({
    render: Effect.fn("ContactSheetRenderer.render")(function* (request: RenderContactSheetRequest) {
      const target = yield* resolveTarget;

      return yield* target.render(request);
    }),
  });

export class ContactSheetRenderer extends Context.Service<
  ContactSheetRenderer,
  {
    readonly render: (
      request: RenderContactSheetRequest,
    ) => Effect.Effect<RenderContactSheetResponse, ContactSheetRenderError>;
  }
>()("blikka/contactSheets/ContactSheetRenderer") {
  static readonly layer = Layer.sync(ContactSheetRenderer, () =>
    makeDelegatingRenderer(Effect.flatten(RequestRenderer)),
  );

  static readonly fake = (
    render: (request: RenderContactSheetRequest) => Effect.Effect<RenderContactSheetResponse, ContactSheetRenderError>,
  ) => Layer.succeed(ContactSheetRenderer, ContactSheetRenderer.of({ render }));
}

const slotIndexFor = (seed: string, slotCount: number): number => {
  if (slotCount <= 1) {
    return 0;
  }

  let hash = 0;

  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % slotCount;
  }

  return hash;
};

export const withContactSheetRenderer =
  (runners: Cloudflare.DurableObject<ContactSheetRunner>, slotCount: number) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.gen(function* () {
      const runtimeContext = yield* RuntimeContext;

      const service = ContactSheetRenderer.of({
        render: Effect.fn("ContactSheetRenderer.callRunner")(function* (request: RenderContactSheetRequest) {
          const slot = slotIndexFor(`${request.reference}:${request.config.preset}`, slotCount);
          const runner = runners.getByName(`slot-${slot}`);

          return yield* runner.render(request).pipe(
            // oxlint-disable-next-line anti-slop/no-reprovide-ambient-service -- bridges Alchemy RuntimeContext into Durable Object RPC call
            Effect.provideService(RuntimeContext, runtimeContext),
            Effect.catchCause((cause) => {
              const failure = Cause.squash(cause);

              return Effect.fail(
                new ContactSheetRenderError({
                  message: String(failure),
                }),
              );
            }),
          );
        }),
      });

      return yield* Effect.provideService(effect, RequestRenderer, Effect.succeed(service));
    });
