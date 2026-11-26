import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as Schema from "effect/Schema";
import { ReferenceDigits, ReferencePrefix } from "../competitions/schemas.ts";
import { CompetitionsService } from "../competitions/service.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { LiveService } from "../live/service.ts";
import { SubmissionsService } from "../submissions/service.ts";
import { ParticipantsService } from "./service.ts";

const setup = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const organizationId = await createOrganization(tx, owner);
  const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);

  const { id: competitionId } = await competitions.run((c) =>
    c.create(owner, {
      organization_id: organizationId,
      name: `Marathon ${crypto.randomUUID()}`,
      time_zone: "Europe/Stockholm",
    }),
  );

  await tx.insert(model.topics).values({ competitionId, name: "Open", position: 1 });

  await competitions.run((c) => c.update(owner, competitionId, { published: true }));
  const registering = runner(tx, LiveService, LiveService.layer);

  return { ...runner(tx, ParticipantsService, ParticipantsService.layer), registering, owner, competitionId };
};

test("organizers list their competitions' participants; outsiders get none", () =>
  rolledBack(async (tx) => {
    const { run, registering, owner, competitionId } = await setup(tx);
    await registering.run((e) => e.register(null, competitionId, { name: "Ada", email: "ada@example.com" }));
    const [participant] = await run((p) => p.list(owner, competitionId));
    expect(participant).toMatchObject({ name: "Ada", signed_in: false });
    const stranger = await createUser(tx, "Stranger");
    expect(await run((p) => p.list(stranger, competitionId))).toEqual([]);
    const [row] = await tx.select().from(model.participants).where(eq(model.participants.competitionId, competitionId));
    expect(row!.guestTokenHash).toHaveLength(64);
    expect(participant).not.toHaveProperty("guestTokenHash");
  }));

test("organizers see what each participant submitted, and a deleted participant is gone for everyone until they register again", () =>
  rolledBack(async (tx) => {
    const { run, fails, registering, owner, competitionId } = await setup(tx);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
    const submissions = runner(tx, SubmissionsService, SubmissionsService.layer);
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));

    const ada = await registering.run((e) =>
      e.register(null, competitionId, { name: "Ada", email: "ada@example.com" }),
    );

    const asAda = { user: null, guestToken: ada.guest_token };
    const [topic] = await registering.run((e) => e.listTopics(asAda, ada.participant.id));

    expect(await run((p) => p.list(owner, competitionId))).toMatchObject([
      { name: "Ada", submissions: 0, topics: ["open"], open_until: null, last_submitted_at: null },
    ]);

    const submission = await registering.run((e) => e.submit(asAda, ada.participant.id, topic!.id));

    expect(await run((p) => p.get(owner, ada.participant.id))).toMatchObject({
      name: "Ada",
      submissions: 1,
      topics: ["done"],
      last_submitted_at: submission.created_at,
    });
    expect(await submissions.run((s) => s.list(owner, ada.participant.id))).toMatchObject([{ topic_id: topic!.id }]);

    const stranger = await createUser(tx, "Stranger");
    expect(await fails((p) => p.get(stranger, ada.participant.id))).toBe("ParticipantNotFound");
    expect(await fails((p) => p.remove(stranger, ada.participant.id))).toBe("ParticipantNotFound");
    expect(await submissions.run((s) => s.list(stranger, ada.participant.id))).toEqual([]);

    await run((p) => p.remove(owner, ada.participant.id));
    expect(await run((p) => p.list(owner, competitionId))).toEqual([]);
    expect(await fails((p) => p.get(owner, ada.participant.id))).toBe("ParticipantNotFound");
    expect(await submissions.run((s) => s.list(owner, ada.participant.id))).toEqual([]);
    expect(await registering.fails((e) => e.requireParticipantOwner(asAda, ada.participant.id))).toBe(
      "ParticipantNotFound",
    );

    const again = await registering.run((e) =>
      e.register(null, competitionId, { name: "Ada", email: "ada@example.com" }),
    );

    expect(again.participant.id).not.toBe(ada.participant.id);
    expect(await run((p) => p.get(owner, again.participant.id))).toMatchObject({ submissions: 0 });
  }));

