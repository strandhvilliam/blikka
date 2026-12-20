import { is, TransactionRollbackError } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Pool } from "pg";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import type { User } from "../contract.ts";
import { Email } from "../email/Email.ts";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { MediaService } from "../media/service.ts";
import { ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { PermissionsService } from "../permissions/service.ts";
import { SponsorRepo } from "../sponsors/SponsorRepo.ts";
import { Storage } from "../storage/Storage.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { ValidationsService } from "../validations/service.ts";
import { Db, type Tx } from "./Db.ts";
import * as model from "./model.ts";

export type { Tx };

const CONNECTION_STRING = "postgres://postgres:postgres@localhost:5433/blikka";

const pool = new Pool({
  connectionString: CONNECTION_STRING,
  max: 1,
  allowExitOnIdle: true,
});

const db = drizzle({ client: pool });

export const withPool = async <A>(body: (pool: Pool) => Promise<A>): Promise<A> => {
  const testPool = new Pool({
    connectionString: CONNECTION_STRING,
    max: 5,
    allowExitOnIdle: true,
  });

  try {
    return await body(testPool);
  } finally {
    await testPool.end();
  }
};

export const rolledBack = (body: (tx: Tx) => Promise<void>) =>
  db
    .transaction(async (tx) => {
      await body(tx);
      tx.rollback();
    })
    .catch((error) => {
      if (!is(error, TransactionRollbackError)) {
        throw error;
      }
    });

type BaseServices =
  | Db
  | Email
  | Storage
  | MediaService
  | PermissionsService
  | CompetitionRepo
  | TopicRepo
  | ParticipantRepo
  | ProgressService
  | SponsorRepo
  | ValidationsService;

const sharedDeps = Layer.mergeAll(PermissionsService.layer, TopicRepo.layer);
const testStorage = Storage.memory();

const testMedia = MediaService.layer({
  secret: "test-secret",
  baseUrl: "http://media.test",
}).pipe(Layer.provide(Layer.mergeAll(testStorage, ImageTransformer.passthrough)));

const baseServices = Layer.mergeAll(
  Email.memory(),
  testStorage,
  testMedia,
  sharedDeps,
  CompetitionRepo.layer,
  ParticipantRepo.layer,
  ProgressService.layer,
  SponsorRepo.layer.pipe(Layer.provide(testMedia)),
  ValidationsService.layer.pipe(Layer.provide(sharedDeps)),
);

export const runner = <I, S>(tx: Tx, service: Context.Service<I, S>, layer: Layer.Layer<I, never, BaseServices>) => {
  const provided = layer.pipe(Layer.provide(baseServices), Layer.provide(Db.fromClient(tx)));

  const run = <A, E>(f: (s: S) => Effect.Effect<A, E>) =>
    Effect.runPromise(Effect.flatMap(service, f).pipe(Effect.provide(provided)));

  const fails = <A, E extends Record<"_tag", string>>(f: (s: S) => Effect.Effect<A, E>) =>
    run((s) => Effect.flip(f(s))).then((error) => error._tag);

  return { run, fails };
};

export const createUser = async (tx: Tx, name: string, emailVerified = true): Promise<User> => {
  const email = `${name}-${crypto.randomUUID()}@blikka.test`;
  const [row] = await tx.insert(model.user).values({ name, email, emailVerified }).returning();

  return { id: row!.id, email, name };
};

export const createOrganization = async (tx: Tx, owner: User, name = "Photo Club") => {
  const [organization] = await tx
    .insert(model.organizations)
    .values({ name, slug: `org-${crypto.randomUUID()}` })
    .returning();

  await tx
    .insert(model.organizationMembers)
    .values({ organizationId: organization!.id, userId: owner.id, role: "owner" });

  return organization!.id;
};
