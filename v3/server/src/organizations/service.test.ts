import { expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import { createOrganization, createUser, rolledBack, runner, type Tx } from "../db/testDb.ts";
import { ImageTransformer } from "../media/ImageTransformer.ts";
import { MediaService } from "../media/service.ts";
import { PermissionsService } from "../permissions/service.ts";
import { Storage } from "../storage/Storage.ts";
import { MAX_ORGANIZATION_AVATAR_BYTES } from "./schemas.ts";
import { OrganizationsService } from "./service.ts";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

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

test("admins can upload, replace, validate, and remove an organization avatar", () =>
  rolledBack(async (tx) => {
    const owner = await createUser(tx, "Owner");
    const stranger = await createUser(tx, "Stranger");
    const organizationId = await createOrganization(tx, owner);

    const storageLayer = Storage.memory();

    const mediaLayer = MediaService.layer({
      secret: "test-secret",
      baseUrl: "https://media.blikka.test",
    }).pipe(Layer.provide(Layer.mergeAll(storageLayer, ImageTransformer.passthrough)));

    const layer = Layer.mergeAll(
      storageLayer,
      OrganizationsService.layer.pipe(
        Layer.provide(Layer.mergeAll(storageLayer, mediaLayer, PermissionsService.layer)),
        Layer.provide(Db.fromClient(tx)),
      ),
    );

    await Effect.runPromise(
      Effect.gen(function* () {
        const orgs = yield* OrganizationsService;
        const storage = yield* Storage;

        const initial = yield* orgs.get(owner, organizationId);
        expect(initial.avatar_url).toBeNull();

        // Outsider cannot prepare an upload.
        const outsiderErr = yield* Effect.flip(
          orgs.prepareAvatar(stranger, organizationId, { content_type: "image/png" }),
        );

        expect(outsiderErr._tag).toBe("OrganizationNotFound");

        // Prepare and commit a PNG avatar.
        const firstPrep = yield* orgs.prepareAvatar(owner, organizationId, { content_type: "image/png" });
        const firstKey = `organizations/${organizationId}/${firstPrep.asset_id}`;

        // Missing object before PUT fails cleanly.
        const missingErr = yield* Effect.flip(
          orgs.commitAvatar(owner, organizationId, { asset_id: firstPrep.asset_id }),
        );

        expect(missingErr._tag).toBe("OrganizationAvatarMissing");

        yield* storage.put(firstKey, PNG_BYTES, { contentType: "image/png" });

        const withAvatar = yield* orgs.commitAvatar(owner, organizationId, { asset_id: firstPrep.asset_id });
        expect(withAvatar.avatar_url).toBe(`https://media.blikka.test/media/avatar/${firstKey}`);

        // Unsupported bytes (SVG) are rejected and cleaned up.
        const badPrep = yield* orgs.prepareAvatar(owner, organizationId, { content_type: "image/png" });
        const badKey = `organizations/${organizationId}/${badPrep.asset_id}`;
        yield* storage.put(badKey, new TextEncoder().encode("<svg></svg>"), { contentType: "image/png" });

        const unsupportedErr = yield* Effect.flip(
          orgs.commitAvatar(owner, organizationId, { asset_id: badPrep.asset_id }),
        );

        expect(unsupportedErr._tag).toBe("OrganizationAvatarUnsupported");
        expect(yield* storage.head(badKey)).toBeNull();

        // Oversized uploads are rejected and cleaned up.
        const bigPrep = yield* orgs.prepareAvatar(owner, organizationId, { content_type: "image/png" });
        const bigKey = `organizations/${organizationId}/${bigPrep.asset_id}`;
        yield* storage.put(bigKey, new Uint8Array(MAX_ORGANIZATION_AVATAR_BYTES + 1), { contentType: "image/png" });

        const tooLargeErr = yield* Effect.flip(
          orgs.commitAvatar(owner, organizationId, { asset_id: bigPrep.asset_id }),
        );

        expect(tooLargeErr._tag).toBe("OrganizationAvatarTooLarge");
        expect(yield* storage.head(bigKey)).toBeNull();

        // Replacing removes the previous object and returns the new URL.
        const secondPrep = yield* orgs.prepareAvatar(owner, organizationId, { content_type: "image/webp" });
        const secondKey = `organizations/${organizationId}/${secondPrep.asset_id}`;
        yield* storage.put(secondKey, WEBP_BYTES, { contentType: "image/webp" });

        const replaced = yield* orgs.commitAvatar(owner, organizationId, { asset_id: secondPrep.asset_id });
        expect(replaced.avatar_url).toBe(`https://media.blikka.test/media/avatar/${secondKey}`);
        expect(yield* storage.head(firstKey)).toBeNull();

        // Removing clears avatar_url and deletes the stored object.
        const removed = yield* orgs.removeAvatar(owner, organizationId);
        expect(removed.avatar_url).toBeNull();
        expect(yield* storage.head(secondKey)).toBeNull();
      }).pipe(Effect.provide(layer)),
    );
  }));

test("organization terms are versioned immutably, deduplicate no-op saves, and preserve history on clear", () =>
  rolledBack(async (tx) => {
    const { run, fails, owner, admin, organizationId } = await setup(tx);
    const stranger = await createUser(tx, "Stranger");

    const initial = await run((s) => s.getTerms(admin, organizationId));
    expect(initial).toEqual({ active: null, versions: [], has_live_event: false });
    expect(await fails((s) => s.getTerms(stranger, organizationId))).toBe("OrganizationNotFound");
    expect(await fails((s) => s.saveTerms(admin, organizationId, { content_en: "   ", content_sv: "" }))).toBe(
      "OrganizationTermsEmpty",
    );

    const v1 = await run((s) =>
      s.saveTerms(admin, organizationId, { content_en: "# Rules v1", content_sv: "# Regler v1" }),
    );

    expect(v1.active).toMatchObject({
      version: 1,
      content_en: "# Rules v1",
      content_sv: "# Regler v1",
      created_by_name: "Admin",
      accepted_count: 0,
    });
    expect(v1.versions).toHaveLength(1);

    // Saving identical content does not create a duplicate version.
    const same = await run((s) =>
      s.saveTerms(owner, organizationId, { content_en: "# Rules v1", content_sv: "# Regler v1" }),
    );

    expect(same.active?.version).toBe(1);
    expect(same.versions).toHaveLength(1);

    // Updating creates version 2 while keeping version 1 immutable in history.
    const v2 = await run((s) => s.saveTerms(owner, organizationId, { content_en: "# Rules v2", content_sv: "" }));
    expect(v2.active).toMatchObject({
      version: 2,
      content_en: "# Rules v2",
      content_sv: "",
      created_by_name: "Owner",
    });
    expect(v2.versions.map((entry) => entry.version)).toEqual([2, 1]);

    // Clearing deactivates current terms without deleting history.
    const cleared = await run((s) => s.clearTerms(admin, organizationId));
    expect(cleared.active).toBeNull();
    expect(cleared.versions.map((entry) => entry.version)).toEqual([2, 1]);

    // Saving again after clearing creates version 3.
    const v3 = await run((s) =>
      s.saveTerms(admin, organizationId, { content_en: "# Rules v1", content_sv: "# Regler v1" }),
    );

    expect(v3.active?.version).toBe(3);
    expect(v3.versions.map((entry) => entry.version)).toEqual([3, 2, 1]);
  }));
