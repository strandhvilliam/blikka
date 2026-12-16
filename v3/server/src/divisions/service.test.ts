import { expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { CompetitionsService } from "../competitions/service.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { DivisionsService } from "./service.ts";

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

  const named = (name: string, icon: "camera" | "smartphone" = "camera") => ({
    competition_id: competitionId,
    name,
    icon,
  });

  return { ...runner(tx, DivisionsService, DivisionsService.layer), competitions, owner, competitionId, named };
};

test("divisions list in the order they were added, and can be renamed or re-iconed", () =>
  rolledBack(async (tx) => {
    const { run, owner, competitionId, named } = await setup(tx);
    const phone = await run((d) => d.create(owner, named("Phone", "smartphone")));
    await run((d) => d.create(owner, named("Camera", "camera")));
    expect((await run((d) => d.list(owner, { competition_id: competitionId }))).items).toMatchObject([
      { id: phone.id, name: "Phone", icon: "smartphone", participants: 0 },
      { name: "Camera", icon: "camera" },
    ]);
    expect(await run((d) => d.update(owner, phone.id, { name: "Mobile", icon: "film" }))).toMatchObject({
      name: "Mobile",
      icon: "film",
    });
  }));

test("a division with live participants can't be deleted; once they're gone it can", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId, named } = await setup(tx);
    const phone = await run((d) => d.create(owner, named("Phone")));

    await tx.insert(model.participants).values({
      competitionId,
      divisionId: phone.id,
      firstName: "Ada",
      lastName: "Test",
      email: "ada@example.com",
      reference: 1,
    });

    expect(await fails((d) => d.remove(owner, phone.id))).toBe("DivisionHasParticipants");
    await tx
      .update(model.participants)
      .set({ deletedAt: new Date() })
      .where(eq(model.participants.divisionId, phone.id));
    await run((d) => d.remove(owner, phone.id));
    expect((await run((d) => d.list(owner, { competition_id: competitionId }))).items).toEqual([]);
    expect(await fails((d) => d.update(owner, phone.id, { name: "Gone" }))).toBe("DivisionNotFound");
  }));

test("once the event opens, divisions are fixed", () =>
  rolledBack(async (tx) => {
    const { run, fails, competitions, owner, competitionId, named } = await setup(tx);
    const phone = await run((d) => d.create(owner, named("Phone")));
    await competitions.run((c) => c.update(owner, competitionId, { opens_at: new Date(Date.now() - 1000) }));
    expect(await fails((d) => d.create(owner, named("Camera")))).toBe("CompetitionOpen");
    expect(await fails((d) => d.update(owner, phone.id, { name: "Mobile" }))).toBe("CompetitionOpen");
    expect(await fails((d) => d.remove(owner, phone.id))).toBe("CompetitionOpen");
  }));

test("someone outside the organization sees no divisions and can't write them", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, competitionId, named } = await setup(tx);
    const phone = await run((d) => d.create(owner, named("Phone")));
    const stranger = await createUser(tx, "Stranger");
    const loaded = await run((d) => d.get(owner, phone.id));
    expect(loaded).toMatchObject({ id: phone.id, name: "Phone" });
    expect(loaded.created_at).toBeInstanceOf(Date);
    expect(loaded.updated_at).toBeInstanceOf(Date);
    expect(await fails((d) => d.get(stranger, phone.id))).toBe("DivisionNotFound");
    expect((await run((d) => d.list(stranger, { competition_id: competitionId }))).items).toEqual([]);
    expect(await fails((d) => d.create(stranger, named("Camera")))).toBe("CompetitionNotFound");
    expect(await fails((d) => d.remove(stranger, phone.id))).toBe("DivisionNotFound");
  }));
