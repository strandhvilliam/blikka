import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { CompetitionsService } from "../competitions/service.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { ClassesService } from "./service.ts";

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

  await tx
    .insert(model.topics)
    .values(["Light", "Shadow", "Water", "Wind"].map((name, index) => ({ competitionId, name, position: index + 1 })));

  const range = (first_position: number, topic_count: number) => ({
    competition_id: competitionId,
    name: "Youth",
    first_position,
    topic_count,
  });

  return { ...runner(tx, ClassesService, ClassesService.layer), owner, competitionId, range };
};

test("a class covers a range of the event's topics, and the range must fit them", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId, range } = await setup(tx);
    const youth = await run((c) => c.create(owner, range(1, 2)));
    await run((c) => c.create(owner, { ...range(2, 3), name: "Adult", description: "  18 and over " }));
    expect((await run((c) => c.list(owner, { competition_id: competitionId }))).items).toMatchObject([
      { id: youth.id, name: "Youth", description: "", first_position: 1, topic_count: 2, participants: 0 },
      { name: "Adult", first_position: 2, topic_count: 3 },
    ]);
    expect(await fails((c) => c.create(owner, range(3, 3)))).toBe("ClassRangeInvalid");
    expect(await fails((c) => c.update(owner, youth.id, { first_position: 4 }))).toBe("ClassRangeInvalid");
    expect(await run((c) => c.update(owner, youth.id, { first_position: 3, name: "Kids" }))).toMatchObject({
      name: "Kids",
      first_position: 3,
      topic_count: 2,
    });
  }));

test("a class with live participants can't be deleted; once they're gone it can", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId, range } = await setup(tx);
    const youth = await run((c) => c.create(owner, range(1, 4)));

    await tx.insert(model.participants).values({
      competitionId,
      classId: youth.id,
      firstName: "Ada",
      lastName: "Test",
      email: "ada@example.com",
      reference: 1,
    });

    expect(await fails((c) => c.remove(owner, youth.id))).toBe("ClassHasParticipants");
    await tx.update(model.participants).set({ deletedAt: new Date() }).where(eq(model.participants.classId, youth.id));
    await run((c) => c.remove(owner, youth.id));
    expect((await run((c) => c.list(owner, { competition_id: competitionId }))).items).toEqual([]);
    expect(await fails((c) => c.update(owner, youth.id, { name: "Gone" }))).toBe("ClassNotFound");
  }));

test("once the event opens, classes are fixed", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId, range } = await setup(tx);
    const youth = await run((c) => c.create(owner, range(1, 2)));
    const competitions = runner(tx, CompetitionsService, CompetitionsService.layer);
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));
    expect(await fails((c) => c.create(owner, range(1, 1)))).toBe("CompetitionOpen");
    expect(await fails((c) => c.update(owner, youth.id, { name: "Kids" }))).toBe("CompetitionOpen");
    expect(await fails((c) => c.remove(owner, youth.id))).toBe("CompetitionOpen");
  }));

test("someone outside the organization sees no classes and can't write them", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId, range } = await setup(tx);
    const youth = await run((c) => c.create(owner, range(1, 1)));
    const stranger = await createUser(tx, "Stranger");
    const loaded = await run((c) => c.get(owner, youth.id));
    expect(loaded).toMatchObject({ id: youth.id, name: "Youth" });
    expect(loaded.created_at).toBeInstanceOf(Date);
    expect(loaded.updated_at).toBeInstanceOf(Date);
    expect(await fails((c) => c.get(stranger, youth.id))).toBe("ClassNotFound");
    expect((await run((c) => c.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    expect(await fails((c) => c.create(stranger, range(1, 1)))).toBe("CompetitionNotFound");
    expect(await fails((c) => c.remove(stranger, youth.id))).toBe("ClassNotFound");
  }));
