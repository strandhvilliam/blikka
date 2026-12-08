import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as Layer from "effect/Layer";
import * as model from "../db/model.ts";
import { CompetitionsService } from "../competitions/service.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { LiveService } from "../live/service.ts";
import { ParticipantsService } from "../participants/service.ts";
import { TopicsService } from "./service.ts";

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

  const s = runner(tx, TopicsService, TopicsService.layer);

  const add = async (...names: string[]) => {
    const added = [];

    for (const name of names) {
      added.push(await s.run((t) => t.create(owner, competitionId, name)));
    }

    return added;
  };

  const names = () =>
    s
      .run((t) => t.list(owner, { competition_id: competitionId }))
      .then((list) => list.items.map((t) => `${t.position}:${t.name}`));

  return { ...s, competitions, owner, competitionId, add, names };
};

test("topics are added at the end and listed in order", () =>
  rolledBack(async (tx) => {
    const { add, names } = await setup(tx);
    await add("Light", "Shadow", "Water");
    expect(await names()).toEqual(["1:Light", "2:Shadow", "3:Water"]);
  }));

test("moving a topic shifts the ones between, and a position past the end means last", () =>
  rolledBack(async (tx) => {
    const { run, add, names, owner } = await setup(tx);
    const [light, , , wind] = await add("Light", "Shadow", "Water", "Wind");
    await run((t) => t.update(owner, wind!.id, { position: 1 }));
    expect(await names()).toEqual(["1:Wind", "2:Light", "3:Shadow", "4:Water"]);
    await run((t) => t.update(owner, light!.id, { position: 99, name: "Daylight" }));
    expect(await names()).toEqual(["1:Wind", "2:Shadow", "3:Water", "4:Daylight"]);
  }));

test("deleting a topic closes the gap", () =>
  rolledBack(async (tx) => {
    const { run, add, names, owner } = await setup(tx);
    const [, shadow] = await add("Light", "Shadow", "Water");
    await run((t) => t.remove(owner, shadow!.id));
    expect(await names()).toEqual(["1:Light", "2:Water"]);
  }));

test("a published competition keeps its last topic; a draft doesn't have to", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, add, names, owner, competitionId } = await setup(tx);
    const [open] = await add("Open");
    await competitions.run((c) => c.publish(owner, competitionId));
    expect(await fails((t) => t.remove(owner, open!.id))).toBe("LastTopic");
    await competitions.run((c) => c.unpublish(owner, competitionId));
    await run((t) => t.remove(owner, open!.id));
    expect(await names()).toEqual([]);
  }));

test("outsiders see no topics and can't touch them", () =>
  rolledBack(async (tx) => {
    const { run, fails, add, competitionId } = await setup(tx);
    const [open] = await add("Open");
    const stranger = await createUser(tx, "Stranger");
    expect((await run((t) => t.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    expect(await fails((t) => t.create(stranger, competitionId, "Mine"))).toBe("CompetitionNotFound");
    expect(await fails((t) => t.update(stranger, open!.id, { name: "Mine" }))).toBe("TopicNotFound");
    expect(await fails((t) => t.remove(stranger, open!.id))).toBe("TopicNotFound");
  }));

test("once the event opens, topics are fixed except their times; a topic with submissions stays undeletable", () =>
  rolledBack(async (tx) => {
    const { run, fails, add, names, competitions, owner, competitionId } = await setup(tx);
    const [light, shadow] = await add("Light", "Shadow");
    await competitions.run((c) => c.publish(owner, competitionId));
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));
    const registering = runner(tx, LiveService, LiveService.layer.pipe(Layer.provide(ParticipantsService.layer)));

    const ada = await registering.run((e) =>
      e.register(null, competitionId, { first_name: "Ada", last_name: "Test", email: "ada@example.com" }),
    );

    await registering.run((e) =>
      e.submit({ user: null, guestTokens: [ada.guest_token!] }, ada.participant.id, light!.id),
    );

    expect(await fails((t) => t.create(owner, competitionId, "Water"))).toBe("CompetitionOpen");
    expect(await fails((t) => t.update(owner, shadow!.id, { name: "Dark" }))).toBe("CompetitionOpen");
    expect(await fails((t) => t.update(owner, shadow!.id, { position: 1 }))).toBe("CompetitionOpen");
    expect(await fails((t) => t.remove(owner, shadow!.id))).toBe("CompetitionOpen");

    const closesAt = new Date(Date.now() + 60_000);
    expect(await run((t) => t.update(owner, shadow!.id, { name: "Shadow", closes_at: closesAt }))).toMatchObject({
      closes_at: closesAt,
    });

    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() + 60_000) }));
    expect(await fails((t) => t.remove(owner, light!.id))).toBe("TopicHasSubmissions");
    await run((t) => t.update(owner, shadow!.id, { position: 1 }));
    expect(await names()).toEqual(["1:Shadow", "2:Light"]);
  }));

test("a topic can't be deleted while a class's range reaches past what would be left", () =>
  rolledBack(async (tx) => {
    const { run, fails, add, names, owner, competitionId } = await setup(tx);
    const [light, , water] = await add("Light", "Shadow", "Water");

    const [youth] = await tx
      .insert(model.classes)
      .values({ competitionId, name: "Youth", firstPosition: 2, topicCount: 2 })
      .returning();

    expect(await fails((t) => t.remove(owner, water!.id))).toBe("TopicInClassRange");
    expect(await fails((t) => t.remove(owner, light!.id))).toBe("TopicInClassRange");
    await tx.update(model.classes).set({ topicCount: 1 }).where(eq(model.classes.id, youth!.id));
    await run((t) => t.remove(owner, light!.id));
    expect(await names()).toEqual(["1:Shadow", "2:Water"]);
  }));
