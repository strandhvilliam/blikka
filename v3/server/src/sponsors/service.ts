import { and, asc, count, eq, gt, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { CompetitionRepo } from "../competitions/CompetitionRepo.ts";
import { CompetitionNotFound } from "../competitions/schemas.ts";
import type { User } from "../contract.ts";
import { Db } from "../db/Db.ts";
import * as model from "../db/model.ts";
import type { PageParams, Paginated } from "../kit/schemas.ts";
import { mediaVariantObjectKey } from "../media/schemas.ts";
import type { OrganizationNotFound } from "../organizations/schemas.ts";
import type { PermissionDenied } from "../permissions/permissions.ts";
import { PermissionsService } from "../permissions/service.ts";
import { Storage } from "../storage/Storage.ts";
import { inspectSponsorLogoBytes } from "./inspectLogo.ts";
import { SponsorRepo } from "./SponsorRepo.ts";
import {
  type CommitSponsorLogoPayload,
  type CompetitionSponsor,
  type CompetitionSponsorAttach,
  CompetitionSponsorNotFound,
  type CompetitionSponsorUpdate,
  MAX_SPONSOR_LOGO_BYTES,
  type PrepareSponsorLogoPayload,
  type PrepareSponsorLogoResponse,
  SPONSOR_LOGO_UPLOAD_TTL_SECONDS,
  type Sponsor,
  SponsorAlreadyAttached,
  type SponsorCreate,
  SponsorLogoContentType,
  SponsorLogoMissing,
  SponsorLogoTooLarge,
  SponsorLogoUnsupported,
  type SponsorLogoVariant,
  SponsorNotFound,
  type SponsorUpdate,
} from "./schemas.ts";

const { competitions, competitionSponsors, sponsors, topics } = model;

const decodeContentType = Schema.decodeUnknownOption(SponsorLogoContentType);

export const sponsorLogoObjectKey = (organizationId: string, sponsorId: string, assetId: string): string =>
  `sponsors/${organizationId}/${sponsorId}/${assetId}`;

type RawSponsorRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly name: string;
  readonly website_url: string | null;
  readonly logo_key: string | null;
  readonly logo_content_type: string | null;
  readonly dark_logo_key: string | null;
  readonly dark_logo_content_type: string | null;
  readonly created_at: Date;
  readonly updated_at: Date;
};

const sponsorColumns = {
  id: sponsors.id,
  organization_id: sponsors.organizationId,
  name: sponsors.name,
  website_url: sponsors.websiteUrl,
  logo_key: sponsors.logoKey,
  logo_content_type: sponsors.logoContentType,
  dark_logo_key: sponsors.darkLogoKey,
  dark_logo_content_type: sponsors.darkLogoContentType,
  created_at: sponsors.createdAt,
  updated_at: sponsors.updatedAt,
};

const attachmentColumns = {
  id: competitionSponsors.id,
  competition_id: competitionSponsors.competitionId,
  sponsor_id: competitionSponsors.sponsorId,
  position: competitionSponsors.position,
  label: competitionSponsors.label,
  featured: competitionSponsors.featured,
  show_on_welcome: competitionSponsors.showOnWelcome,
  show_on_finished: competitionSponsors.showOnFinished,
  show_on_portal: competitionSponsors.showOnPortal,
  show_on_contact_sheet: competitionSponsors.showOnContactSheet,
  created_at: competitionSponsors.createdAt,
  updated_at: competitionSponsors.updatedAt,
  sponsor: sponsorColumns,
};

const parseLogoContentType = (value: string | null): SponsorLogoContentType | null =>
  value === null ? null : Option.getOrNull(decodeContentType(value));

