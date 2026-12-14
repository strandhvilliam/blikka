import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect, unwrapItemsEffect } from "./client.ts";
import { OrganizationsQuery, OrganizationsTag } from "./organizations.ts";

export type Member = ResponseOf<"members.list">["items"][number];

export const MembersTag = Query.Tag("members");

export class MembersQuery extends Query.Service<MembersQuery>()("members/List", {
  args: { organizationId: Schema.String },
  success: trustedJson<Array<Member>>(),
  error: ApiError,
  staleTime: "30 seconds",
  tags: [MembersTag, OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId }) =>
        unwrapItemsEffect(() =>
          api.client().GET("/members", { params: { query: { organization_id: organizationId } } }),
        );
    }),
  );
}

export class TransferOwnership extends Command.Service<TransferOwnership>()("members/TransferOwnership", {
  args: { organizationId: Schema.String, memberId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [MembersTag, OrganizationsTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ organizationId, memberId }) =>
        unwrapEffect(() =>
          api.client().POST("/organizations/{id}/transfer-ownership", {
            params: { path: { id: organizationId } },
            body: { member_id: memberId },
          }),
        ).pipe(Effect.asVoid);
    }),
  );
}

const removeMemberEffect = (api: ApiClient["Service"], memberId: string) =>
  Effect.tryPromise({
    try: async () => {
      const { response } = await api.client().DELETE("/members/{id}", {
        params: { path: { id: memberId } },
      });

      if (!response.ok && response.status !== 404) {
        throw ApiError.fromResponse(response);
      }
    },
    catch: (cause) =>
      cause instanceof ApiError ? cause : ApiError.network(cause instanceof Error ? cause : new Error(String(cause))),
  });

export class RemoveMember extends Command.Service<RemoveMember>()("members/Remove", {
  args: { organizationId: Schema.String, memberId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: ({ organizationId }) => [MembersQuery.entry({ organizationId })],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ memberId }) => removeMemberEffect(api, memberId);
    }),
  );
}

export class LeaveOrganization extends Command.Service<LeaveOrganization>()("members/Leave", {
  args: { memberId: Schema.String },
  success: Schema.Void,
  error: ApiError,
  invalidates: () => [OrganizationsQuery.entry({})],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ memberId }) => removeMemberEffect(api, memberId);
    }),
  );
}

export const MembersLayer = Layer.mergeAll(
  MembersQuery.layer,
  TransferOwnership.layer,
  RemoveMember.layer,
  LeaveOrganization.layer,
);
