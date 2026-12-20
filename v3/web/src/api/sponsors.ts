import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import * as UiSchema from "effect/ui/UiSchema";
import { putPresignedFile } from "@/lib/uploadTransfer.ts";
import {
  ApiClient,
  ApiError,
  type BodyOf,
  type ResponseOf,
  trustedJson,
  unwrapEffect,
  unwrapItemsEffect,
} from "./client.ts";
import { EventTag } from "./competitions.ts";
import { ContactSheetsTag } from "./contactSheets.ts";

export type Sponsor = ResponseOf<"sponsors.list">["items"][number];

export type CompetitionSponsor = ResponseOf<"competitionSponsors.list">["items"][number];

export type SponsorLogoVariant = "light" | "dark";

export type SponsorLogoContentType = "image/svg+xml" | "image/png" | "image/webp" | "image/jpeg";

export const SponsorLogoMutation = UiSchema.TaggedEnum({
  Keep: {},
  Remove: {},
  Upload: {
    contentType: Schema.Literals(["image/svg+xml", "image/png", "image/webp", "image/jpeg"]),
    file: Schema.instanceOf(File),
  },
});

export type SponsorLogoMutation = typeof SponsorLogoMutation.Type;

export type SaveSponsorResult = {
  readonly sponsor: Sponsor;
  readonly logoError: ApiError | null;
};

const uploadSponsorLogo = Effect.fn("sponsors/uploadSponsorLogo")(function* (
  api: ApiClient["Service"],
  args: {
    readonly sponsorId: string;
    readonly variant: SponsorLogoVariant;
    readonly contentType: SponsorLogoContentType;
    readonly file: File;
  },
) {
  const prepared = yield* unwrapEffect(() =>
    api.client().POST("/sponsors/{id}/logo/prepare", {
      params: { path: { id: args.sponsorId } },
      body: { variant: args.variant, content_type: args.contentType },
    }),
  );

  yield* putPresignedFile({
    url: prepared.upload_url,
    file: args.file,
    contentType: prepared.content_type,
    onProgress: () => undefined,
  }).pipe(
    Effect.tapError((error) => Effect.logError("sponsors/UploadLogo.putFailed", error)),
    Effect.mapError(() => new ApiError({ status: 0, tag: "SponsorLogoUploadFailed", detail: "Logo upload failed" })),
  );

  return yield* unwrapEffect(() =>
    api.client().POST("/sponsors/{id}/logo/commit", {
      params: { path: { id: args.sponsorId } },
      body: { variant: args.variant, asset_id: prepared.asset_id },
    }),
  );
});

const applyLogoMutation = (
  api: ApiClient["Service"],
  sponsorId: string,
  variant: SponsorLogoVariant,
  mutation: SponsorLogoMutation,
): Effect.Effect<Sponsor | null, ApiError> =>
  Match.value(mutation).pipe(
    Match.tag("Keep", () => Effect.succeed(null)),
    Match.tag("Remove", () =>
      unwrapEffect(() =>
        api.client().DELETE("/sponsors/{id}/logo/{variant}", {
          params: { path: { id: sponsorId, variant } },
        }),
      ),
    ),
    Match.tag("Upload", ({ contentType, file }) => uploadSponsorLogo(api, { sponsorId, variant, contentType, file })),
    Match.exhaustive,
  );

export const SponsorsTag = Query.Tag("sponsors");

export const CompetitionSponsorsTag = Query.Tag("competition-sponsors");

export class SponsorsQuery extends Query.Service<SponsorsQuery>()("sponsors/List", {
  args: { organizationId: Schema.String },
  success: trustedJson<Array<Sponsor>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [SponsorsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/sponsors", { params: { query: { organization_id: organizationId, limit: "100" } } }),
        );
    }),
  );
}

export class CreateSponsor extends Command.Service<CreateSponsor>()("sponsors/Create", {
  args: { body: trustedJson<BodyOf<"sponsors.create">>() },
  success: trustedJson<Sponsor>(),
  error: ApiError,
  invalidates: () => [SponsorsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ body }) => unwrapEffect(() => api.client().POST("/sponsors", { body }));
    }),
  );
}

export class UpdateSponsor extends Command.Service<UpdateSponsor>()("sponsors/Update", {
  args: { id: Schema.String, body: trustedJson<BodyOf<"sponsors.update">>() },
  success: trustedJson<Sponsor>(),
  error: ApiError,
  invalidates: () => [SponsorsTag, CompetitionSponsorsTag, ContactSheetsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, body }) =>
        unwrapEffect(() => api.client().PATCH("/sponsors/{id}", { params: { path: { id } }, body }));
    }),
  );
}

export class DeleteSponsor extends Command.Service<DeleteSponsor>()("sponsors/Delete", {
  args: { id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [SponsorsTag, CompetitionSponsorsTag, ContactSheetsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/sponsors/{id}", { params: { path: { id } } })).pipe(Effect.asVoid);
    }),
  );
}

export class UploadSponsorLogo extends Command.Service<UploadSponsorLogo>()("sponsors/UploadLogo", {
  args: {
    sponsorId: Schema.String,
    variant: Schema.Literals(["light", "dark"]),
    contentType: Schema.Literals(["image/svg+xml", "image/png", "image/webp", "image/jpeg"]),
    file: Schema.instanceOf(File),
  },
  success: trustedJson<Sponsor>(),
  error: ApiError,
  invalidates: () => [SponsorsTag, CompetitionSponsorsTag, ContactSheetsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return (args) => uploadSponsorLogo(api, args);
    }),
  );
}

