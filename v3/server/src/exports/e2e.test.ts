import { expect, test } from "bun:test";
import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as HttpApi from "effect/http-api/HttpApi";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";
import * as HttpRouter from "effect/http/HttpRouter";
import * as HttpServer from "effect/http/HttpServer";
import { Auth, AuthenticatedLive, AuthLive, ExportSessionLive } from "../auth/Auth.ts";
import { CurrentUser } from "../auth/CurrentUser.ts";
import { ExportCaller } from "../auth/ExportSession.ts";
import { ClassesService } from "../classes/service.ts";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionsApi } from "../competitions/endpoints.ts";
import { CompetitionsService } from "../competitions/service.ts";
import { UsersApi } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx, withPool } from "../db/testDb.ts";
import { Email } from "../email/Email.ts";
import { LiveService } from "../live/service.ts";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { MediaService } from "../media/service.ts";
import { OrganizationsApi } from "../organizations/endpoints.ts";
import { OrganizationsService } from "../organizations/service.ts";
import { ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ParticipantsService } from "../participants/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { SponsorRepo } from "../sponsors/SponsorRepo.ts";
import { Storage, type StoredObject } from "../storage/Storage.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { TopicsService } from "../topics/service.ts";
import { photoObjectKey, UploadsService } from "../uploads/service.ts";
import { buildTestJpegWithExif } from "../uploads/testJpeg.ts";
import { ValidationsService } from "../validations/service.ts";
import { ExportPullApi, ExportsApi } from "./endpoints.ts";
import { ExportsService } from "./service.ts";

const CLI_ENTRY = path.resolve(import.meta.dirname, "../../../packages/cli/src/cli.ts");

const makeLocalHttpStorage = (baseUrlRef: { current: string }) => {
  const objects = new Map<
    string,
    { readonly bytes: Uint8Array; readonly contentType: string | undefined; readonly uploaded: Date }
  >();

  const layer = Layer.sync(Storage, () =>
    Storage.of({
      presignPut: (options) => Effect.sync(() => `${baseUrlRef.current}/objects/${encodeURIComponent(options.key)}`),
      presignGet: (options) => Effect.sync(() => `${baseUrlRef.current}/objects/${encodeURIComponent(options.key)}`),
      head: (key) =>
        Effect.sync((): StoredObject | null => {
          const entry = objects.get(key);

          if (entry === undefined) {
            return null;
          }

          return {
            key,
            size: entry.bytes.byteLength,
            etag: `etag-${entry.bytes.byteLength}`,
            contentType: entry.contentType,
            uploaded: entry.uploaded,
          };
        }),
      get: (key) =>
        Effect.sync(() => {
          const entry = objects.get(key);

          return entry === undefined ? null : entry.bytes.slice();
        }),
      getRange: (key, range) =>
        Effect.sync(() => {
          const entry = objects.get(key);

          if (entry === undefined) {
            return null;
          }

          const start =
            "suffix" in range ? Math.max(0, entry.bytes.byteLength - range.suffix) : Math.max(0, range.offset);

          const end =
            "suffix" in range
              ? entry.bytes.byteLength
              : Math.min(entry.bytes.byteLength, start + Math.max(0, range.length));

          return {
            object: {
              key,
              size: entry.bytes.byteLength,
              etag: `etag-${entry.bytes.byteLength}`,
              contentType: entry.contentType,
              uploaded: entry.uploaded,
            },
            bytes: entry.bytes.slice(start, end),
          };
        }),
      put: (key, body, options) =>
        Effect.sync(() => {
          const copy = body.slice();
          const uploaded = new Date();
          objects.set(key, { bytes: copy, contentType: options?.contentType, uploaded });

          return {
            key,
            size: copy.byteLength,
            etag: `etag-${copy.byteLength}`,
            contentType: options?.contentType,
            uploaded,
          };
        }),
      remove: (keys) =>
        Effect.sync(() => {
          for (const key of keys) {
            objects.delete(key);
          }
        }),
    }),
  );

  return { layer, objects };
};