test("a signed-in user whose participant was deleted gets a new one, and signing in claims nothing deleted", () =>
  rolledBack(async (tx) => {
    const { run, registering, owner, competitionId } = await setup(tx);
    const user = await createUser(tx, "Grace");
    const first = await registering.run((e) => e.register(user, competitionId, {}));
    await run((p) => p.remove(owner, first.participant.id));
    const second = await registering.run((e) => e.register(user, competitionId, {}));
    expect(second.participant.id).not.toBe(first.participant.id);

    const guest = await registering.run((e) =>
      e.register(null, competitionId, { name: "Ada", email: "ada@example.com" }),
    );

    await run((p) => p.remove(owner, guest.participant.id));
    const ada = await createUser(tx, "Ada");
    await tx.update(model.user).set({ email: "ada@example.com" }).where(eq(model.user.id, ada.id));
    await run((p) => p.claimGuestParticipants(ada.id));
    const [row] = await tx.select().from(model.participants).where(eq(model.participants.id, guest.participant.id));
    expect(row!.userId).toBeNull();
  }));

test("an organizer changes a participant's number; a live participant's number is taken, a removed one's is free", () =>
  rolledBack(async (tx) => {
    const { run, fails, registering, owner, competitionId } = await setup(tx);

    const register = (name: string) =>
      registering
        .run((e) => e.register(null, competitionId, { name, email: `${name}@example.com` }))
        .then((registered) => registered.participant);

    const [ada, bo, cy] = [await register("ada"), await register("bo"), await register("cy")];

    expect(await run((p) => p.update(owner, ada.id, { reference: 500 }))).toMatchObject({ reference: 500 });
    expect(await run((p) => p.update(owner, ada.id, { reference: 500 }))).toMatchObject({ reference: 500 });
    expect(await fails((p) => p.update(owner, bo.id, { reference: 500 }))).toBe("ReferenceTaken");

    await run((p) => p.remove(owner, cy.id));
    expect(await run((p) => p.update(owner, bo.id, { reference: cy.reference }))).toMatchObject({ reference: 3 });

    expect((await register("dee")).reference).toBe(501);

    const stranger = await createUser(tx, "Stranger");
    expect(await fails((p) => p.update(stranger, ada.id, { reference: 7 }))).toBe("ParticipantNotFound");
  }));

test("an event's number prefix (1 to 5 capital letters) and padding (3, 4 or 5 digits) are set with the event", () =>
  rolledBack(async (tx) => {
    const { owner, competitionId } = await setup(tx);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);

    const prefix = (reference_prefix: string | null) =>
      competitions.run((c) => c.update(owner, competitionId, { reference_prefix }));

    expect(await prefix("SW")).toMatchObject({ reference_prefix: "SW" });
    expect(await prefix(null)).toMatchObject({ reference_prefix: null });
    expect(await competitions.run((c) => c.update(owner, competitionId, { reference_digits: 4 }))).toMatchObject({
      reference_digits: 4,
    });
    expect(Schema.decodeUnknownOption(ReferencePrefix)("sw")._tag).toBe("None");
    expect(Schema.decodeUnknownOption(ReferencePrefix)("SWEDEN")._tag).toBe("None");
    expect(Schema.decodeUnknownOption(ReferenceDigits)(6)._tag).toBe("None");
  }));

test("an organizer adds someone in advance: not registered yet, the next number unless given, and a draft can still be unpublished", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId } = await setup(tx);
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);

    const add = (name: string, reference?: number) => ({
      competition_id: competitionId,
      name,
      email: `${name}@x.test`,
      reference,
    });

    const ada = await run((p) => p.create(owner, add("ada")));
    expect(ada).toMatchObject({ name: "ada", reference: 1, registered_at: null, signed_in: false });
    expect(await run((p) => p.create(owner, add("bo", 40)))).toMatchObject({ reference: 40 });
    expect(await fails((p) => p.create(owner, add("ada")))).toBe("AlreadyRegistered");
    expect(await fails((p) => p.create(owner, add("cy", 40)))).toBe("ReferenceTaken");

    const stranger = await createUser(tx, "Stranger");
    expect(await fails((p) => p.create(stranger, add("eve")))).toBe("CompetitionNotFound");

    expect(await competitions.run((c) => c.update(owner, competitionId, { published: false }))).toMatchObject({
      published_at: null,
    });

    await competitions.run((c) => c.update(owner, competitionId, { reference_mode: "typed" }));
    expect(await fails((p) => p.create(owner, add("dee")))).toBe("ReferenceRequired");
    expect(await run((p) => p.create(owner, add("dee", 7)))).toMatchObject({ reference: 7 });
  }));
