import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { ApiClient, ApiError, type BodyOf, type ResponseOf, trustedJson, unwrapEffect } from "./client.ts";
import { EventTag } from "./competitions.ts";

export type ExportSummary = ResponseOf<"exports.list">["items"][number];

export type ExportWithToken = ResponseOf<"exports.create">;

export type ExportScope = ExportSummary["scope"];

export type ExportLayout = ExportSummary["layout"];

export const ExportScopeSchema = Schema.Literals(["all", "class", "topic", "round", "participant"]);

export const ExportLayoutSchema = Schema.Literals(["by_participant", "by_topic"]);

export const ExportsTag = Query.Tag("exports");

export class CompetitionExportsQuery extends Query.Service<CompetitionExportsQuery>()("exports/List", {
  args: { competitionId: Schema.String },
  success: trustedJson<ReadonlyArray<ExportSummary>>(),
  error: ApiError,
  staleTime: "15 seconds",
  tags: [ExportsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapEffect(() =>
          api.client().GET("/exports/competitions/{competition_id}", {
            params: { path: { competition_id: competitionId } },
          }),
        ).pipe(Effect.map((response) => response.items));
    }),
  );
}

export class CreateExport extends Command.Service<CreateExport>()("exports/Create", {
  args: {
    competitionId: Schema.String,
    scope: ExportScopeSchema,
    scopeId: Schema.NullOr(Schema.String),
    layout: ExportLayoutSchema,
    anonymize: Schema.Boolean,
    includeContactSheets: Schema.Boolean,
    includeMetadataCsv: Schema.Boolean,
  },
  success: trustedJson<ExportWithToken>(),
  error: ApiError,
  invalidates: () => [ExportsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, scope, scopeId, layout, anonymize, includeContactSheets, includeMetadataCsv }) => {
        const body: BodyOf<"exports.create"> = {
          scope,
          scope_id: scopeId,
          layout,
          anonymize,
          include_contact_sheets: includeContactSheets,
          include_metadata_csv: includeMetadataCsv,
        };

        return unwrapEffect(() =>
          api.client().POST("/exports/competitions/{competition_id}", {
            params: { path: { competition_id: competitionId } },
            body,
          }),
        );
      };
    }),
  );
}

export class RevokeExport extends Command.Service<RevokeExport>()("exports/Revoke", {
  args: { id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [ExportsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() =>
          api.client().DELETE("/exports/{id}", {
            params: { path: { id } },
          }),
        ).pipe(Effect.asVoid);
    }),
  );
}

export const ExportsLayer = Layer.mergeAll(CompetitionExportsQuery.layer, CreateExport.layer, RevokeExport.layer);
