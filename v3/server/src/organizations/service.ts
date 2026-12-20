import { and, count, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { inspectRasterImageBytes } from "../media/inspectImage.ts";
import { mediaVariantObjectKey } from "../media/schemas.ts";
import { MediaService } from "../media/service.ts";
import { permissionsOf, type Permission, type PermissionDenied, type Role } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { Storage } from "../storage/Storage.ts";
import {
  MAX_ORGANIZATION_AVATAR_BYTES,
  ORGANIZATION_AVATAR_UPLOAD_TTL_SECONDS,
  OrganizationAvatarMissing,
  OrganizationAvatarTooLarge,
  OrganizationAvatarUnsupported,
  OrganizationNotFound,
  orgSlugOf,
  type CommitOrganizationAvatarPayload,
  type Organization,
  type PrepareOrganizationAvatarPayload,
  type PrepareOrganizationAvatarResponse,
} from "./schemas.ts";

type OrganizationRow = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly avatar_key: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
};

const columns = {
  id: model.organizations.id,
  slug: model.organizations.slug,
  name: model.organizations.name,
  avatar_key: model.organizations.avatarKey,
  created_at: model.organizations.createdAt,
  updated_at: model.organizations.updatedAt,
};

const organizationAvatarObjectKey = (organizationId: string, assetId: string): string =>
  `organizations/${organizationId}/${assetId}`;

export class OrganizationsService extends Context.Service<
  OrganizationsService,
  {
    readonly list: (caller: User, page?: PageParams) => Effect.Effect<Paginated<Organization>>;
    readonly create: (caller: User, name: string) => Effect.Effect<Organization>;
    readonly get: (caller: User, id: string) => Effect.Effect<Organization, OrganizationNotFound | PermissionDenied>;
    readonly getBySlug: (
      caller: User,
      slug: string,
    ) => Effect.Effect<Organization, OrganizationNotFound | PermissionDenied>;
    readonly update: (
      caller: User,
      id: string,
      name: string,
    ) => Effect.Effect<Organization, OrganizationNotFound | PermissionDenied>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, OrganizationNotFound | PermissionDenied>;
    readonly prepareAvatar: (
      caller: User,
      id: string,
      payload: PrepareOrganizationAvatarPayload,
    ) => Effect.Effect<PrepareOrganizationAvatarResponse, OrganizationNotFound | PermissionDenied>;
    readonly commitAvatar: (
      caller: User,
      id: string,
      payload: CommitOrganizationAvatarPayload,
    ) => Effect.Effect<
      Organization,
      | OrganizationNotFound
      | PermissionDenied
      | OrganizationAvatarMissing
      | OrganizationAvatarTooLarge
      | OrganizationAvatarUnsupported
    >;
    readonly removeAvatar: (
      caller: User,
      id: string,
    ) => Effect.Effect<Organization, OrganizationNotFound | PermissionDenied>;
  }
