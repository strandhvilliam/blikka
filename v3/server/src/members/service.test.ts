import { expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { InvitationsService } from "../invitations/service.ts";
import { MembersService } from "./service.ts";

const setup = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const admin = await createUser(tx, "Admin");
  const organizationId = await createOrganization(tx, owner);

  const [ownerMember] = await tx
    .select({ id: model.organizationMembers.id })
    .from(model.organizationMembers)
    .where(
      and(eq(model.organizationMembers.organizationId, organizationId), eq(model.organizationMembers.userId, owner.id)),
    );

  const [adminMember] = await tx
    .insert(model.organizationMembers)
    .values({ organizationId, userId: admin.id, role: "admin" })
    .returning({ id: model.organizationMembers.id });

  return {
    ...runner(tx, MembersService, MembersService.layer),
    owner,
    admin,
    ownerMemberId: ownerMember!.id,
    adminMemberId: adminMember!.id,
    organizationId,
  };
};

test("members are listed oldest first, only for organizations the caller belongs to", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, admin, ownerMemberId, adminMemberId, organizationId } = await setup(tx);
    const stranger = await createUser(tx, "Stranger");
    const otherOrganizationId = await createOrganization(tx, stranger);

    const expected = [
      {
        id: ownerMemberId,
        user_id: owner.id,
        organization_id: organizationId,
        name: "Owner",
        email: owner.email,
        role: "owner" as const,
      },
      {
        id: adminMemberId,
        user_id: admin.id,
        organization_id: organizationId,
        name: "Admin",
        email: admin.email,
        role: "admin" as const,
      },
    ];

    expect((await run((s) => s.list(admin, { organization_id: organizationId }))).items).toMatchObject(expected);
    expect((await run((s) => s.list(owner))).items).toMatchObject(expected);
    const fetched = await run((s) => s.get(admin, ownerMemberId));
    expect(fetched).toMatchObject(expected[0]!);
    expect(fetched.created_at).toBeInstanceOf(Date);
    expect(await fails((s) => s.get(stranger, ownerMemberId))).toBe("MemberNotFound");
    expect((await run((s) => s.list(owner, { organization_id: otherOrganizationId }))).items).toEqual([]);
    expect((await run((s) => s.list(stranger, { organization_id: organizationId }))).items).toEqual([]);

    await tx
      .update(model.organizations)
      .set({ deletedAt: new Date() })
      .where(eq(model.organizations.id, organizationId));
    expect((await run((s) => s.list(owner, { organization_id: organizationId }))).items).toEqual([]);
  }));

test("an admin removes another admin, who drops out of the list and loses access", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, admin, adminMemberId, organizationId } = await setup(tx);
    const other = await createUser(tx, "Other");

    const [otherMember] = await tx
      .insert(model.organizationMembers)
      .values({ organizationId, userId: other.id, role: "admin" })
      .returning({ id: model.organizationMembers.id });

    await run((s) => s.remove(admin, otherMember!.id));
    expect((await run((s) => s.list(owner, { organization_id: organizationId }))).items.map((m) => m.user_id)).toEqual([
      owner.id,
      admin.id,
    ]);
    expect((await run((s) => s.list(other))).items).toEqual([]);
    expect(await fails((s) => s.remove(admin, otherMember!.id))).toBe("MemberNotFound");
    expect(await fails((s) => s.remove(other, adminMemberId))).toBe("MemberNotFound");
  }));

test("removing an admin revokes the invitations they sent and haven't been accepted", () =>
  rolledBack(async (tx) => {
    const { run, owner, admin, adminMemberId, organizationId } = await setup(tx);
    const invitations = runner(tx, InvitationsService, InvitationsService.layer);
    const invitee = await createUser(tx, "Invitee");
    const fromAdmin = await invitations.run((s) => s.create(admin, organizationId, invitee.email));
    const fromOwner = await invitations.run((s) => s.create(owner, organizationId, "someone@blikka.test"));

    await run((s) => s.remove(owner, adminMemberId));

    expect(await invitations.fails((s) => s.accept(invitee, fromAdmin.id))).toBe("InvitationNotFound");
    expect(
      (await invitations.run((s) => s.list(owner, { organization_id: organizationId }))).items.map((i) => i.id),
    ).toEqual([fromOwner.id]);
  }));

test("an admin leaves by removing themselves; the owner can't leave or be removed", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, admin, ownerMemberId, adminMemberId, organizationId } = await setup(tx);
    expect(await fails((s) => s.remove(owner, ownerMemberId))).toBe("OwnerCannotBeRemoved");
    expect(await fails((s) => s.remove(admin, ownerMemberId))).toBe("OwnerCannotBeRemoved");

    await run((s) => s.remove(admin, adminMemberId));
    expect((await run((s) => s.list(owner, { organization_id: organizationId }))).items.map((m) => m.user_id)).toEqual([
      owner.id,
    ]);

    const [row] = await tx
      .select()
      .from(model.organizationMembers)
      .where(eq(model.organizationMembers.id, adminMemberId));

    expect(row?.deletedAt).toBeInstanceOf(Date);
  }));

