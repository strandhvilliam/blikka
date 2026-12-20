import { expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { InvitationsService } from "./service.ts";

const setup = async (tx: Tx) => {
  const owner = await createUser(tx, "Owner");
  const invitee = await createUser(tx, "Invitee");
  const organizationId = await createOrganization(tx, owner);

  return { ...runner(tx, InvitationsService, InvitationsService.layer), owner, invitee, organizationId };
};

test("an admin invites an email, lowercased, and inviting it again renews the same invitation", () =>
  rolledBack(async (tx) => {
    const { run, owner, invitee, organizationId } = await setup(tx);
    const first = await run((s) => s.create(owner, organizationId, invitee.email.toUpperCase()));
    expect(first.email).toBe(invitee.email.toLowerCase());
    expect(first.organization_id).toBe(organizationId);
    const second = await run((s) => s.create(owner, organizationId, invitee.email));
    expect(second.id).toBe(first.id);
  }));

test("inviting a member is a 409, and a non-member can't invite", () =>
  rolledBack(async (tx) => {
    const { fails, owner, organizationId } = await setup(tx);
    expect(await fails((s) => s.create(owner, organizationId, owner.email))).toBe("AlreadyMember");
    const stranger = await createUser(tx, "Stranger");
    expect(await fails((s) => s.create(stranger, organizationId, "someone@blikka.test"))).toBe("OrganizationNotFound");
  }));

test("the invited person sees the invitation, with the organization and who sent it", () =>
  rolledBack(async (tx) => {
    const { run, owner, invitee, organizationId } = await setup(tx);
    const { id } = await run((s) => s.create(owner, organizationId, invitee.email));

    const [orgRow] = await tx
      .select({ slug: model.organizations.slug })
      .from(model.organizations)
      .where(eq(model.organizations.id, organizationId));

    const received = (await run((s) => s.received(invitee))).items;
    expect(received.map(({ expires_at: _, created_at: __, ...rest }) => rest)).toEqual([
      {
        id,
        organization: { id: organizationId, slug: orgRow!.slug, name: "Photo Club", avatar_url: null },
        invited_by: { name: "Owner", email: owner.email },
      },
    ]);
    expect(received[0]!.created_at).toBeInstanceOf(Date);
    expect((await run((s) => s.received(owner))).items).toEqual([]);
  }));

test("an unverified email, an expired or a revoked invitation can't be seen or accepted", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, invitee, organizationId } = await setup(tx);
    const { id } = await run((s) => s.create(owner, organizationId, invitee.email));
    const invitation = eq(model.organizationInvitations.id, id);

    await tx.update(model.user).set({ emailVerified: false }).where(eq(model.user.id, invitee.id));
    expect((await run((s) => s.received(invitee))).items).toEqual([]);
    expect(await fails((s) => s.accept(invitee, id))).toBe("InvitationNotFound");
    await tx.update(model.user).set({ emailVerified: true }).where(eq(model.user.id, invitee.id));

    await tx
      .update(model.organizationInvitations)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(invitation);
    expect((await run((s) => s.received(invitee))).items).toEqual([]);
    expect(await fails((s) => s.accept(invitee, id))).toBe("InvitationNotFound");

    await tx
      .update(model.organizationInvitations)
      .set({ expiresAt: sql`now() + interval '1 day'` })
      .where(invitation);
    await run((s) => s.revoke(owner, id));
    expect((await run((s) => s.received(invitee))).items).toEqual([]);
    expect(await fails((s) => s.accept(invitee, id))).toBe("InvitationNotFound");
  }));

