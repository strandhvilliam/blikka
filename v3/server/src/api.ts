import * as Cloudflare from "@alchemy.run/cloudflare";
import { ALCHEMY_DEV } from "alchemy/Phase";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import { Hostnames } from "../../domain.ts";
import {
  Auth,
  AuthConfig,
  AuthenticatedLive,
  AuthLive,
  BallotSessionLive,
  ExportSessionLive,
  LiveSessionLive,
} from "./auth/Auth.ts";
import { BallotsService } from "./ballots/service.ts";
import { ClassesService } from "./classes/service.ts";
import { CompetitionRepo } from "./competitions/CompetitionRepo.ts";
import { CompetitionsService } from "./competitions/service.ts";
import { ContactSheetJob } from "./contactSheets/schemas.ts";
import { ContactSheetsService } from "./contactSheets/service.ts";
import { Api as Contract } from "./contract.ts";
import { DivisionsService } from "./divisions/service.ts";
import { Email, EmailConfig } from "./email/Email.ts";
import { ExportsService } from "./exports/service.ts";
import { Handlers } from "./handlers.ts";
import { contactSheetQueueFromCloudflare, ContactSheetsQueueResource } from "./infra/contactSheetQueue.ts";
import { contactSheetRendererFromDurableObject, ContactSheetRunner } from "./infra/contactSheetRenderer.ts";
import { Database, dbFromHyperdrive } from "./infra/hyperdrive.ts";
import { imageTransformerFromCloudflare } from "./infra/images.ts";
import { PhotosBucket, storageFromR2 } from "./infra/r2.ts";
import { InvitationsService } from "./invitations/service.ts";
import { WebsiteUrl } from "./kit/WebsiteUrl.ts";
import { LiveService } from "./live/service.ts";
import { MembersService } from "./members/service.ts";
import { SentryDsn, SentrySourceMaps, Telemetry } from "./observability.ts";
import { OrganizationsService } from "./organizations/service.ts";
import { ParticipantRepo } from "./participants/ParticipantRepo.ts";
import { ProgressService } from "./participants/ProgressService.ts";
import { ParticipantsService } from "./participants/service.ts";
import { PermissionsService } from "./permissions/service.ts";
import { RoundsService } from "./rounds/service.ts";
import { withSentry } from "./sentry/SentryScope.ts";
import { SponsorsService } from "./sponsors/service.ts";
import { SponsorRepo } from "./sponsors/SponsorRepo.ts";
import { SubmissionsService } from "./submissions/service.ts";
import { TopicRepo } from "./topics/TopicRepo.ts";
import { TopicsService } from "./topics/service.ts";
import { UploadsService } from "./uploads/service.ts";
import { ValidationsService } from "./validations/service.ts";
import { JurorsService } from "./jurors/service.ts";
import { MediaRoute, withRequestOrigin } from "./media/route.ts";
import { MediaService } from "./media/service.ts";

const ApiHandlers = Handlers.pipe(
  Layer.provide(Layer.mergeAll(AuthenticatedLive, LiveSessionLive, BallotSessionLive, ExportSessionLive)),
);

const AuthRoute = HttpRouter.add(
  "*",
  "/auth/*",
  Effect.gen(function* () {
    const auth = yield* Auth;

    return yield* auth.handleRequest;
  }),
);

const ApiRoutes = HttpApiBuilder.layer(Contract, { openapiPath: "/openapi.json" }).pipe(
  Layer.provide(ApiHandlers),
  Layer.provide(HttpServer.layerServices),
);

const Routes = Layer.mergeAll(AuthRoute, MediaRoute, ApiRoutes);

