import * as Cloudflare from "@alchemy.run/cloudflare";
import { Stage } from "alchemy/Stage";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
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
import { Api as Contract } from "./contract.ts";
import { Database, Db, withHyperdrive } from "./db/Db.ts";
import { DivisionsService } from "./divisions/service.ts";
import { ExportsService } from "./exports/service.ts";
import { Handlers } from "./handlers.ts";
import { InvitationsService } from "./invitations/service.ts";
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
import { PhotosBucket, Storage, withStorage } from "./storage/Storage.ts";
import { SubmissionsService } from "./submissions/service.ts";
import { TopicRepo } from "./topics/TopicRepo.ts";
import { TopicsService } from "./topics/service.ts";
import { UploadsService } from "./uploads/service.ts";
import { ValidationsService } from "./validations/service.ts";
import { JurorsService } from "./jurors/service.ts";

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

const Routes = Layer.mergeAll(AuthRoute, ApiRoutes);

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

    const storageBindings = {
      bucket: yield* Cloudflare.R2.ReadWriteBucket(photosBucket),
      presignPut: yield* Cloudflare.R2.PresignPutObject(photosBucket),
      presignGet: yield* Cloudflare.R2.PresignGetObject(photosBucket),
    };

    const authConfig = yield* AuthConfig;
    const hostnames = yield* Hostnames;
    const cookieDomain = hostnames?.website;
    const sentryDsn = yield* SentryDsn;

    const sentry = {
      dsn: Option.match(sentryDsn, { onNone: () => undefined, onSome: (dsn) => Redacted.value(dsn) }),
      environment: yield* Stage,
    };

    const cors = HttpRouter.cors({ allowedOrigins: [authConfig.websiteURL], credentials: true });
    const handler = yield* HttpRouter.toHttpEffect(Layer.mergeAll(Routes, cors));

    const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

    const baseServices = Layer.mergeAll(
      sharedDeps,
      CompetitionRepo.layer,
      ParticipantRepo.layer,
      ProgressService.layer,
      ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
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
    );

    const domainServices = Layer.mergeAll(
      LiveService.layer,
      UploadsService.layer,
      ExportsService.layer,
      JurorsService.layer,
      AuthLive(authConfig, cookieDomain),
    ).pipe(
      Layer.provideMerge(coreServices),
      Layer.provideMerge(baseServices),
      Layer.provideMerge(Layer.mergeAll(Db.layer, Storage.layer)),
    );

    const domainContext = yield* Layer.build(domainServices);

    return {
      fetch: handler.pipe(
        Effect.provide(domainContext),
        withHyperdrive(hyperdrive),
        withStorage(storageBindings),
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
        Telemetry,
      ),
    ),
  ),
) {}
