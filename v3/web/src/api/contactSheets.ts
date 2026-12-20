import { type ContactSheetPreset, presetMetaOf } from "@blikka/photos/contactSheet";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { ApiClient, ApiError, type BodyOf, type ResponseOf, trustedJson, unwrapEffect } from "./client.ts";
import { EventTag } from "./competitions.ts";
import { ParticipantsTag } from "./participants.ts";

export type ContactSheet = ResponseOf<"contactSheets.generateParticipant">;

export type CompetitionContactSheetsSummary = ResponseOf<"contactSheets.competitionSummary">;

export type ParticipantContactSheetPreview = ResponseOf<"contactSheets.participantPreview">;

export type ContactSheetPreviewFrame = ParticipantContactSheetPreview["frames"][number];

export type GenerateCompetitionContactSheetsResponse = ResponseOf<"contactSheets.generateCompetition">;

export type ContactSheetDownload = ResponseOf<"contactSheets.download">;

export const ContactSheetsTag = Query.Tag("contact-sheets");

export const paperSizeLabel = (paperSize: ContactSheetPreset): string => presetMetaOf(paperSize).label;

export class CompetitionContactSheetsQuery extends Query.Service<CompetitionContactSheetsQuery>()(
  "contactSheets/CompetitionSummary",
  {
    args: { competitionId: Schema.String },
    success: trustedJson<CompetitionContactSheetsSummary>(),
    error: ApiError,
    staleTime: "10 seconds",
    tags: [ContactSheetsTag, EventTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapEffect(() =>
          api.client().GET("/contact-sheets/competitions/{competition_id}", {
            params: { path: { competition_id: competitionId } },
          }),
        );
    }),
  );
}

export class ParticipantContactSheetsQuery extends Query.Service<ParticipantContactSheetsQuery>()(
  "contactSheets/ParticipantList",
  {
    args: { competitionId: Schema.String, participantId: Schema.String },
    success: trustedJson<ReadonlyArray<ContactSheet>>(),
    error: ApiError,
    staleTime: "10 seconds",
    tags: [ContactSheetsTag, ParticipantsTag, EventTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapEffect(() =>
          api.client().GET("/contact-sheets/participants/{participant_id}", {
            params: { path: { participant_id: participantId } },
          }),
        ).pipe(Effect.map((response) => response.items));
    }),
  );
}

export class ParticipantContactSheetPreviewQuery extends Query.Service<ParticipantContactSheetPreviewQuery>()(
  "contactSheets/ParticipantPreview",
  {
    args: { competitionId: Schema.String, participantId: Schema.String },
    success: trustedJson<ParticipantContactSheetPreview>(),
    error: ApiError,
    staleTime: "30 seconds",
    tags: [ContactSheetsTag, ParticipantsTag, EventTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapEffect(() =>
          api.client().GET("/contact-sheets/participants/{participant_id}/preview", {
            params: { path: { participant_id: participantId } },
          }),
        );
    }),
  );
}

export class LiveParticipantContactSheetsQuery extends Query.Service<LiveParticipantContactSheetsQuery>()(
  "contactSheets/LiveParticipantList",
  {
    args: { participantId: Schema.String },
    success: trustedJson<ReadonlyArray<ContactSheet>>(),
    error: ApiError,
    staleTime: "15 seconds",
    tags: [ContactSheetsTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapEffect(() =>
          api.client().GET("/live/contact-sheets/participants/{participant_id}", {
            params: { path: { participant_id: participantId } },
          }),
        ).pipe(Effect.map((response) => response.items));
    }),
  );
}

export class GenerateCompetitionContactSheets extends Command.Service<GenerateCompetitionContactSheets>()(
  "contactSheets/GenerateCompetition",
  {
    args: {
      competitionId: Schema.String,
      onlyFailed: Schema.optional(Schema.Boolean),
      onlyStale: Schema.optional(Schema.Boolean),
    },
    success: trustedJson<GenerateCompetitionContactSheetsResponse>(),
    error: ApiError,
    invalidates: () => [ContactSheetsTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, onlyFailed, onlyStale }) => {
        const body: BodyOf<"contactSheets.generateCompetition"> =
          onlyFailed !== undefined && onlyStale !== undefined
            ? { only_failed: onlyFailed, only_stale: onlyStale }
            : onlyFailed !== undefined
              ? { only_failed: onlyFailed }
              : onlyStale !== undefined
                ? { only_stale: onlyStale }
                : {};

        return unwrapEffect(() =>
          api.client().POST("/contact-sheets/competitions/{competition_id}/generate", {
            params: { path: { competition_id: competitionId } },
            body,
          }),
        );
      };
    }),
  );
}

export class GenerateParticipantContactSheet extends Command.Service<GenerateParticipantContactSheet>()(
  "contactSheets/GenerateParticipant",
  {
    args: {
      participantId: Schema.String,
    },
    success: trustedJson<ContactSheet>(),
    error: ApiError,
    invalidates: () => [ContactSheetsTag],
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapEffect(() =>
          api.client().POST("/contact-sheets/participants/{participant_id}/generate", {
            params: { path: { participant_id: participantId } },
          }),
        );
    }),
  );
}

export class GetContactSheetDownload extends Command.Service<GetContactSheetDownload>()("contactSheets/Download", {
  args: { id: Schema.String },
  success: trustedJson<ContactSheetDownload>(),
  error: ApiError,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() =>
          api.client().GET("/contact-sheets/{id}/download", {
            params: { path: { id } },
          }),
        );
    }),
  );
}

export class GetLiveContactSheetDownload extends Command.Service<GetLiveContactSheetDownload>()(
  "contactSheets/LiveDownload",
  {
    args: { id: Schema.String },
    success: trustedJson<ContactSheetDownload>(),
    error: ApiError,
  },
) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() =>
          api.client().GET("/live/contact-sheets/{id}/download", {
            params: { path: { id } },
          }),
        );
    }),
  );
}

export const ContactSheetsLayer = Layer.mergeAll(
  CompetitionContactSheetsQuery.layer,
  ParticipantContactSheetsQuery.layer,
  ParticipantContactSheetPreviewQuery.layer,
  GenerateCompetitionContactSheets.layer,
  GenerateParticipantContactSheet.layer,
  GetContactSheetDownload.layer,
);

export const LiveContactSheetsLayer = Layer.mergeAll(
  LiveParticipantContactSheetsQuery.layer,
  GetLiveContactSheetDownload.layer,
);