test("outsiders can't remove anyone, and can't tell whether the member exists", () =>
  rolledBack(async (tx) => {
    const { fails, admin, adminMemberId } = await setup(tx);
    const stranger = await createUser(tx, "Stranger");
    const otherOrganizationId = await createOrganization(tx, stranger);

    const [strangerMember] = await tx
      .select({ id: model.organizationMembers.id })
      .from(model.organizationMembers)
      .where(
        and(
          eq(model.organizationMembers.organizationId, otherOrganizationId),
          eq(model.organizationMembers.userId, stranger.id),
        ),
      );

    expect(await fails((s) => s.remove(stranger, adminMemberId))).toBe("MemberNotFound");
    expect(await fails((s) => s.remove(admin, strangerMember!.id))).toBe("MemberNotFound");
    expect(await fails((s) => s.remove(admin, crypto.randomUUID()))).toBe("MemberNotFound");
  }));

test("the owner hands ownership to an admin and becomes an admin", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, admin, ownerMemberId, adminMemberId, organizationId } = await setup(tx);
    const member = await run((s) => s.transferOwnership(owner, organizationId, adminMemberId));
    expect(member).toMatchObject({
      id: adminMemberId,
      user_id: admin.id,
      organization_id: organizationId,
      name: "Admin",
      email: admin.email,
      role: "owner",
    });
    expect(member.created_at).toBeInstanceOf(Date);
    expect(
      (await run((s) => s.list(owner, { organization_id: organizationId }))).items.map((m) => [m.user_id, m.role]),
    ).toEqual([
      [owner.id, "admin"],
      [admin.id, "owner"],
    ]);
    expect(await fails((s) => s.transferOwnership(owner, organizationId, ownerMemberId))).toBe("PermissionDenied");
    await run((s) => s.remove(owner, ownerMemberId));
  }));

test("only the owner transfers, never to themselves, and only to a member", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, admin, ownerMemberId, adminMemberId, organizationId } = await setup(tx);
    const stranger = await createUser(tx, "Stranger");
    await createOrganization(tx, stranger);
    expect(await fails((s) => s.transferOwnership(admin, organizationId, adminMemberId))).toBe("PermissionDenied");
    expect(await fails((s) => s.transferOwnership(owner, organizationId, ownerMemberId))).toBe("PermissionDenied");
    expect(await fails((s) => s.transferOwnership(owner, organizationId, crypto.randomUUID()))).toBe("MemberNotFound");
    expect(await fails((s) => s.transferOwnership(stranger, organizationId, adminMemberId))).toBe(
      "OrganizationNotFound",
    );

    await run((s) => s.remove(owner, adminMemberId));
    expect(await fails((s) => s.transferOwnership(owner, organizationId, adminMemberId))).toBe("MemberNotFound");
    expect((await run((s) => s.list(owner, { organization_id: organizationId }))).items.map((m) => m.role)).toEqual([
      "owner",
    ]);
  }));

const racing = (tx: Tx, meanwhile: () => Promise<void>) => {
  const transaction = tx.transaction.bind(tx);

  tx.transaction = async (body) => {
    await meanwhile();

    return transaction(body);
  };

  return tx;
};

const roles = (tx: Tx, organizationId: string) =>
  tx
    .select({ userId: model.organizationMembers.userId, role: model.organizationMembers.role })
    .from(model.organizationMembers)
    .where(eq(model.organizationMembers.organizationId, organizationId))
    .orderBy(model.organizationMembers.userId);

test("a transfer to someone removed meanwhile rolls back, and the owner stays owner", () =>
  rolledBack(async (tx) => {
    const { owner, admin, adminMemberId, organizationId } = await setup(tx);

    const { fails } = runner(
      racing(tx, async () => {
        await tx
          .update(model.organizationMembers)
          .set({ deletedAt: new Date() })
          .where(eq(model.organizationMembers.id, adminMemberId));
      }),
      MembersService,
      MembersService.layer,
    );

    expect(await fails((s) => s.transferOwnership(owner, organizationId, adminMemberId))).toBe("MemberNotFound");
    expect(await roles(tx, organizationId)).toEqual([
      { userId: owner.id, role: "owner" },
      { userId: admin.id, role: "admin" },
    ]);
  }));

test("a transfer by an owner who handed it over meanwhile is refused and changes nothing", () =>
  rolledBack(async (tx) => {
    const { owner, admin, ownerMemberId, adminMemberId, organizationId } = await setup(tx);
    const other = await createUser(tx, "Other");

    const [otherMember] = await tx
      .insert(model.organizationMembers)
      .values({ organizationId, userId: other.id, role: "admin" })
      .returning({ id: model.organizationMembers.id });

    const { fails } = runner(
      racing(tx, async () => {
        await tx
          .update(model.organizationMembers)
          .set({ role: "admin" })
          .where(eq(model.organizationMembers.id, ownerMemberId));
        await tx
          .update(model.organizationMembers)
          .set({ role: "owner" })
          .where(eq(model.organizationMembers.id, otherMember!.id));
      }),
      MembersService,
      MembersService.layer,
    );

    expect(await fails((s) => s.transferOwnership(owner, organizationId, adminMemberId))).toBe("PermissionDenied");
    expect(await roles(tx, organizationId)).toEqual([
      { userId: owner.id, role: "admin" },
      { userId: admin.id, role: "admin" },
      { userId: other.id, role: "owner" },
    ]);
  }));

test("the database refuses a second owner", () =>
  rolledBack(async (tx) => {
    const { adminMemberId } = await setup(tx);

    const error = await tx
      .transaction((savepoint) =>
        savepoint
          .update(model.organizationMembers)
          .set({ role: "owner" })
          .where(eq(model.organizationMembers.id, adminMemberId)),
      )
      .catch((error) => error);

    expect(error?.cause?.constraint).toBe("organization_members_one_owner");
  }));
