import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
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
import { RoundsTag } from "./rounds.ts";

export type Juror = ResponseOf<"jurors.get">;

export type JurorBallot = Juror["ballots"][number];

export type JurorVoteEntry = ResponseOf<"jurors.votes">["items"][number];

export type JurorCreate = BodyOf<"jurors.invite">;

export type JurorUpdate = BodyOf<"jurors.update">;

export type JurorAssignment = NonNullable<JurorCreate["assignments"]>[number];

export const JurorsTag = Query.Tag("jurors");

export class JurorsQuery extends Query.Service<JurorsQuery>()("jurors/List", {
  args: { competitionId: Schema.String },
  success: trustedJson<Array<Juror>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [JurorsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId }) =>
        unwrapItemsEffect(() => api.client().GET("/jurors", { params: { query: { competition_id: competitionId } } }));
    }),
  );
}

export class JurorVotesQuery extends Query.Service<JurorVotesQuery>()("jurors/Votes", {
  args: { jurorId: Schema.String },
  success: trustedJson<Array<JurorVoteEntry>>(),
  error: ApiError,
  staleTime: "15 seconds",
  tags: [JurorsTag, RoundsTag, EventTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ jurorId }) =>
        unwrapItemsEffect(() => api.client().GET("/jurors/{id}/votes", { params: { path: { id: jurorId } } }));
    }),
  );
}

export class InviteJuror extends Command.Service<InviteJuror>()("jurors/Invite", {
  args: { competitionId: Schema.String, body: trustedJson<Omit<JurorCreate, "competition_id">>() },
  success: trustedJson<ResponseOf<"jurors.invite">>(),
  error: ApiError,
  invalidates: () => [JurorsTag, RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, body }) =>
        unwrapEffect(() => api.client().POST("/jurors", { body: { competition_id: competitionId, ...body } }));
    }),
  );
}

export class UpdateJuror extends Command.Service<UpdateJuror>()("jurors/Update", {
  args: { competitionId: Schema.String, jurorId: Schema.String, body: trustedJson<JurorUpdate>() },
  success: trustedJson<Juror>(),
  error: ApiError,
  invalidates: () => [JurorsTag, RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ jurorId, body }) =>
        unwrapEffect(() => api.client().PATCH("/jurors/{id}", { params: { path: { id: jurorId } }, body }));
    }),
  );
}

export class RenewJurorLink extends Command.Service<RenewJurorLink>()("jurors/RenewLink", {
  args: { competitionId: Schema.String, jurorId: Schema.String },
  success: trustedJson<ResponseOf<"jurors.renewToken">>(),
  error: ApiError,
  invalidates: () => [JurorsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ jurorId }) =>
        unwrapEffect(() => api.client().POST("/jurors/{id}/token", { params: { path: { id: jurorId } } }));
    }),
  );
}

export class RevokeJuror extends Command.Service<RevokeJuror>()("jurors/Revoke", {
  args: { competitionId: Schema.String, jurorId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [JurorsTag, RoundsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ jurorId }) =>
        unwrapEffect(() => api.client().DELETE("/jurors/{id}", { params: { path: { id: jurorId } } })).pipe(
          Effect.asVoid,
        );
    }),
  );
}

export const jurorLink = (token: string) =>
  typeof window === "undefined" ? `/judge/${token}` : `${window.location.origin}/judge/${token}`;

export const JurorsLayer = Layer.mergeAll(
  JurorsQuery.layer,
  JurorVotesQuery.layer,
  InviteJuror.layer,
  UpdateJuror.layer,
  RenewJurorLink.layer,
  RevokeJuror.layer,
);