test("only the invited person can accept, once, and it makes them an admin", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, invitee, organizationId } = await setup(tx);
    const { id } = await run((s) => s.create(owner, organizationId, invitee.email));
    const someoneElse = await createUser(tx, "Someone");
    expect(await fails((s) => s.accept(someoneElse, id))).toBe("InvitationNotFound");

    const accepted = await run((s) => s.accept(invitee, id));
    expect(accepted).toMatchObject({
      organization_id: organizationId,
      user_id: invitee.id,
      name: "Invitee",
      email: invitee.email,
      role: "admin",
    });
    expect(accepted.created_at).toBeInstanceOf(Date);

    const [member] = await tx
      .select({ role: model.organizationMembers.role })
      .from(model.organizationMembers)
      .where(eq(model.organizationMembers.userId, invitee.id));

    expect(member).toEqual({ role: "admin" });

    expect((await run((s) => s.received(invitee))).items).toEqual([]);
    expect(await fails((s) => s.accept(invitee, id))).toBe("InvitationNotFound");
    expect(await fails((s) => s.create(owner, organizationId, invitee.email))).toBe("AlreadyMember");
  }));

test("someone removed can be invited again and rejoins as an admin", () =>
  rolledBack(async (tx) => {
    const { run, owner, invitee, organizationId } = await setup(tx);
    const membership = eq(model.organizationMembers.userId, invitee.id);
    const first = await run((s) => s.create(owner, organizationId, invitee.email));
    await run((s) => s.accept(invitee, first.id));
    await tx.update(model.organizationMembers).set({ deletedAt: new Date() }).where(membership);

    const { id } = await run((s) => s.create(owner, organizationId, invitee.email));
    await run((s) => s.accept(invitee, id));

    const rows = await tx
      .select({ role: model.organizationMembers.role, deletedAt: model.organizationMembers.deletedAt })
      .from(model.organizationMembers)
      .where(membership);

    expect(rows.filter((row) => row.deletedAt === null)).toEqual([{ role: "admin", deletedAt: null }]);
    expect(rows.filter((row) => row.deletedAt !== null)).toHaveLength(1);
  }));

test("admins list their organization's open invitations, expired included, and nobody else's", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, invitee, organizationId } = await setup(tx);
    const open = await run((s) => s.create(owner, organizationId, invitee.email));
    const expired = await run((s) => s.create(owner, organizationId, "expired@blikka.test"));
    await tx
      .update(model.organizationInvitations)
      .set({ expiresAt: sql`now() - interval '1 second'` })
      .where(eq(model.organizationInvitations.id, expired.id));
    const revoked = await run((s) => s.create(owner, organizationId, "revoked@blikka.test"));
    await run((s) => s.revoke(owner, revoked.id));

    const otherOwner = await createUser(tx, "Other");
    const otherOrganizationId = await createOrganization(tx, otherOwner);
    await run((s) => s.create(otherOwner, otherOrganizationId, "theirs@blikka.test"));

    const ids = (page: { readonly items: ReadonlyArray<{ id: string }> }) => page.items.map((i) => i.id);
    expect(ids(await run((s) => s.list(owner, { organization_id: organizationId })))).toEqual([open.id, expired.id]);
    expect(ids(await run((s) => s.list(owner)))).toEqual([open.id, expired.id]);
    expect(await run((s) => s.get(owner, open.id))).toMatchObject({ id: open.id, organization_id: organizationId });
    expect((await run((s) => s.list(owner, { organization_id: otherOrganizationId }))).items).toEqual([]);
    expect(await fails((s) => s.get(otherOwner, open.id))).toBe("InvitationNotFound");
  }));

test("only an admin of the invitation's organization can revoke it, and only while it's open", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, invitee, organizationId } = await setup(tx);
    const { id } = await run((s) => s.create(owner, organizationId, invitee.email));
    const stranger = await createUser(tx, "Stranger");
    expect(await fails((s) => s.revoke(stranger, id))).toBe("InvitationNotFound");
    expect(await fails((s) => s.revoke(invitee, id))).toBe("InvitationNotFound");

    await run((s) => s.revoke(owner, id));
    expect(await fails((s) => s.revoke(owner, id))).toBe("InvitationNotFound");
    const again = await run((s) => s.create(owner, organizationId, invitee.email));
    expect(again.id).not.toBe(id);
  }));