const runCliProcess = async (args: ReadonlyArray<string>, extraEnv?: Readonly<Record<string, string>>) => {
  const proc = Bun.spawn([process.execPath, CLI_ENTRY, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
  });

  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);

  return { stdout, stderr, exitCode };
};

const buildDistinctJpeg = (tagByte: number): Uint8Array => {
  const base = buildTestJpegWithExif();
  const extended = new Uint8Array(base.byteLength + 16);
  extended.set(base, 0);

  for (let index = 0; index < 16; index += 1) {
    extended[base.byteLength + index] = (tagByte + index) & 0xff;
  }

  return extended;
};

const setupServerForTx = (tx: Tx, baseUrlRef: { current: string }) => {
  const localStorage = makeLocalHttpStorage(baseUrlRef);
  const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

  const base = Layer.mergeAll(
    sharedDeps,
    CompetitionRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
  );

  const services = Layer.mergeAll(UploadsService.layer, ExportsService.layer).pipe(
    Layer.provideMerge(localStorage.layer),
    Layer.provide(base),
    Layer.provideMerge(Db.fromClient(tx)),
  );

  const PullOnlyApi = HttpApi.make("pull-e2e").add(ExportPullApi);

  const PullHandlers = HttpApiBuilder.group(PullOnlyApi, "exportPull", (handlers) =>
    handlers
      .handle("current", () =>
        Effect.gen(function* () {
          const exportsService = yield* ExportsService;
          const caller = yield* ExportCaller;

          return yield* exportsService.current(caller.exportToken);
        }),
      )
      .handle("page", ({ params }) =>
        Effect.gen(function* () {
          const exportsService = yield* ExportsService;
          const caller = yield* ExportCaller;

          return yield* exportsService.page(caller.exportToken, params.page);
        }),
      ),
  ).pipe(Layer.provide(ExportSessionLive));

  const webHandler = HttpRouter.toWebHandler(
    HttpApiBuilder.layer(PullOnlyApi).pipe(
      Layer.provide(PullHandlers),
      Layer.provideMerge(services),
      Layer.provide(HttpServer.layerServices),
    ),
    { disableLogger: true },
  );

  const run = <A, E>(
    f: (
      exportsService: ExportsService["Service"],
      uploads: UploadsService["Service"],
      storage: Storage["Service"],
    ) => Effect.Effect<A, E>,
  ) =>
    Effect.runPromise(
      Effect.gen(function* () {
        const exportsService = yield* ExportsService;
        const uploads = yield* UploadsService;
        const storage = yield* Storage;

        return yield* f(exportsService, uploads, storage);
      }).pipe(Effect.provide(services)),
    );

  return { localStorage, webHandler, run };
};