>()("blikka/organizations/OrganizationsService") {
  static readonly layer = Layer.effect(
    OrganizationsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const storage = yield* Storage;
      const media = yield* MediaService;
      const { authorize, authorizeOwner, selectAccessibleOrganizationIds } = yield* PermissionsService;

      const removeObjectsBestEffort = (keys: ReadonlyArray<string>): Effect.Effect<void> =>
        keys.length === 0 ? Effect.void : storage.remove(keys).pipe(Effect.ignore);

      const removeAvatarAssetsBestEffort = (sourceKey: string | null): Effect.Effect<void> =>
        sourceKey === null
          ? Effect.void
          : removeObjectsBestEffort([
              sourceKey,
              mediaVariantObjectKey("avatar", sourceKey),
              mediaVariantObjectKey("avatar-png", sourceKey),
            ]);

      const hydrateOrganization = Effect.fn("OrganizationsService.hydrateOrganization")(function* (
        row: OrganizationRow,
        role: Role,
        permissions: ReadonlyArray<Permission>,
      ) {
        const avatar_url = row.avatar_key ? yield* media.publicUrl("avatar", row.avatar_key) : null;

        return {
          id: row.id,
          slug: row.slug,
          name: row.name,
          avatar_url,
          role,
          permissions,
          created_at: row.created_at,
          updated_at: row.updated_at,
        } satisfies Organization;
      });

      const list = Effect.fn("OrganizationsService.list")(function* (caller: User, page?: PageParams) {
        const where = inArray(model.organizations.id, selectAccessibleOrganizationIds(caller, "organization:read"));

        const { items, pagination } = yield* database.paginate(page, {
          count: (db) => db.select({ count: count() }).from(model.organizations).where(where),
          items: (db, { limit, offset }) =>
            db
              .select({
                ...columns,
                role: sql<Role>`coalesce(${model.organizationMembers.role}, 'owner')`,
              })
              .from(model.organizations)
              .leftJoin(
                model.organizationMembers,
                and(
                  eq(model.organizationMembers.organizationId, model.organizations.id),
                  eq(model.organizationMembers.userId, caller.id),
                  isNull(model.organizationMembers.deletedAt),
                ),
              )
              .where(where)
              .orderBy(model.organizations.id)
              .limit(limit)
              .offset(offset),
        });

        const hydrated = yield* Effect.forEach(
          items,
          (row) => hydrateOrganization(row, row.role, permissionsOf(row.role)),
          { concurrency: 8 },
        );

        return { items: hydrated, pagination };
      });

      const insertUniqueOrganization = (name: string, base: string, attempt = 1): Effect.Effect<OrganizationRow> =>
        Effect.gen(function* () {
          const slug =
            attempt === 1 ? base : attempt <= 10 ? `${base}-${attempt}` : `${base}-${crypto.randomUUID().slice(0, 6)}`;

          const inserted = yield* database.firstRow((db) =>
            db
              .insert(model.organizations)
              .values({ name, slug })
              .onConflictDoNothing({
                target: model.organizations.slug,
                where: isNull(model.organizations.deletedAt),
              })
              .returning(columns),
          );

          if (inserted) {
            return inserted;
          }

          return yield* insertUniqueOrganization(name, base, attempt + 1);
        });

      const create = Effect.fn("OrganizationsService.create")(function* (caller: User, name: string) {
        const organization = yield* database.transaction(
          Effect.gen(function* () {
            const inserted = yield* insertUniqueOrganization(name, orgSlugOf(name));

            yield* database.query((db) =>
              db
                .insert(model.organizationMembers)
                .values({ organizationId: inserted.id, userId: caller.id, role: "owner" }),
            );

            return inserted;
          }),
        );

        return yield* hydrateOrganization(organization, "owner", permissionsOf("owner"));
      });

      const get = Effect.fn("OrganizationsService.get")(function* (caller: User, id: string) {
        const { role, permissions } = yield* authorize(caller, "organization:read", id);

        const organization = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(model.organizations)
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
          () => new OrganizationNotFound(),
        );

        return yield* hydrateOrganization(organization, role, permissions);
      });

      const getBySlug = Effect.fn("OrganizationsService.getBySlug")(function* (caller: User, slug: string) {
        const match = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: model.organizations.id })
              .from(model.organizations)
              .where(and(eq(model.organizations.slug, slug), isNull(model.organizations.deletedAt))),
          () => new OrganizationNotFound(),
        );

        return yield* get(caller, match.id);
      });

      const update = Effect.fn("OrganizationsService.update")(function* (caller: User, id: string, name: string) {
        const { role, permissions } = yield* authorize(caller, "organization:write", id);

        const organization = yield* database.firstRowOrFail(
          (db) =>
            db
              .update(model.organizations)
              .set({ name })
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt)))
              .returning(columns),
          () => new OrganizationNotFound(),
        );

        return yield* hydrateOrganization(organization, role, permissions);
      });

      const remove = Effect.fn("OrganizationsService.remove")(function* (caller: User, id: string) {
        yield* authorizeOwner(caller, "organization:write", id);

        const current = yield* database.firstRow((db) =>
          db
            .select({ avatarKey: model.organizations.avatarKey })
            .from(model.organizations)
            .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
        );

        yield* database.query((db) =>
          db
            .update(model.organizations)
            .set({
              deletedAt: sql`now()`,
              avatarKey: null,
              avatarContentType: null,
              avatarEtag: null,
            })
            .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
        );

        if (current?.avatarKey) {
          yield* removeAvatarAssetsBestEffort(current.avatarKey);
        }
      });

      const prepareAvatar = Effect.fn("OrganizationsService.prepareAvatar")(function* (
        caller: User,
        id: string,
        payload: PrepareOrganizationAvatarPayload,
      ) {
        yield* authorize(caller, "organization:write", id);

        yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: model.organizations.id })
              .from(model.organizations)
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
          () => new OrganizationNotFound(),
        );

        const assetId = crypto.randomUUID();
        const objectKey = organizationAvatarObjectKey(id, assetId);

        const uploadUrl = yield* storage.presignPut({
          key: objectKey,
          contentType: payload.content_type,
          expiresIn: ORGANIZATION_AVATAR_UPLOAD_TTL_SECONDS,
        });

        return {
          asset_id: assetId,
          upload_url: uploadUrl,
          content_type: payload.content_type,
          expires_in: ORGANIZATION_AVATAR_UPLOAD_TTL_SECONDS,
        } satisfies PrepareOrganizationAvatarResponse;
      });

      const commitAvatar = Effect.fn("OrganizationsService.commitAvatar")(function* (
        caller: User,
        id: string,
        payload: CommitOrganizationAvatarPayload,
      ) {
        const { role, permissions } = yield* authorize(caller, "organization:write", id);

        const current = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(model.organizations)
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
          () => new OrganizationNotFound(),
        );

        const objectKey = organizationAvatarObjectKey(id, payload.asset_id);
        const head = yield* storage.head(objectKey);

        if (head === null) {
          return yield* new OrganizationAvatarMissing();
        }

        if (head.size <= 0) {
          yield* removeObjectsBestEffort([objectKey]);

          return yield* new OrganizationAvatarUnsupported();
        }

        if (head.size > MAX_ORGANIZATION_AVATAR_BYTES) {
          yield* removeObjectsBestEffort([objectKey]);

          return yield* new OrganizationAvatarTooLarge();
        }

        const bytes = yield* storage.get(objectKey);

        if (bytes === null) {
          return yield* new OrganizationAvatarMissing();
        }

        const detectedType = inspectRasterImageBytes(bytes);

        if (detectedType === null) {
          yield* removeObjectsBestEffort([objectKey]);

          return yield* new OrganizationAvatarUnsupported();
        }

        const normalized =
          head.contentType !== detectedType
            ? yield* storage.put(objectKey, bytes, { contentType: detectedType })
            : null;

        const etag = normalized?.etag ?? head.etag;

        const updated = yield* database.firstRowOrFail(
          (db) =>
            db
              .update(model.organizations)
              .set({
                avatarKey: objectKey,
                avatarContentType: detectedType,
                avatarEtag: etag,
                updatedAt: sql`now()`,
              })
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt)))
              .returning(columns),
          () => new OrganizationNotFound(),
        );

        if (current.avatar_key && current.avatar_key !== objectKey) {
          yield* removeAvatarAssetsBestEffort(current.avatar_key);
        }

        return yield* hydrateOrganization(updated, role, permissions);
      });

      const removeAvatar = Effect.fn("OrganizationsService.removeAvatar")(function* (caller: User, id: string) {
        const { role, permissions } = yield* authorize(caller, "organization:write", id);

        const current = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(columns)
              .from(model.organizations)
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt))),
          () => new OrganizationNotFound(),
        );

        const updated = yield* database.firstRowOrFail(
          (db) =>
            db
              .update(model.organizations)
              .set({
                avatarKey: null,
                avatarContentType: null,
                avatarEtag: null,
                updatedAt: sql`now()`,
              })
              .where(and(eq(model.organizations.id, id), isNull(model.organizations.deletedAt)))
              .returning(columns),
          () => new OrganizationNotFound(),
        );

        if (current.avatar_key) {
          yield* removeAvatarAssetsBestEffort(current.avatar_key);
        }

        return yield* hydrateOrganization(updated, role, permissions);
      });

      return OrganizationsService.of({
        list,
        create,
        get,
        getBySlug,
        update,
        remove,
        prepareAvatar,
        commitAvatar,
        removeAvatar,
      });
    }),
  );
}