export class SaveSponsor extends Command.Service<SaveSponsor>()("sponsors/Save", {
  args: {
    id: Schema.NullOr(Schema.String),
    organizationId: Schema.String,
    name: Schema.String,
    websiteUrl: Schema.NullOr(Schema.String),
    lightLogo: SponsorLogoMutation,
    darkLogo: SponsorLogoMutation,
  },
  success: trustedJson<SaveSponsorResult>(),
  error: ApiError,
  invalidates: () => [SponsorsTag, CompetitionSponsorsTag, ContactSheetsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return Effect.fn("sponsors/Save")(function* ({ id, organizationId, name, websiteUrl, lightLogo, darkLogo }) {
        const saved =
          id === null
            ? yield* unwrapEffect(() =>
                api.client().POST("/sponsors", {
                  body: { organization_id: organizationId, name, website_url: websiteUrl },
                }),
              )
            : yield* unwrapEffect(() =>
                api.client().PATCH("/sponsors/{id}", {
                  params: { path: { id } },
                  body: { name, website_url: websiteUrl },
                }),
              );

        const afterLight: SaveSponsorResult = yield* applyLogoMutation(api, saved.id, "light", lightLogo).pipe(
          Effect.match({
            onSuccess: (next): SaveSponsorResult => ({ sponsor: next ?? saved, logoError: null }),
            onFailure: (error): SaveSponsorResult => ({ sponsor: saved, logoError: error }),
          }),
        );

        const afterDark: SaveSponsorResult = yield* applyLogoMutation(
          api,
          afterLight.sponsor.id,
          "dark",
          darkLogo,
        ).pipe(
          Effect.match({
            onSuccess: (next): SaveSponsorResult => ({
              sponsor: next ?? afterLight.sponsor,
              logoError: afterLight.logoError,
            }),
            onFailure: (error): SaveSponsorResult => ({
              sponsor: afterLight.sponsor,
              logoError: afterLight.logoError ?? error,
            }),
          }),
        );

        return afterDark;
      });
    }),
  );
}

export class DeleteSponsorLogo extends Command.Service<DeleteSponsorLogo>()("sponsors/DeleteLogo", {
  args: {
    sponsorId: Schema.String,
    variant: Schema.Literals(["light", "dark"]),
  },
  success: trustedJson<Sponsor>(),
  error: ApiError,
  invalidates: () => [SponsorsTag, CompetitionSponsorsTag, ContactSheetsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ sponsorId, variant }) =>
        unwrapEffect(() =>
          api.client().DELETE("/sponsors/{id}/logo/{variant}", {
            params: { path: { id: sponsorId, variant } },
          }),
        );
    }),
  );
}

export class CompetitionSponsorsQuery extends Query.Service<CompetitionSponsorsQuery>()("competitionSponsors/List", {
  args: { competitionId: Schema.String },
  success: trustedJson<Array<CompetitionSponsor>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [CompetitionSponsorsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapItemsEffect(() =>
          api
            .client()
            .GET("/competition-sponsors", { params: { query: { competition_id: competitionId, limit: "100" } } }),
        );
    }),
  );
}

export class AttachCompetitionSponsor extends Command.Service<AttachCompetitionSponsor>()(
  "competitionSponsors/Attach",
  {
    args: { body: trustedJson<BodyOf<"competitionSponsors.attach">>() },
    success: trustedJson<CompetitionSponsor>(),
    error: ApiError,
    invalidates: () => [CompetitionSponsorsTag, ContactSheetsTag, EventTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ body }) => unwrapEffect(() => api.client().POST("/competition-sponsors", { body }));
    }),
  );
}

export class UpdateCompetitionSponsor extends Command.Service<UpdateCompetitionSponsor>()(
  "competitionSponsors/Update",
  {
    args: { id: Schema.String, body: trustedJson<BodyOf<"competitionSponsors.update">>() },
    success: trustedJson<CompetitionSponsor>(),
    error: ApiError,
    invalidates: () => [CompetitionSponsorsTag, ContactSheetsTag, EventTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id, body }) =>
        unwrapEffect(() => api.client().PATCH("/competition-sponsors/{id}", { params: { path: { id } }, body }));
    }),
  );
}

export class DetachCompetitionSponsor extends Command.Service<DetachCompetitionSponsor>()(
  "competitionSponsors/Detach",
  {
    args: { id: Schema.String },
    success: Schema.Void,
    error: ApiError,
    invalidates: () => [CompetitionSponsorsTag, ContactSheetsTag, EventTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/competition-sponsors/{id}", { params: { path: { id } } })).pipe(
          Effect.asVoid,
        );
    }),
  );
}

export const SponsorsLayer = Layer.mergeAll(
  SponsorsQuery.layer,
  CreateSponsor.layer,
  UpdateSponsor.layer,
  DeleteSponsor.layer,
  SaveSponsor.layer,
  UploadSponsorLogo.layer,
  DeleteSponsorLogo.layer,
  CompetitionSponsorsQuery.layer,
  AttachCompetitionSponsor.layer,
  UpdateCompetitionSponsor.layer,
  DetachCompetitionSponsor.layer,
);