export default class Api extends Cloudflare.Worker<Api>()(
  "Api",
  Effect.gen(function* () {
    return {
      main: import.meta.url,
      domain: (yield* Hostnames)?.api,
      build: yield* SentrySourceMaps,
    };
  }),
  Effect.gen(function* () {
    const database = yield* Database;
    const hyperdrive = yield* Cloudflare.Hyperdrive.Connect(database);
    const photosBucket = yield* PhotosBucket;
    const images = yield* Cloudflare.Images.Images("IMAGES");
    const contactSheetQueue = yield* ContactSheetsQueueResource;
    const writeContactSheetQueue = yield* Cloudflare.Queues.WriteQueue(contactSheetQueue);
    const contactSheetRunners = yield* ContactSheetRunner;
    const rendererSlotCount = (yield* ALCHEMY_DEV) ? 1 : 4;

    const storageBindings = {
      bucket: yield* Cloudflare.R2.ReadWriteBucket(photosBucket),
      presignPut: yield* Cloudflare.R2.PresignPutObject(photosBucket),
      presignGet: yield* Cloudflare.R2.PresignGetObject(photosBucket),
    };

    const authConfig = yield* AuthConfig;
    const emailConfig = yield* EmailConfig;
    const hostnames = yield* Hostnames;
    const cookieDomain = hostnames?.website;
    const sentryDsn = yield* SentryDsn;

    const sentry = {
      dsn: Option.match(sentryDsn, { onNone: () => undefined, onSome: (dsn) => Redacted.value(dsn) }),
      environment: yield* Stage,
    };

    const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

    const mediaService = MediaService.layer({
      secret: Redacted.value(authConfig.secret),
      baseUrl: authConfig.baseURL,
    });

    const baseServices = Layer.mergeAll(
      sharedDeps,
      CompetitionRepo.layer,
      ParticipantRepo.layer,
      ProgressService.layer,
      ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
      mediaService,
      SponsorRepo.layer.pipe(Layer.provide(mediaService)),
    );

    const coreServices = Layer.mergeAll(
      OrganizationsService.layer,
      CompetitionsService.layer,
      TopicsService.layer,
      ClassesService.layer,
      DivisionsService.layer,
      ParticipantsService.layer,
      SubmissionsService.layer,
      InvitationsService.layer,
      MembersService.layer,
      RoundsService.layer,
      BallotsService.layer,
      SponsorsService.layer,
    );

    const domainServices = Layer.mergeAll(
      LiveService.layer,
      UploadsService.layer,
      ContactSheetsService.layer,
      ExportsService.layer,
      JurorsService.layer,
      AuthLive(authConfig, cookieDomain),
    ).pipe(
      Layer.provideMerge(coreServices),
      Layer.provideMerge(baseServices),
      Layer.provideMerge(
        Layer.mergeAll(
          dbFromHyperdrive(hyperdrive),
          Email.fromConfig(emailConfig),
          Layer.succeed(WebsiteUrl, authConfig.websiteURL),
          storageFromR2(storageBindings),
          imageTransformerFromCloudflare(images),
          contactSheetQueueFromCloudflare(writeContactSheetQueue),
          contactSheetRendererFromDurableObject(contactSheetRunners, rendererSlotCount),
        ),
      ),
    );

    const domainContext = yield* Layer.build(domainServices);
    const cors = HttpRouter.cors({ allowedOrigins: [authConfig.websiteURL], credentials: true });
    const handler = yield* HttpRouter.toHttpEffect(Layer.mergeAll(Routes, cors)).pipe(Effect.provide(domainContext));
    const decodeContactSheetJob = Schema.decodeUnknownEffect(ContactSheetJob);

    yield* Cloudflare.Queues.consumeQueueMessages(
      contactSheetQueue,
      {
        batchSize: 1,
        maxConcurrency: 4,
        maxRetries: 2,
      },
      (messages) =>
        Stream.runForEach(messages, (message) =>
          Effect.gen(function* () {
            const job = yield* decodeContactSheetJob(message.body);
            const sheets = yield* ContactSheetsService;

            yield* sheets.processJob(job);
          }).pipe(Effect.provide(domainContext), Effect.withSpan("ContactSheets.consume")),
        ),
    );

    return {
      fetch: handler.pipe(
        withRequestOrigin,
        Effect.provide(domainContext),
        withSentry(sentry),
        Effect.withSpan("Api.fetch"),
      ),
    };
  }).pipe(
    Effect.provide(
      Layer.mergeAll(
        Cloudflare.Hyperdrive.ConnectBinding,
        Cloudflare.R2.ReadWriteBucketBinding,
        Cloudflare.R2.PresignPutObjectToken,
        Cloudflare.R2.PresignGetObjectToken,
        Cloudflare.Images.ImagesBinding,
        Cloudflare.Queues.WriteQueueBinding,
        Cloudflare.Queues.EventSourceLive,
        Telemetry,
      ),
    ),
  ),
) {}
