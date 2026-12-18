import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect } from "./client.ts";
import { EventTag } from "./competitions.ts";
import { ParticipantsTag } from "./participants.ts";

export type ParticipantValidation = ResponseOf<"validations.getParticipant">;

export type PersistedValidationFinding = ParticipantValidation["findings"][number];

export const ValidationsTag = Query.Tag("validations");

export class ParticipantValidationQuery extends Query.Service<ParticipantValidationQuery>()("validations/Participant", {
  args: { competitionId: Schema.String, participantId: Schema.String },
  success: trustedJson<ParticipantValidation>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [ValidationsTag, ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ participantId }) =>
        unwrapEffect(() =>
          api.client().GET("/validations/participants/{participant_id}", {
            params: { path: { participant_id: participantId } },
          }),
        );
    }),
  );
}

export class OverruleValidationFinding extends Command.Service<OverruleValidationFinding>()("validations/Overrule", {
  args: {
    findingId: Schema.String,
    overruled: Schema.Boolean,
  },
  success: trustedJson<PersistedValidationFinding>(),
  error: ApiError,
  invalidates: () => [ValidationsTag, ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ findingId, overruled }) =>
        unwrapEffect(() =>
          api.client().PATCH("/validations/findings/{id}", {
            params: { path: { id: findingId } },
            body: { overruled },
          }),
        );
    }),
  );
}

export class RerunCompetitionValidation extends Command.Service<RerunCompetitionValidation>()("validations/Rerun", {
  args: { competitionId: Schema.String },
  success: Schema.Struct({ revalidated: Schema.Number }),
  error: ApiError,
  invalidates: () => [ValidationsTag, ParticipantsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapEffect(() =>
          api.client().POST("/validations/competitions/{competition_id}/run", {
            params: { path: { competition_id: competitionId } },
          }),
        );
    }),
  );
}

export const ValidationsLayer = Layer.mergeAll(
  ParticipantValidationQuery.layer,
  OverruleValidationFinding.layer,
  RerunCompetitionValidation.layer,
);