test("CLI pulls real multi-page export from local HTTP API, resumes cleanly, handles anonymization and revocation", async () => {
  await rolledBack(async (tx) => {
    const baseUrlRef = { current: "" };
    const { localStorage, webHandler, run } = setupServerForTx(tx, baseUrlRef);

    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: async (request) => {
        const url = new URL(request.url);

        if (url.pathname.startsWith("/objects/")) {
          const key = decodeURIComponent(url.pathname.slice("/objects/".length));
          const stored = localStorage.objects.get(key);

          if (stored === undefined) {
            return new Response("Not found", { status: 404 });
          }

          return new Response(stored.bytes.slice(), {
            status: 200,
            headers: {
              "content-type": stored.contentType ?? "application/octet-stream",
            },
          });
        }

        return webHandler.handler(request);
      },
    });

    baseUrlRef.current = `http://127.0.0.1:${server.port}`;
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "blikka-export-e2e-"));

    try {
      const owner = await createUser(tx, "Owner");
      const adaUser = await createUser(tx, "Ada Lovelace");
      const bobUser = await createUser(tx, "Bob Builder");
      const orgId = await createOrganization(tx, owner);

      const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
      const topics = runner(tx, TopicsService, TopicsService.layer);
      const classes = runner(tx, ClassesService, ClassesService.layer);
      const live = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));

      const competition = await competitions.run((s) =>
        s.create(owner, {
          organization_id: orgId,
          name: `E2E Marathon ${crypto.randomUUID().slice(0, 8)}`,
          time_zone: "Europe/Stockholm",
        }),
      );

      await competitions.run((s) =>
        s.update(owner, competition.id, {
          reference_prefix: "STH",
          reference_digits: 4,
        }),
      );

      const topic1 = await topics.run((s) => s.create(owner, competition.id, "Morning Light"));
      const topic2 = await topics.run((s) => s.create(owner, competition.id, "City Pulse"));

      const class24h = await classes.run((s) =>
        s.create(owner, { competition_id: competition.id, name: "24h", first_position: 1, topic_count: 2 }),
      );

      await competitions.run((s) => s.publish(owner, competition.id));

      await competitions.run((s) =>
        s.update(owner, competition.id, {
          opens_at: new Date(Date.now() - 60_000),
          closes_at: new Date(Date.now() + 60 * 60_000),
        }),
      );

      const ada = await live.run((s) =>
        s.register(adaUser, competition.id, {
          first_name: "Ada",
          last_name: "Lovelace",
          class_id: class24h.id,
        }),
      );

      const bob = await live.run((s) =>
        s.register(bobUser, competition.id, {
          first_name: "Bob",
          last_name: "Builder",
          class_id: class24h.id,
        }),
      );

      const jpegAda1 = buildDistinctJpeg(11);
      const jpegAda2 = buildDistinctJpeg(22);
      const jpegBob1 = buildDistinctJpeg(33);
      const jpegBob2 = buildDistinctJpeg(44);

      const uploadPhoto = async (user: typeof adaUser, participantId: string, topicId: string, bytes: Uint8Array) => {
        await run((_exports, uploads, storage) =>
          Effect.gen(function* () {
            const prepared = yield* uploads.prepare(
              { user, guestTokens: [] },
              {
                participant_id: participantId,
                items: [{ topic_id: topicId, content_type: "image/jpeg", byte_size: bytes.byteLength }],
              },
            );

            const photoId = prepared.items[0]!.photo_id;
            yield* storage.put(photoObjectKey(competition.id, participantId, photoId), bytes, {
              contentType: "image/jpeg",
            });
            yield* uploads.commit(
              { user, guestTokens: [] },
              {
                participant_id: participantId,
                items: [{ topic_id: topicId, photo_id: photoId }],
              },
            );
          }),
        );
      };

      await uploadPhoto(adaUser, ada.participant.id, topic1.id, jpegAda1);
      await uploadPhoto(adaUser, ada.participant.id, topic2.id, jpegAda2);
      await uploadPhoto(bobUser, bob.participant.id, topic1.id, jpegBob1);
      await uploadPhoto(bobUser, bob.participant.id, topic2.id, jpegBob2);

      // Create a multi-page export (5 files total across 3 pages of size 2).
      const created = await run((exportsService) =>
        exportsService.create(owner, competition.id, {
          scope: "all",
          layout: "by_participant",
          include_metadata_csv: true,
          page_size: 2,
        }),
      );

      expect(created.export.total_files).toBe(5);
      expect(created.export.page_count).toBe(3);

      const outDir = path.join(tmpDir, "full-export");

      // 1. Dry-run verifies manifest without writing files.
      const dryRun = await runCliProcess([
        "export",
        "pull",
        created.token,
        "--api",
        baseUrlRef.current,
        "--out",
        outDir,
        "--dry-run",
      ]);

      expect(dryRun.exitCode).toBe(0);
      expect(dryRun.stdout).toContain("5 files");
      expect(dryRun.stdout).toContain(`${competition.slug}/24h/STH-0001/01.jpg`);
      expect(dryRun.stdout).toContain(`${competition.slug}/submissions.csv`);
      expect(await fs.stat(outDir).catch(() => null)).toBeNull();

      // 2. Real pull downloads all 5 files across 3 pages.
      const pull1 = await runCliProcess([
        "export",
        "pull",
        created.token,
        "--api",
        baseUrlRef.current,
        "--out",
        outDir,
        "--concurrency",
        "4",
      ]);

      expect(pull1.exitCode).toBe(0);
      expect(pull1.stdout).toContain("5 downloaded");
      expect(pull1.stdout).toContain("0 failed");

      const expectedFiles: ReadonlyArray<readonly [string, Uint8Array]> = [
        [`${competition.slug}/24h/STH-0001/01.jpg`, jpegAda1],
        [`${competition.slug}/24h/STH-0001/02.jpg`, jpegAda2],
        [`${competition.slug}/24h/STH-0002/01.jpg`, jpegBob1],
        [`${competition.slug}/24h/STH-0002/02.jpg`, jpegBob2],
      ];

      for (const [relPath, expectedBytes] of expectedFiles) {
        const diskBytes = new Uint8Array(await fs.readFile(path.join(outDir, relPath)));
        expect(Array.from(diskBytes)).toEqual(Array.from(expectedBytes));
      }

      const csvText = await fs.readFile(path.join(outDir, `${competition.slug}/submissions.csv`), "utf8");
      expect(csvText).toContain("Ada Lovelace");
      expect(csvText).toContain("Bob Builder");
      expect(csvText).toContain(`${competition.slug}/24h/STH-0001/01.jpg`);

      // 3. Re-running skips all 5 already-downloaded files.
      const pull2 = await runCliProcess([
        "export",
        "pull",
        created.token,
        "--api",
        baseUrlRef.current,
        "--out",
        outDir,
      ]);

      expect(pull2.exitCode).toBe(0);
      expect(pull2.stdout).toContain("0 downloaded");
      expect(pull2.stdout).toContain("5 skipped");

      // 4. Delete one file and truncate another; resume downloads only those 2 files.
      await fs.unlink(path.join(outDir, `${competition.slug}/24h/STH-0001/02.jpg`));
      await fs.writeFile(path.join(outDir, `${competition.slug}/24h/STH-0002/01.jpg`), new Uint8Array([1, 2]));

      const pull3 = await runCliProcess([
        "export",
        "pull",
        created.token,
        "--api",
        baseUrlRef.current,
        "--out",
        outDir,
      ]);

      expect(pull3.exitCode).toBe(0);
      expect(pull3.stdout).toContain("2 downloaded");
      expect(pull3.stdout).toContain("3 skipped");

      const restoredBob = new Uint8Array(
        await fs.readFile(path.join(outDir, `${competition.slug}/24h/STH-0002/01.jpg`)),
      );

      expect(Array.from(restoredBob)).toEqual(Array.from(jpegBob1));

      // 5. Anonymized by-topic export omits participant names and emails.
      const anonExport = await run((exportsService) =>
        exportsService.create(owner, competition.id, {
          scope: "all",
          layout: "by_topic",
          anonymize: true,
          include_metadata_csv: true,
        }),
      );

      const anonDir = path.join(tmpDir, "anon-export");

      const anonPull = await runCliProcess([
        "export",
        "pull",
        anonExport.token,
        "--api",
        baseUrlRef.current,
        "--out",
        anonDir,
      ]);

      expect(anonPull.exitCode).toBe(0);
      expect(anonPull.stdout).toContain("5 downloaded");

      const anonPhoto = new Uint8Array(
        await fs.readFile(path.join(anonDir, `${competition.slug}/01/24h/STH-0001.jpg`)),
      );

      expect(Array.from(anonPhoto)).toEqual(Array.from(jpegAda1));
      const anonCsv = await fs.readFile(path.join(anonDir, `${competition.slug}/submissions.csv`), "utf8");
      expect(anonCsv).not.toContain("Ada Lovelace");
      expect(anonCsv).not.toContain(adaUser.email);
      expect(anonCsv).toContain(`${competition.slug}/01/24h/STH-0001.jpg`);

      // 6. Revoking export immediately blocks CLI access.
      await run((exportsService) => exportsService.revoke(owner, created.export.id));

      const afterRevoke = await runCliProcess([
        "export",
        "pull",
        created.token,
        "--api",
        baseUrlRef.current,
        "--out",
        outDir,
      ]);

      expect(afterRevoke.exitCode).toBe(1);
      expect(afterRevoke.stderr).toContain("Export token is invalid or has been revoked");
    } finally {
      await server.stop(true);
      await webHandler.dispose();
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});

