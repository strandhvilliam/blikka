import { expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import { Auth, AuthLive } from "../auth/Auth.ts";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { LiveService } from "../live/service.ts";
import { OrganizationNotFound } from "../organizations/schemas.ts";
import { ParticipantRepo } from "../participants/ParticipantRepo.ts";
import { ProgressService } from "../participants/ProgressService.ts";
import { ParticipantsService } from "../participants/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { RoundEnrollment } from "../rounds/RoundEnrollment.ts";
import { RoundsService } from "../rounds/service.ts";
import { TopicRepo } from "../topics/TopicRepo.ts";
import { Db } from "./Db.ts";
import * as model from "./model.ts";
import { rolledBack, type Tx, withPool } from "./testDb.ts";

const insertOrganization = Effect.fn("Db.test.insertOrganization")(function* (name: string) {
  const database = yield* Db;

  yield* database.query((db) => db.insert(model.organizations).values({ name }));
});

const named = (tx: Tx, name: string) => tx.select().from(model.organizations).where(eq(model.organizations.name, name));

test("a transaction body that succeeds commits its writes", () =>
  rolledBack(async (tx) => {
    const name = crypto.randomUUID();

    await Effect.runPromise(
      Db.use((database) => database.transaction(insertOrganization(name))).pipe(Effect.provide(Db.fromClient(tx))),
    );

    expect(await named(tx, name)).toHaveLength(1);
  }));

test("a transaction body that fails rolls its writes back and fails with the same error", () =>
  rolledBack(async (tx) => {
    const name = crypto.randomUUID();

    const error = await Effect.runPromise(
      Effect.flip(
        Db.use((database) =>
          database.transaction(
            Effect.gen(function* () {
              yield* insertOrganization(name);

              return yield* new OrganizationNotFound();
            }),
          ),
        ).pipe(Effect.provide(Db.fromClient(tx))),
      ),
    );

    expect(error._tag).toBe("OrganizationNotFound");
    expect(await named(tx, name)).toHaveLength(0);
  }));

test("nested db calls inside a transaction share the active transaction and roll back together", () =>
  rolledBack(async (tx) => {
    const outer = crypto.randomUUID();
    const inner = crypto.randomUUID();

    const error = await Effect.runPromise(
      Effect.flip(
        Effect.gen(function* () {
          const database = yield* Db;

          return yield* database.transaction(
            Effect.gen(function* () {
              yield* database.query((db) => db.insert(model.organizations).values({ name: outer }));

              yield* database.transaction(
                database.query((db) => db.insert(model.organizations).values({ name: inner })),
              );

              return yield* new OrganizationNotFound();
            }),
          );
        }).pipe(Effect.provide(Db.fromClient(tx))),
      ),
    );

    expect(error._tag).toBe("OrganizationNotFound");
    expect(await named(tx, outer)).toHaveLength(0);
    expect(await named(tx, inner)).toHaveLength(0);
  }));

test("a caught inner transaction rolls back to its savepoint without aborting the outer transaction", () =>
  rolledBack(async (tx) => {
    const outer = crypto.randomUUID();
    const inner = crypto.randomUUID();

    await Effect.runPromise(
      Effect.gen(function* () {
        const database = yield* Db;

        yield* database.transaction(
          Effect.gen(function* () {
            yield* database.query((db) => db.insert(model.organizations).values({ name: outer }));

            yield* database
              .transaction(
                Effect.gen(function* () {
                  yield* database.query((db) => db.insert(model.organizations).values({ name: inner }));

                  return yield* new OrganizationNotFound();
                }),
              )
              .pipe(Effect.catchTag("OrganizationNotFound", () => Effect.void));
          }),
        );
      }).pipe(Effect.provide(Db.fromClient(tx))),
    );

    expect(await named(tx, outer)).toHaveLength(1);
    expect(await named(tx, inner)).toHaveLength(0);
  }));

test("interrupting a pool-backed transaction rolls its writes back cleanly", () =>
  withPool(async (pool) => {
    const name = crypto.randomUUID();
    const client = drizzle({ client: pool });

    try {
      await Effect.runPromise(
        Effect.gen(function* () {
          const database = yield* Db;
          const inserted = yield* Deferred.make<void>();

          const fiber = yield* Effect.forkChild(
            database
              .transaction(
                Effect.gen(function* () {
                  yield* database.query((db) => db.insert(model.organizations).values({ name }));
                  yield* Deferred.succeed(inserted, undefined);
                  yield* Effect.never;
                }),
              )
              .pipe(Effect.onError((cause) => Deferred.failCause(inserted, cause))),
          );

          yield* Deferred.await(inserted);
          yield* Fiber.interrupt(fiber);
        }).pipe(Effect.provide(Db.fromPool(pool))),
      );

      const rows = await client.select().from(model.organizations).where(eq(model.organizations.name, name));

      expect(rows).toHaveLength(0);
    } finally {
      await client.delete(model.organizations).where(eq(model.organizations.name, name));
    }
  }));

test("AuthLive builds without touching the database pool eagerly", async () => {
  let poolLookups = 0;

  const baseServices = Layer.mergeAll(
    PermissionsService.layer,
    CompetitionRepo.layer,
    TopicRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    RoundEnrollment.layer,
  );

  const SpyDb = Layer.effect(
    Db,
    Effect.gen(function* () {
      const base = yield* Db;

      return Db.of({
        ...base,
        pool: Effect.sync(() => {
          poolLookups++;

          throw new Error("pool should not be acquired during AuthLive build");
        }),
      });
    }),
  ).pipe(Layer.provide(Db.fromClient(drizzle.mock())));

  const layer = AuthLive(
    {
      secret: Redacted.make("s".repeat(32)),
      baseURL: "https://api.blikka.test",
      websiteURL: "https://blikka.test",
      google: Option.none(),
    },
    undefined,
  ).pipe(Layer.provide(ParticipantsService.layer), Layer.provide(baseServices), Layer.provide(SpyDb));

  const origins = await Effect.runPromise(
    Effect.flatMap(Auth, (auth) => Effect.succeed(auth.trustedOrigins)).pipe(Effect.provide(layer)),
  );

  expect(origins).toEqual(["https://blikka.test"]);
  expect(poolLookups).toBe(0);
});

const concurrentServices = (pool: Parameters<typeof Db.fromPool>[0]) => {
  const baseServices = Layer.mergeAll(
    PermissionsService.layer,
    CompetitionRepo.layer,
    TopicRepo.layer,
    ParticipantRepo.layer,
    ProgressService.layer,
    RoundEnrollment.layer,
  );

  return Layer.mergeAll(LiveService.layer, RoundsService.layer).pipe(
    Layer.provideMerge(ParticipantsService.layer),
    Layer.provide(baseServices),
    Layer.provideMerge(Db.fromPool(pool)),
  );
};

test("concurrent topic submissions from the same participant do not deadlock and record accurate progress", () =>
  withPool(async (pool) => {
    const client = drizzle({ client: pool });
    const services = concurrentServices(pool);
    const suffix = crypto.randomUUID();
    const now = new Date();
    const opensAt = new Date(now.getTime() - 60_000);
    const closesAt = new Date(now.getTime() + 3_600_000);

    const [org] = await client
      .insert(model.organizations)
      .values({ name: `org-${suffix}` })
      .returning();

    const [comp] = await client
      .insert(model.competitions)
      .values({
        organizationId: org!.id,
        name: `comp-${suffix}`,
        slug: `comp-${suffix}`,
        publishedAt: opensAt,
        opensAt,
        closesAt,
      })
      .returning();

    const [topicA, topicB] = await client
      .insert(model.topics)
      .values([
        { competitionId: comp!.id, name: "Topic 1", position: 1 },
        { competitionId: comp!.id, name: "Topic 2", position: 2 },
      ])
      .returning();

    try {
      const registered = await Effect.runPromise(
        LiveService.use((live) =>
          live.register(null, comp!.id, {
            first_name: "Ada",
            last_name: "Lovelace",
            email: `ada-${suffix}@blikka.test`,
          }),
        ).pipe(Effect.provide(services)),
      );

      const caller = { user: null, guestTokens: [registered.guest_token!] };

      const [subA, subB] = await Promise.all([
        Effect.runPromise(
          LiveService.use((live) => live.submit(caller, registered.participant.id, topicA!.id)).pipe(
            Effect.provide(services),
          ),
        ),
        Effect.runPromise(
          LiveService.use((live) => live.submit(caller, registered.participant.id, topicB!.id)).pipe(
            Effect.provide(services),
          ),
        ),
      ]);

      expect(subA.topic_id).toBe(topicA!.id);
      expect(subB.topic_id).toBe(topicB!.id);

      const [participantRow] = await client
        .select({ submissionCount: model.participants.submissionCount })
        .from(model.participants)
        .where(eq(model.participants.id, registered.participant.id));

      expect(participantRow?.submissionCount).toBe(2);
    } finally {
      await client.delete(model.submissions).where(eq(model.submissions.topicId, topicA!.id));
      await client.delete(model.submissions).where(eq(model.submissions.topicId, topicB!.id));
      await client.delete(model.participants).where(eq(model.participants.competitionId, comp!.id));
      await client.delete(model.topics).where(eq(model.topics.competitionId, comp!.id));
      await client.delete(model.competitions).where(eq(model.competitions.id, comp!.id));
      await client.delete(model.organizations).where(eq(model.organizations.id, org!.id));
    }
  }));

test("opening a participant-voted round concurrently with a registration enrolls the new participant", () =>
  withPool(async (pool) => {
    const client = drizzle({ client: pool });
    const services = concurrentServices(pool);
    const suffix = crypto.randomUUID();
    const now = new Date();
    const opensAt = new Date(now.getTime() - 60_000);
    const closesAt = new Date(now.getTime() + 3_600_000);

    const [ownerRow] = await client
      .insert(model.user)
      .values({ name: "Owner", email: `owner-${suffix}@blikka.test`, emailVerified: true })
      .returning();

    const owner = { id: ownerRow!.id, name: ownerRow!.name, email: ownerRow!.email };

    const [org] = await client
      .insert(model.organizations)
      .values({ name: `org-${suffix}` })
      .returning();

    await client.insert(model.organizationMembers).values({ organizationId: org!.id, userId: owner.id, role: "owner" });

    const [comp] = await client
      .insert(model.competitions)
      .values({
        organizationId: org!.id,
        name: `comp-${suffix}`,
        slug: `comp-${suffix}`,
        publishedAt: opensAt,
        opensAt,
        closesAt,
      })
      .returning();

    const [topic] = await client
      .insert(model.topics)
      .values({ competitionId: comp!.id, name: "Topic 1", position: 1 })
      .returning();

    const [seedParticipant] = await client
      .insert(model.participants)
      .values({
        competitionId: comp!.id,
        firstName: "First",
        lastName: "Entry",
        email: `first-${suffix}@blikka.test`,
        reference: 1,
        registeredAt: opensAt,
        termsAcceptedAt: opensAt,
      })
      .returning();

    await client.insert(model.submissions).values({ participantId: seedParticipant!.id, topicId: topic!.id });

    const [round] = await client
      .insert(model.judgingRounds)
      .values({
        competitionId: comp!.id,
        name: "People's Choice",
        method: "pick",
        maxVotes: 3,
        voters: "participants",
      })
      .returning();

    try {
      const [, registered] = await Promise.all([
        Effect.runPromise(
          RoundsService.use((rounds) => rounds.open(owner, round!.id, null)).pipe(Effect.provide(services)),
        ),
        Effect.runPromise(
          LiveService.use((live) =>
            live.register(null, comp!.id, {
              first_name: "Late",
              last_name: "Joiner",
              email: `late-${suffix}@blikka.test`,
            }),
          ).pipe(Effect.provide(services)),
        ),
      ]);

      const voterRows = await client
        .select({ id: model.judgingVoters.id })
        .from(model.judgingVoters)
        .where(
          and(
            eq(model.judgingVoters.roundId, round!.id),
            eq(model.judgingVoters.participantId, registered.participant.id),
          ),
        );

      expect(voterRows).toHaveLength(1);
    } finally {
      await client.delete(model.judgingVoters).where(eq(model.judgingVoters.roundId, round!.id));
      await client.delete(model.judgingEntries).where(eq(model.judgingEntries.roundId, round!.id));
      await client.delete(model.judgingRounds).where(eq(model.judgingRounds.id, round!.id));
      await client.delete(model.submissions).where(eq(model.submissions.topicId, topic!.id));
      await client.delete(model.participants).where(eq(model.participants.competitionId, comp!.id));
      await client.delete(model.topics).where(eq(model.topics.competitionId, comp!.id));
      await client.delete(model.competitions).where(eq(model.competitions.id, comp!.id));
      await client.delete(model.organizationMembers).where(eq(model.organizationMembers.organizationId, org!.id));
      await client.delete(model.organizations).where(eq(model.organizations.id, org!.id));
      await client.delete(model.user).where(eq(model.user.id, owner.id));
    }
  }));
