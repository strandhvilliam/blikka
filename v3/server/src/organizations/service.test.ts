import { expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { OrganizationsService } from "./service.ts";

const setup = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const admin = await createUser(tx, "Admin");
  const organizationId = await createOrganization(tx, owner);
  await tx.insert(model.organizationMembers).values({ organizationId, userId: admin.id, role: "admin" });

  return { ...runner(tx, OrganizationsService, OrganizationsService.layer), owner, admin, organizationId };
};

test("list, get, create, and update all return the same organization shape with role, permissions, and timestamps", () =>
  rolledBack(async (tx) => {
    const { run, owner, admin, organizationId } = await setup(tx);
    const created = await run((s) => s.create(owner, "New Club"));
    expect(created).toMatchObject({ name: "New Club", role: "owner" });
    expect(created.permissions.length).toBeGreaterThan(0);
    expect(created.created_at).toBeInstanceOf(Date);
    expect(created.updated_at).toBeInstanceOf(Date);

    const listed = await run((s) => s.list(admin));
    expect(listed.items).toMatchObject([{ id: organizationId, role: "admin", permissions: created.permissions }]);
    expect(listed.items[0]!.created_at).toBeInstanceOf(Date);
    expect(listed.items[0]!.updated_at).toBeInstanceOf(Date);

    expect(await run((s) => s.get(owner, organizationId))).toMatchObject({ id: organizationId, role: "owner" });
    expect(await run((s) => s.get(admin, organizationId))).toMatchObject({ id: organizationId, role: "admin" });
  }));

test("an admin renames the organization; an outsider can't", () =>
  rolledBack(async (tx) => {
    const { run, fails, admin, organizationId } = await setup(tx);
    const updated = await run((s) => s.update(admin, organizationId, "Camera Club"));
    expect(updated).toMatchObject({
      id: organizationId,
      name: "Camera Club",
      role: "admin",
    });
    expect(updated.permissions.length).toBeGreaterThan(0);
    expect(updated.created_at).toBeInstanceOf(Date);
    expect(updated.updated_at).toBeInstanceOf(Date);
    const stranger = await createUser(tx, "Stranger");
    expect(await fails((s) => s.update(stranger, organizationId, "Mine"))).toBe("OrganizationNotFound");
  }));

test("only the owner deletes the organization, and then nobody reaches it", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, admin, organizationId } = await setup(tx);
    expect(await fails((s) => s.remove(admin, organizationId))).toBe("PermissionDenied");
    await run((s) => s.remove(owner, organizationId));
    expect(await fails((s) => s.get(owner, organizationId))).toBe("OrganizationNotFound");
    expect(await fails((s) => s.update(admin, organizationId, "Back"))).toBe("OrganizationNotFound");
    expect(await fails((s) => s.remove(owner, organizationId))).toBe("OrganizationNotFound");
    expect((await run((s) => s.list(owner))).items).toEqual([]);
  }));

test("a removed member gets nothing from the organization", () =>
  rolledBack(async (tx) => {
    const { run, fails, admin, organizationId } = await setup(tx);
    await tx
      .update(model.organizationMembers)
      .set({ deletedAt: new Date() })
      .where(
        and(
          eq(model.organizationMembers.organizationId, organizationId),
          eq(model.organizationMembers.userId, admin.id),
        ),
      );
    expect((await run((s) => s.list(admin))).items).toEqual([]);
    expect(await fails((s) => s.get(admin, organizationId))).toBe("OrganizationNotFound");
  }));

test("creating organizations assigns unique slugs, keeps them stable on rename, and resolves by slug for members only", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner } = await setup(tx);
    const stranger = await createUser(tx, "Stranger");
    const suffix = crypto.randomUUID().slice(0, 8);
    const name = `Malmö Club ${suffix}`;

    const first = await run((s) => s.create(owner, name));
    const second = await run((s) => s.create(owner, name));

    expect(first.slug).toBe(`malmo-club-${suffix}`);
    expect(second.slug).toBe(`malmo-club-${suffix}-2`);

    const renamed = await run((s) => s.update(owner, first.id, "Renamed Club"));
    expect(renamed.slug).toBe(first.slug);

    const bySlug = await run((s) => s.getBySlug(owner, first.slug));
    expect(bySlug.id).toBe(first.id);
    expect(bySlug.slug).toBe(first.slug);

    expect(await fails((s) => s.getBySlug(stranger, first.slug))).toBe("OrganizationNotFound");
    expect(await fails((s) => s.getBySlug(owner, `missing-${suffix}`))).toBe("OrganizationNotFound");
  }));