test("CLI logs in with real Better Auth email OTP + bearer session, creates/pulls/revokes export, and logs out", async () => {
  await withPool(async (pool) => {
    const db = drizzle({ client: pool });
    const baseUrlRef = { current: "" };
    const localStorage = makeLocalHttpStorage(baseUrlRef);
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "blikka-auth-e2e-"));
    const configDir = path.join(tmpDir, "config");
    const outDir = path.join(tmpDir, "pulled");

    const ownerEmail = `cli-owner-${crypto.randomUUID()}@blikka.test`;
    const adaEmail = `cli-ada-${crypto.randomUUID()}@blikka.test`;
    let ownerId: string | undefined;
    let adaUserId: string | undefined;
    let orgId: string | undefined;
    let competitionId: string | undefined;

    const server = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      fetch: async (request) => {
        const url = new URL(request.url);

        if (url.pathname.startsWith("/objects/")) {
          const key = decodeURIComponent(url.pathname.slice("/objects/".length));
          const stored = localStorage.objects.get(key);

          if (stored === undefined) {
            return new Response("Not found", { status: 404 });
          }

          return new Response(stored.bytes.slice(), {
            status: 200,
            headers: { "content-type": stored.contentType ?? "application/octet-stream" },
          });
        }

        return webHandler.handler(request);
      },
    });

    baseUrlRef.current = `http://127.0.0.1:${server.port}`;

    const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);

    const base = Layer.mergeAll(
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
      ParticipantsService.layer,
    );

    const authLayer = AuthLive(
      {
        secret: Redacted.make("test-secret-for-blikka-cli-e2e-at-least-32-chars"),
        baseURL: baseUrlRef.current,
        websiteURL: "http://localhost:5173",
        google: Option.none(),
      },
      undefined,
    );

    const mediaLayer = MediaService.layer({
      secret: "test-secret",
      baseUrl: baseUrlRef.current || "http://media.test",
    }).pipe(Layer.provide(Layer.mergeAll(localStorage.layer, ImageTransformer.passthrough)));

    const appServices = Layer.mergeAll(LiveService.layer, UploadsService.layer, ExportsService.layer, authLayer).pipe(
      Layer.provideMerge(coreServices),
      Layer.provideMerge(SponsorRepo.layer),
      Layer.provideMerge(base),
      Layer.provideMerge(mediaLayer),
      Layer.provideMerge(Email.memory()),
      Layer.provideMerge(localStorage.layer),
      Layer.provide(Db.fromPool(pool)),
    );

    const FullCliApi = HttpApi.make("cli-e2e")
      .add(UsersApi)
      .add(OrganizationsApi)
      .add(CompetitionsApi)
      .add(ExportsApi)
      .add(ExportPullApi);

    const CliApiHandlers = Layer.mergeAll(
      HttpApiBuilder.group(FullCliApi, "users", (handlers) =>
        handlers.handle("me", () => CurrentUser.useSync((u) => u)),
      ),
      HttpApiBuilder.group(FullCliApi, "organizations", (handlers) =>
        handlers
          .handle("list", ({ query }) =>
            Effect.gen(function* () {
              const s = yield* OrganizationsService;
              const user = yield* CurrentUser;

              return yield* s.list(user, query);
            }),
          )
          .handle("create", ({ payload }) =>
            Effect.gen(function* () {
              const s = yield* OrganizationsService;
              const user = yield* CurrentUser;

              return yield* s.create(user, payload.name);
            }),
          )
          .handle("getBySlug", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* OrganizationsService;
              const user = yield* CurrentUser;

              return yield* s.getBySlug(user, params.slug);
            }),
          )
          .handle("get", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* OrganizationsService;
              const user = yield* CurrentUser;

              return yield* s.get(user, params.id);
            }),
          )
          .handle("update", ({ params, payload }) =>
            Effect.gen(function* () {
              const s = yield* OrganizationsService;
              const user = yield* CurrentUser;

              return yield* s.update(user, params.id, payload.name);
            }),
          )
          .handle("remove", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* OrganizationsService;
              const user = yield* CurrentUser;

              return yield* s.remove(user, params.id);
            }),
          )
          .handle("transferOwnership", () => Effect.die("unused"))
          .handle("prepareAvatar", () => Effect.die("unused"))
          .handle("commitAvatar", () => Effect.die("unused"))
          .handle("removeAvatar", () => Effect.die("unused"))
          .handle("getTerms", () => Effect.die("unused"))
          .handle("saveTerms", () => Effect.die("unused"))
          .handle("clearTerms", () => Effect.die("unused")),
      ),
      HttpApiBuilder.group(FullCliApi, "competitions", (handlers) =>
        handlers
          .handle("list", ({ query }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.list(user, query);
            }),
          )
          .handle("create", ({ payload }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.create(user, payload);
            }),
          )
          .handle("getBySlug", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.getBySlug(user, params.slug);
            }),
          )
          .handle("get", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.get(user, params.id);
            }),
          )
          .handle("overview", () => Effect.die("unused"))
          .handle("update", ({ params, payload }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.update(user, params.id, payload);
            }),
          )
          .handle("publish", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.publish(user, params.id);
            }),
          )
          .handle("unpublish", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.unpublish(user, params.id);
            }),
          )
          .handle("remove", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* CompetitionsService;
              const user = yield* CurrentUser;

              return yield* s.remove(user, params.id);
            }),
          ),
      ),
      HttpApiBuilder.group(FullCliApi, "exports", (handlers) =>
        handlers
          .handle("list", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* ExportsService;
              const user = yield* CurrentUser;

              return yield* s.list(user, params.competition_id);
            }),
          )
          .handle("create", ({ params, payload }) =>
            Effect.gen(function* () {
              const s = yield* ExportsService;
              const user = yield* CurrentUser;

              return yield* s.create(user, params.competition_id, payload);
            }),
          )
          .handle("revoke", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* ExportsService;
              const user = yield* CurrentUser;

              return yield* s.revoke(user, params.id);
            }),
          ),
      ),
      HttpApiBuilder.group(FullCliApi, "exportPull", (handlers) =>
        handlers
          .handle("current", () =>
            Effect.gen(function* () {
              const s = yield* ExportsService;
              const caller = yield* ExportCaller;

              return yield* s.current(caller.exportToken);
            }),
          )
          .handle("page", ({ params }) =>
            Effect.gen(function* () {
              const s = yield* ExportsService;
              const caller = yield* ExportCaller;

              return yield* s.page(caller.exportToken, params.page);
            }),
          ),
      ),
    ).pipe(Layer.provide(Layer.mergeAll(AuthenticatedLive, ExportSessionLive)));

    const AuthRoute = HttpRouter.add(
      "*",
      "/auth/*",
      Effect.gen(function* () {
        const auth = yield* Auth;

        return yield* auth.handleRequest;
      }),
    );

    const webHandler = HttpRouter.toWebHandler(
      Layer.mergeAll(AuthRoute, HttpApiBuilder.layer(FullCliApi).pipe(Layer.provide(CliApiHandlers))).pipe(
        Layer.provideMerge(appServices),
        Layer.provide(HttpServer.layerServices),
      ),
      { disableLogger: true },
    );

    try {
      const [ownerRow] = await db
        .insert(model.user)
        .values({ name: "CLI Organizer", email: ownerEmail, emailVerified: true })
        .returning();

      const [adaRow] = await db
        .insert(model.user)
        .values({ name: "Ada Lovelace", email: adaEmail, emailVerified: true })
        .returning();

      ownerId = ownerRow!.id;
      adaUserId = adaRow!.id;

      const ownerUser = { id: ownerId, email: ownerEmail, name: "CLI Organizer" };
      const adaUser = { id: adaUserId, email: adaEmail, name: "Ada Lovelace" };

      const [orgRow] = await db
        .insert(model.organizations)
        .values({ name: "CLI Test Club", slug: `cli-test-club-${crypto.randomUUID().slice(0, 8)}` })
        .returning();

      orgId = orgRow!.id;

      await db.insert(model.organizationMembers).values({ organizationId: orgId, userId: ownerId, role: "owner" });

      const sampleJpeg = buildDistinctJpeg(77);

      const seeded = await Effect.runPromise(
        Effect.gen(function* () {
          const competitions = yield* CompetitionsService;
          const topics = yield* TopicsService;
          const live = yield* LiveService;
          const uploads = yield* UploadsService;
          const storage = yield* Storage;

          const competition = yield* competitions.create(ownerUser, {
            organization_id: orgId!,
            name: `CLI Auth Event ${crypto.randomUUID().slice(0, 6)}`,
            time_zone: "Europe/Stockholm",
          });

          const topic = yield* topics.create(ownerUser, competition.id, "Golden Hour");

          yield* competitions.publish(ownerUser, competition.id);
          yield* competitions.update(ownerUser, competition.id, {
            opens_at: new Date(Date.now() - 60_000),
            closes_at: new Date(Date.now() + 60 * 60_000),
            reference_digits: 4,
          });

          const reg = yield* live.register(adaUser, competition.id, { first_name: "Ada", last_name: "Lovelace" });

          const prepared = yield* uploads.prepare(
            { user: adaUser, guestTokens: [] },
            {
              participant_id: reg.participant.id,
              items: [{ topic_id: topic.id, content_type: "image/jpeg", byte_size: sampleJpeg.byteLength }],
            },
          );

          const photoId = prepared.items[0]!.photo_id;

          yield* storage.put(photoObjectKey(competition.id, reg.participant.id, photoId), sampleJpeg, {
            contentType: "image/jpeg",
          });

          yield* uploads.commit(
            { user: adaUser, guestTokens: [] },
            { participant_id: reg.participant.id, items: [{ topic_id: topic.id, photo_id: photoId }] },
          );

          return competition;
        }).pipe(Effect.provide(appServices)),
      );

      competitionId = seeded.id;

      // 1. Request a real Better Auth email OTP and read the generated 6-digit code from Postgres.
      const sendRes = await fetch(`${baseUrlRef.current}/auth/email-otp/send-verification-otp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: ownerEmail, type: "sign-in" }),
      });

      const sendBody = await sendRes.text();
      expect({ status: sendRes.status, body: sendBody }).toEqual({ status: 200, body: sendBody });

      const verifications = await db
        .select({ value: model.verification.value })
        .from(model.verification)
        .where(eq(model.verification.identifier, `sign-in-otp-${ownerEmail}`));

      const otpCode = verifications[0]?.value.split(":")[0];
      expect(otpCode).toBeTruthy();

      const cliEnv = { BLIKKA_CONFIG_DIR: configDir };

      // 2. Log in via the CLI using real Better Auth email OTP + signed bearer session.
      const loginRes = await runCliProcess(
        ["login", "--api", baseUrlRef.current, "--email", ownerEmail, "--otp", otpCode!],
        cliEnv,
      );

      expect(loginRes.exitCode).toBe(0);
      expect(loginRes.stdout).toContain(`Signed in as CLI Organizer (${ownerEmail})`);

      // 3. Verify whoami and events commands use the saved signed bearer session.
      const whoamiRes = await runCliProcess(["whoami", "--api", baseUrlRef.current], cliEnv);
      expect(whoamiRes.exitCode).toBe(0);
      expect(whoamiRes.stdout).toContain(`CLI Organizer <${ownerEmail}>`);

      const eventsRes = await runCliProcess(["events", "--api", baseUrlRef.current], cliEnv);
      expect(eventsRes.exitCode).toBe(0);
      expect(eventsRes.stdout).toContain(seeded.slug);

      // 4. Create an export and immediately pull it in one command!
      const createPullRes = await runCliProcess(
        ["export", "create", seeded.slug, "--api", baseUrlRef.current, "--pull", "--out", outDir],
        cliEnv,
      );

      expect(createPullRes.exitCode).toBe(0);
      expect(createPullRes.stdout).toContain("Created export ");
      expect(createPullRes.stdout).toContain("2 downloaded");

      const pulledJpeg = new Uint8Array(await fs.readFile(path.join(outDir, `${seeded.slug}/0001/01.jpg`)));

      expect(Array.from(pulledJpeg)).toEqual(Array.from(sampleJpeg));

      const exportIdMatch = createPullRes.stdout.match(/Created export ([0-9a-f-]{36})/);
      const exportId = exportIdMatch?.[1];
      expect(exportId).toBeTruthy();

      // 5. List and revoke the export via the CLI.
      const listRes = await runCliProcess(["export", "list", seeded.slug, "--api", baseUrlRef.current], cliEnv);
      expect(listRes.exitCode).toBe(0);
      expect(listRes.stdout).toContain(exportId!);

      const revokeRes = await runCliProcess(["export", "revoke", exportId!, "--api", baseUrlRef.current], cliEnv);
      expect(revokeRes.exitCode).toBe(0);
      expect(revokeRes.stdout).toContain(`Revoked export ${exportId!}`);

      // 6. Logout removes credentials and invalidates subsequent commands.
      const logoutRes = await runCliProcess(["logout", "--api", baseUrlRef.current], cliEnv);
      expect(logoutRes.exitCode).toBe(0);
      expect(logoutRes.stdout).toContain("Signed out");

      const afterLogout = await runCliProcess(["whoami", "--api", baseUrlRef.current], cliEnv);
      expect(afterLogout.exitCode).toBe(1);
      expect(afterLogout.stderr).toContain("Not logged in");
    } finally {
      await server.stop(true);
      await webHandler.dispose();
      await fs.rm(tmpDir, { recursive: true, force: true });

      if (competitionId) {
        const participantRows = await db
          .select({ id: model.participants.id })
          .from(model.participants)
          .where(eq(model.participants.competitionId, competitionId));

        const participantIds = participantRows.map((row) => row.id);

        await db.delete(model.exports).where(eq(model.exports.competitionId, competitionId));
        await db.delete(model.validationFindings).where(eq(model.validationFindings.competitionId, competitionId));

        if (participantIds.length > 0) {
          await db.delete(model.submissions).where(inArray(model.submissions.participantId, participantIds));
          await db.delete(model.photos).where(inArray(model.photos.participantId, participantIds));
          await db.delete(model.participants).where(eq(model.participants.competitionId, competitionId));
        }

        await db.delete(model.topics).where(eq(model.topics.competitionId, competitionId));
        await db.delete(model.competitions).where(eq(model.competitions.id, competitionId));
      }

      if (orgId) {
        await db.delete(model.organizationMembers).where(eq(model.organizationMembers.organizationId, orgId));
        await db.delete(model.organizations).where(eq(model.organizations.id, orgId));
      }

      await db.delete(model.verification).where(eq(model.verification.identifier, `sign-in-otp-${ownerEmail}`));
      await db.delete(model.otpSends).where(eq(model.otpSends.email, ownerEmail));

      const userIds = [ownerId, adaUserId].filter((id): id is string => id !== undefined);

      if (userIds.length > 0) {
        await db.delete(model.user).where(inArray(model.user.id, userIds));
      }
    }
  });
});
