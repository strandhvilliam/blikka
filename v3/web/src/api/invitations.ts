import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect, unwrapItemsEffect } from "./client.ts";
import { MembersTag } from "./members.ts";
import { OrganizationsTag } from "./organizations.ts";

export type ReceivedInvitations = ResponseOf<"invitations.received">["items"];

export type Invitation = ResponseOf<"invitations.list">["items"][number];

export const InvitationsTag = Query.Tag("invitations");

export class InvitationsQuery extends Query.Service<InvitationsQuery>()("invitations/List", {
  args: { organizationId: Schema.String },
  success: trustedJson<Array<Invitation>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [InvitationsTag, OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/invitations", { params: { query: { organization_id: organizationId } } }),
        );
    }),
  );
}

export class ReceivedInvitationsQuery extends Query.Service<ReceivedInvitationsQuery>()("invitations/Received", {
  args: {},
  success: trustedJson<ReceivedInvitations>(),
  error: ApiError,
  staleTime: "0 millis",
  tags: [InvitationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return () => unwrapItemsEffect(() => api.client().GET("/invitations/received"));
    }),
  );
}

export const invitedBy = ({ invited_by: { name, email } }: ReceivedInvitations[number]) =>
  `Invited by ${name ? `${name} (${email})` : email}`;

export class CreateInvitation extends Command.Service<CreateInvitation>()("invitations/Create", {
  args: { organizationId: Schema.String, email: Schema.String },
  success: trustedJson<Invitation>(),
  error: ApiError,
  invalidates: () => [InvitationsTag, MembersTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId, email }) =>
        unwrapEffect(() => api.client().POST("/invitations", { body: { organization_id: organizationId, email } }));
    }),
  );
}

export class RevokeInvitation extends Command.Service<RevokeInvitation>()("invitations/Revoke", {
  args: { organizationId: Schema.String, id: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [InvitationsTag, MembersTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().DELETE("/invitations/{id}", { params: { path: { id } } })).pipe(Effect.asVoid);
    }),
  );
}

export class AcceptInvitation extends Command.Service<AcceptInvitation>()("invitations/Accept", {
  args: { id: Schema.String },
  success: trustedJson<ResponseOf<"invitations.accept">>(),
  error: ApiError,
  invalidates: () => [OrganizationsTag, InvitationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ id }) =>
        unwrapEffect(() => api.client().POST("/invitations/{id}/accept", { params: { path: { id } } }));
    }),
  );
}

export const InvitationsLayer = Layer.mergeAll(
  InvitationsQuery.layer,
  ReceivedInvitationsQuery.layer,
  CreateInvitation.layer,
  RevokeInvitation.layer,
  AcceptInvitation.layer,
);