export class SponsorsService extends Context.Service<
  SponsorsService,
  {
    readonly list: (
      caller: User,
      query?: { readonly organization_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<Sponsor>>;
    readonly get: (caller: User, id: string) => Effect.Effect<Sponsor, SponsorNotFound>;
    readonly create: (
      caller: User,
      payload: SponsorCreate,
    ) => Effect.Effect<Sponsor, PermissionDenied | OrganizationNotFound>;
    readonly update: (
      caller: User,
      id: string,
      patch: SponsorUpdate,
    ) => Effect.Effect<Sponsor, PermissionDenied | SponsorNotFound>;
    readonly remove: (caller: User, id: string) => Effect.Effect<void, PermissionDenied | SponsorNotFound>;
    readonly prepareLogo: (
      caller: User,
      id: string,
      payload: PrepareSponsorLogoPayload,
    ) => Effect.Effect<PrepareSponsorLogoResponse, PermissionDenied | SponsorNotFound>;
    readonly commitLogo: (
      caller: User,
      id: string,
      payload: CommitSponsorLogoPayload,
    ) => Effect.Effect<
      Sponsor,
      PermissionDenied | SponsorNotFound | SponsorLogoMissing | SponsorLogoTooLarge | SponsorLogoUnsupported
    >;
    readonly removeLogo: (
      caller: User,
      id: string,
      variant: SponsorLogoVariant,
    ) => Effect.Effect<Sponsor, PermissionDenied | SponsorNotFound>;
    readonly listForCompetition: (
      caller: User,
      query?: { readonly competition_id?: string } & PageParams,
    ) => Effect.Effect<Paginated<CompetitionSponsor>>;
    readonly attachToCompetition: (
      caller: User,
      payload: CompetitionSponsorAttach,
    ) => Effect.Effect<
      CompetitionSponsor,
      PermissionDenied | CompetitionNotFound | SponsorNotFound | SponsorAlreadyAttached
    >;
    readonly updateAttachment: (
      caller: User,
      id: string,
      patch: CompetitionSponsorUpdate,
    ) => Effect.Effect<CompetitionSponsor, PermissionDenied | CompetitionSponsorNotFound>;
    readonly detachFromCompetition: (
      caller: User,
      id: string,
    ) => Effect.Effect<void, PermissionDenied | CompetitionSponsorNotFound>;
  }
>()("blikka/sponsors/SponsorsService") {
  static readonly layer = Layer.effect(
    SponsorsService,
    Effect.gen(function* () {
      const database = yield* Db;
      const storage = yield* Storage;
      const { lockCompetition } = yield* CompetitionRepo;
      const { resolveLogos } = yield* SponsorRepo;

      const { authorize, authorizeCompetition, selectAccessibleCompetitionIds, selectAccessibleOrganizationIds } =
        yield* PermissionsService;

      const removeObjectsBestEffort = Effect.fn("SponsorsService.removeObjectsBestEffort")(function* (
        keys: ReadonlyArray<string>,
      ) {
        if (keys.length === 0) {
          return;
        }

        const allKeys = keys.flatMap((key) => [key, mediaVariantObjectKey("sponsor-png", key)]);

        yield* storage.remove(allKeys).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("SponsorsService.removeObjectsFailed", {
              keys: allKeys,
              cause: String(cause),
            }),
          ),
        );
      });

      const hydrateSponsor = Effect.fn("SponsorsService.hydrateSponsor")(function* (row: RawSponsorRow) {
        const logos = yield* resolveLogos({ logoKey: row.logo_key, darkLogoKey: row.dark_logo_key });

        return {
          id: row.id,
          organization_id: row.organization_id,
          name: row.name,
          website_url: row.website_url,
          ...logos,
          logo_content_type: parseLogoContentType(row.logo_content_type),
          dark_logo_content_type: parseLogoContentType(row.dark_logo_content_type),
          created_at: row.created_at,
          updated_at: row.updated_at,
        } satisfies Sponsor;
      });

      const readableSponsor = (caller: User) =>
        and(
          inArray(sponsors.organizationId, selectAccessibleOrganizationIds(caller, "organization:read")),
          isNull(sponsors.deletedAt),
        );

      const loadWritableSponsor = Effect.fn("SponsorsService.loadWritableSponsor")(function* (
        caller: User,
        id: string,
      ): Effect.fn.Return<RawSponsorRow, PermissionDenied | SponsorNotFound> {
        const found = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(sponsorColumns)
              .from(sponsors)
              .where(and(readableSponsor(caller), eq(sponsors.id, id))),
          () => new SponsorNotFound(),
        );

        yield* authorize(caller, "organization:write", found.organization_id).pipe(
          Effect.catchTag("OrganizationNotFound", () => Effect.fail(new SponsorNotFound())),
        );

        return found;
      });

      const list = Effect.fn("SponsorsService.list")(function* (
        caller: User,
        query?: { readonly organization_id?: string } & PageParams,
      ) {
        const filters = [readableSponsor(caller)];

        if (query?.organization_id) {
          filters.push(eq(sponsors.organizationId, query.organization_id));
        }

        const where = and(...filters);

        const page = yield* database.paginate(query, {
          count: (db) => db.select({ count: count() }).from(sponsors).where(where),
          items: (db, { limit, offset }) =>
            db
              .select(sponsorColumns)
              .from(sponsors)
              .where(where)
              .orderBy(asc(sponsors.name), asc(sponsors.createdAt))
              .limit(limit)
              .offset(offset),
        });

        const items = yield* Effect.forEach(page.items, hydrateSponsor, { concurrency: 8 });

        return { items, pagination: page.pagination };
      });

      const get = Effect.fn("SponsorsService.get")(function* (caller: User, id: string) {
        const found = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(sponsorColumns)
              .from(sponsors)
              .where(and(readableSponsor(caller), eq(sponsors.id, id))),
          () => new SponsorNotFound(),
        );

        return yield* hydrateSponsor(found);
      });

      const create = Effect.fn("SponsorsService.create")(function* (caller: User, payload: SponsorCreate) {
        yield* authorize(caller, "organization:write", payload.organization_id);

        const created = yield* database.returningOne((db) =>
          db
            .insert(sponsors)
            .values({
              organizationId: payload.organization_id,
              name: payload.name,
              websiteUrl: payload.website_url ?? null,
            })
            .returning(sponsorColumns),
        );

        return yield* hydrateSponsor(created);
      });

      const update = Effect.fn("SponsorsService.update")(function* (caller: User, id: string, patch: SponsorUpdate) {
        yield* loadWritableSponsor(caller, id);

        const updated = yield* database.firstRowOrFail(
          (db) =>
            db
              .update(sponsors)
              .set({
                ...(patch.name !== undefined && { name: patch.name }),
                ...(patch.website_url !== undefined && { websiteUrl: patch.website_url }),
                updatedAt: sql`now()`,
              })
              .where(and(eq(sponsors.id, id), isNull(sponsors.deletedAt)))
              .returning(sponsorColumns),
          () => new SponsorNotFound(),
        );

        return yield* hydrateSponsor(updated);
      });

      const remove = Effect.fn("SponsorsService.remove")(function* (caller: User, id: string) {
        const current = yield* loadWritableSponsor(caller, id);

        yield* database.transaction(
          Effect.gen(function* () {
            const attachedCompetitions = yield* database.query((db) =>
              db
                .select({
                  competitionId: competitionSponsors.competitionId,
                  position: competitionSponsors.position,
                })
                .from(competitionSponsors)
                .where(eq(competitionSponsors.sponsorId, id)),
            );

            yield* database.query((db) => db.delete(competitionSponsors).where(eq(competitionSponsors.sponsorId, id)));

            // Re-compact positions for any competition this sponsor was attached to.
            yield* Effect.forEach(
              attachedCompetitions,
              (attached) =>
                database.query((db) =>
                  db
                    .update(competitionSponsors)
                    .set({ position: sql`${competitionSponsors.position} - 1`, updatedAt: sql`now()` })
                    .where(
                      and(
                        eq(competitionSponsors.competitionId, attached.competitionId),
                        gt(competitionSponsors.position, attached.position),
                      ),
                    ),
                ),
              { concurrency: 1 },
            );

            yield* database.query((db) =>
              db
                .update(topics)
                .set({ sponsorId: null, updatedAt: sql`now()` })
                .where(eq(topics.sponsorId, id)),
            );

            yield* database.query((db) =>
              db
                .update(sponsors)
                .set({
                  deletedAt: sql`now()`,
                  logoKey: null,
                  logoContentType: null,
                  logoEtag: null,
                  darkLogoKey: null,
                  darkLogoContentType: null,
                  darkLogoEtag: null,
                  updatedAt: sql`now()`,
                })
                .where(eq(sponsors.id, id)),
            );
          }),
        );

        const keysToRemove: Array<string> = [];

        if (current.logo_key) {
          keysToRemove.push(current.logo_key);
        }

        if (current.dark_logo_key) {
          keysToRemove.push(current.dark_logo_key);
        }

        yield* removeObjectsBestEffort(keysToRemove);
      });

      const prepareLogo = Effect.fn("SponsorsService.prepareLogo")(function* (
        caller: User,
        id: string,
        payload: PrepareSponsorLogoPayload,
      ) {
        const current = yield* loadWritableSponsor(caller, id);
        const assetId = crypto.randomUUID();
        const objectKey = sponsorLogoObjectKey(current.organization_id, current.id, assetId);

        const uploadUrl = yield* storage.presignPut({
          key: objectKey,
          contentType: payload.content_type,
          expiresIn: SPONSOR_LOGO_UPLOAD_TTL_SECONDS,
        });

        return {
          asset_id: assetId,
          upload_url: uploadUrl,
          content_type: payload.content_type,
          expires_in: SPONSOR_LOGO_UPLOAD_TTL_SECONDS,
        } satisfies PrepareSponsorLogoResponse;
      });

      const commitLogo = Effect.fn("SponsorsService.commitLogo")(function* (
        caller: User,
        id: string,
        payload: CommitSponsorLogoPayload,
      ) {
        const current = yield* loadWritableSponsor(caller, id);
        const objectKey = sponsorLogoObjectKey(current.organization_id, current.id, payload.asset_id);
        const head = yield* storage.head(objectKey);

        if (head === null) {
          return yield* new SponsorLogoMissing();
        }

        if (head.size <= 0) {
          yield* removeObjectsBestEffort([objectKey]);

          return yield* new SponsorLogoUnsupported();
        }

        if (head.size > MAX_SPONSOR_LOGO_BYTES) {
          yield* removeObjectsBestEffort([objectKey]);

          return yield* new SponsorLogoTooLarge();
        }

        const bytes = yield* storage.get(objectKey);

        if (bytes === null) {
          return yield* new SponsorLogoMissing();
        }

        const detectedType = inspectSponsorLogoBytes(bytes);

        if (detectedType === null) {
          yield* removeObjectsBestEffort([objectKey]);

          return yield* new SponsorLogoUnsupported();
        }

        // Normalize stored object Content-Type to the verified type and retain the updated ETag.
        const normalized =
          head.contentType !== detectedType
            ? yield* storage.put(objectKey, bytes, { contentType: detectedType })
            : null;

        const etag = normalized?.etag ?? head.etag;
        const previousKey = payload.variant === "dark" ? current.dark_logo_key : current.logo_key;

        const updated = yield* database.firstRowOrFail(
          (db) =>
            db
              .update(sponsors)
              .set(
                payload.variant === "dark"
                  ? {
                      darkLogoKey: objectKey,
                      darkLogoContentType: detectedType,
                      darkLogoEtag: etag,
                      updatedAt: sql`now()`,
                    }
                  : {
                      logoKey: objectKey,
                      logoContentType: detectedType,
                      logoEtag: etag,
                      updatedAt: sql`now()`,
                    },
              )
              .where(and(eq(sponsors.id, id), isNull(sponsors.deletedAt)))
              .returning(sponsorColumns),
          () => new SponsorNotFound(),
        );

        if (previousKey && previousKey !== objectKey) {
          yield* removeObjectsBestEffort([previousKey]);
        }

        return yield* hydrateSponsor(updated);
      });

      const removeLogo = Effect.fn("SponsorsService.removeLogo")(function* (
        caller: User,
        id: string,
        variant: SponsorLogoVariant,
      ) {
        const current = yield* loadWritableSponsor(caller, id);
        const previousKey = variant === "dark" ? current.dark_logo_key : current.logo_key;

        const updated = yield* database.firstRowOrFail(
          (db) =>
            db
              .update(sponsors)
              .set(
                variant === "dark"
                  ? {
                      darkLogoKey: null,
                      darkLogoContentType: null,
                      darkLogoEtag: null,
                      updatedAt: sql`now()`,
                    }
                  : {
                      logoKey: null,
                      logoContentType: null,
                      logoEtag: null,
                      updatedAt: sql`now()`,
                    },
              )
              .where(and(eq(sponsors.id, id), isNull(sponsors.deletedAt)))
              .returning(sponsorColumns),
          () => new SponsorNotFound(),
        );

        if (previousKey) {
          yield* removeObjectsBestEffort([previousKey]);
        }

        return yield* hydrateSponsor(updated);
      });

      const hydrateAttachment = Effect.fn("SponsorsService.hydrateAttachment")(function* (row: {
        readonly id: string;
        readonly competition_id: string;
        readonly sponsor_id: string;
        readonly position: number;
        readonly label: string;
        readonly featured: boolean;
        readonly show_on_welcome: boolean;
        readonly show_on_finished: boolean;
        readonly show_on_portal: boolean;
        readonly show_on_contact_sheet: boolean;
        readonly created_at: Date;
        readonly updated_at: Date;
        readonly sponsor: RawSponsorRow;
      }) {
        const sponsor = yield* hydrateSponsor(row.sponsor);

        return {
          id: row.id,
          competition_id: row.competition_id,
          sponsor_id: row.sponsor_id,
          position: row.position,
          label: row.label,
          featured: row.featured,
          show_on_welcome: row.show_on_welcome,
          show_on_finished: row.show_on_finished,
          show_on_portal: row.show_on_portal,
          show_on_contact_sheet: row.show_on_contact_sheet,
          sponsor,
          created_at: row.created_at,
          updated_at: row.updated_at,
        } satisfies CompetitionSponsor;
      });

      const readableAttachment = (caller: User) =>
        and(
          inArray(competitionSponsors.competitionId, selectAccessibleCompetitionIds(caller, "competitions:read")),
          isNull(sponsors.deletedAt),
        );

      const listForCompetition = Effect.fn("SponsorsService.listForCompetition")(function* (
        caller: User,
        query?: { readonly competition_id?: string } & PageParams,
      ) {
        const filters = [readableAttachment(caller)];

        if (query?.competition_id) {
          filters.push(eq(competitionSponsors.competitionId, query.competition_id));
        }

        const where = and(...filters);

        const page = yield* database.paginate(query, {
          count: (db) =>
            db
              .select({ count: count() })
              .from(competitionSponsors)
              .innerJoin(sponsors, eq(sponsors.id, competitionSponsors.sponsorId))
              .where(where),
          items: (db, { limit, offset }) =>
            db
              .select(attachmentColumns)
              .from(competitionSponsors)
              .innerJoin(sponsors, eq(sponsors.id, competitionSponsors.sponsorId))
              .where(where)
              .orderBy(asc(competitionSponsors.competitionId), asc(competitionSponsors.position))
              .limit(limit)
              .offset(offset),
        });

        const items = yield* Effect.forEach(page.items, hydrateAttachment, { concurrency: 8 });

        return { items, pagination: page.pagination };
      });

      const attachToCompetition = Effect.fn("SponsorsService.attachToCompetition")(function* (
        caller: User,
        payload: CompetitionSponsorAttach,
      ) {
        yield* authorizeCompetition(caller, "competitions:write", payload.competition_id);

        const competition = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({ id: competitions.id, organizationId: competitions.organizationId })
              .from(competitions)
              .where(and(eq(competitions.id, payload.competition_id), isNull(competitions.deletedAt))),
          () => new CompetitionNotFound(),
        );

        const sponsorRow = yield* database.firstRowOrFail(
          (db) =>
            db
              .select(sponsorColumns)
              .from(sponsors)
              .where(
                and(
                  eq(sponsors.id, payload.sponsor_id),
                  eq(sponsors.organizationId, competition.organizationId),
                  isNull(sponsors.deletedAt),
                ),
              ),
          () => new SponsorNotFound(),
        );

        const inserted = yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockCompetition(competition.id);

            if (!locked) {
              return yield* new CompetitionNotFound();
            }

            const totalRow = yield* database.firstRow((db) =>
              db
                .select({ total: count() })
                .from(competitionSponsors)
                .where(eq(competitionSponsors.competitionId, competition.id)),
            );

            const nextPosition = (totalRow?.total ?? 0) + 1;

            const rows = yield* database.queryUnique(
              (db) =>
                db
                  .insert(competitionSponsors)
                  .values({
                    competitionId: competition.id,
                    sponsorId: sponsorRow.id,
                    position: nextPosition,
                    label: payload.label ?? "",
                    featured: payload.featured ?? false,
                    showOnWelcome: payload.show_on_welcome ?? true,
                    showOnFinished: payload.show_on_finished ?? true,
                    showOnPortal: payload.show_on_portal ?? true,
                    showOnContactSheet: payload.show_on_contact_sheet ?? true,
                  })
                  .returning({
                    id: competitionSponsors.id,
                    competition_id: competitionSponsors.competitionId,
                    sponsor_id: competitionSponsors.sponsorId,
                    position: competitionSponsors.position,
                    label: competitionSponsors.label,
                    featured: competitionSponsors.featured,
                    show_on_welcome: competitionSponsors.showOnWelcome,
                    show_on_finished: competitionSponsors.showOnFinished,
                    show_on_portal: competitionSponsors.showOnPortal,
                    show_on_contact_sheet: competitionSponsors.showOnContactSheet,
                    created_at: competitionSponsors.createdAt,
                    updated_at: competitionSponsors.updatedAt,
                  }),
              {
                competition_sponsors_comp_sponsor_unique: () => new SponsorAlreadyAttached(),
              },
            );

            return rows[0]!;
          }),
        );

        return yield* hydrateAttachment({ ...inserted, sponsor: sponsorRow });
      });

      const updateAttachment = Effect.fn("SponsorsService.updateAttachment")(function* (
        caller: User,
        id: string,
        patch: CompetitionSponsorUpdate,
      ) {
        const found = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: competitionSponsors.id,
                competitionId: competitionSponsors.competitionId,
                position: competitionSponsors.position,
              })
              .from(competitionSponsors)
              .innerJoin(sponsors, eq(sponsors.id, competitionSponsors.sponsorId))
              .where(and(readableAttachment(caller), eq(competitionSponsors.id, id))),
          () => new CompetitionSponsorNotFound(),
        );

        yield* authorizeCompetition(caller, "competitions:write", found.competitionId).pipe(
          Effect.catchTag("CompetitionNotFound", () => Effect.fail(new CompetitionSponsorNotFound())),
        );

        const updatedRow = yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockCompetition(found.competitionId);

            if (!locked) {
              return yield* new CompetitionSponsorNotFound();
            }

            const current = yield* database.firstRowOrFail(
              (db) =>
                db
                  .select({ position: competitionSponsors.position })
                  .from(competitionSponsors)
                  .where(eq(competitionSponsors.id, id)),
              () => new CompetitionSponsorNotFound(),
            );

            const movePosition = (requestedPosition: number) =>
              Effect.gen(function* () {
                const totalRow = yield* database.firstRow((db) =>
                  db
                    .select({ total: count() })
                    .from(competitionSponsors)
                    .where(eq(competitionSponsors.competitionId, found.competitionId)),
                );

                const liveCount = Math.max(1, totalRow?.total ?? 1);
                const from = current.position;
                const to = Math.max(1, Math.min(requestedPosition, liveCount));

                if (to < from) {
                  yield* database.query((db) =>
                    db
                      .update(competitionSponsors)
                      .set({ position: sql`${competitionSponsors.position} + 1`, updatedAt: sql`now()` })
                      .where(
                        and(
                          eq(competitionSponsors.competitionId, found.competitionId),
                          gte(competitionSponsors.position, to),
                          lt(competitionSponsors.position, from),
                        ),
                      ),
                  );
                } else if (to > from) {
                  yield* database.query((db) =>
                    db
                      .update(competitionSponsors)
                      .set({ position: sql`${competitionSponsors.position} - 1`, updatedAt: sql`now()` })
                      .where(
                        and(
                          eq(competitionSponsors.competitionId, found.competitionId),
                          gt(competitionSponsors.position, from),
                          lte(competitionSponsors.position, to),
                        ),
                      ),
                  );
                }

                return to;
              });

            const nextPosition = patch.position === undefined ? undefined : yield* movePosition(patch.position);

            yield* database.query((db) =>
              db
                .update(competitionSponsors)
                .set({
                  ...(nextPosition !== undefined && { position: nextPosition }),
                  ...(patch.label !== undefined && { label: patch.label }),
                  ...(patch.featured !== undefined && { featured: patch.featured }),
                  ...(patch.show_on_welcome !== undefined && { showOnWelcome: patch.show_on_welcome }),
                  ...(patch.show_on_finished !== undefined && { showOnFinished: patch.show_on_finished }),
                  ...(patch.show_on_portal !== undefined && { showOnPortal: patch.show_on_portal }),
                  ...(patch.show_on_contact_sheet !== undefined && { showOnContactSheet: patch.show_on_contact_sheet }),
                  updatedAt: sql`now()`,
                })
                .where(eq(competitionSponsors.id, id)),
            );

            return yield* database.firstRowOrFail(
              (db) =>
                db
                  .select(attachmentColumns)
                  .from(competitionSponsors)
                  .innerJoin(sponsors, eq(sponsors.id, competitionSponsors.sponsorId))
                  .where(and(eq(competitionSponsors.id, id), isNull(sponsors.deletedAt))),
              () => new CompetitionSponsorNotFound(),
            );
          }),
        );

        return yield* hydrateAttachment(updatedRow);
      });

      const detachFromCompetition = Effect.fn("SponsorsService.detachFromCompetition")(function* (
        caller: User,
        id: string,
      ) {
        const found = yield* database.firstRowOrFail(
          (db) =>
            db
              .select({
                id: competitionSponsors.id,
                competitionId: competitionSponsors.competitionId,
                position: competitionSponsors.position,
              })
              .from(competitionSponsors)
              .innerJoin(sponsors, eq(sponsors.id, competitionSponsors.sponsorId))
              .where(and(readableAttachment(caller), eq(competitionSponsors.id, id))),
          () => new CompetitionSponsorNotFound(),
        );

        yield* authorizeCompetition(caller, "competitions:write", found.competitionId).pipe(
          Effect.catchTag("CompetitionNotFound", () => Effect.fail(new CompetitionSponsorNotFound())),
        );

        yield* database.transaction(
          Effect.gen(function* () {
            const locked = yield* lockCompetition(found.competitionId);

            if (!locked) {
              return;
            }

            const current = yield* database.firstRow((db) =>
              db
                .select({ position: competitionSponsors.position })
                .from(competitionSponsors)
                .where(eq(competitionSponsors.id, id)),
            );

            if (!current) {
              return;
            }

            yield* database.query((db) => db.delete(competitionSponsors).where(eq(competitionSponsors.id, id)));

            yield* database.query((db) =>
              db
                .update(competitionSponsors)
                .set({ position: sql`${competitionSponsors.position} - 1`, updatedAt: sql`now()` })
                .where(
                  and(
                    eq(competitionSponsors.competitionId, found.competitionId),
                    gt(competitionSponsors.position, current.position),
                  ),
                ),
            );
          }),
        );
      });

      return SponsorsService.of({
        list,
        get,
        create,
        update,
        remove,
        prepareLogo,
        commitLogo,
        removeLogo,
        listForCompetition,
        attachToCompetition,
        updateAttachment,
        detachFromCompetition,
      });
    }),
  );
}
