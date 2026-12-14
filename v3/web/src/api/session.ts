import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Query from "effect/ui/Query";
import { authClient } from "./authClient.ts";
import { ApiClient, ApiError, type ResponseOf, trustedJson, unwrapEffect } from "./client.ts";

export type SessionUser = ResponseOf<"users.me">;

export const SessionTag = Query.Tag("session");

export class SessionQuery extends Query.Service<SessionQuery>()("session/Get", {
  args: {},
  success: trustedJson<SessionUser | null>(),
  error: ApiError,
  staleTime: "5 minutes",
  tags: [SessionTag],
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return () =>
        Effect.gen(function* () {
          if (!api.mayBeSignedIn()) {
            return null;
          }

          const result = yield* Effect.tryPromise({
            try: () => api.client().GET("/users/me"),
            catch: (cause) => ApiError.network(cause instanceof Error ? cause : new Error(String(cause))),
          });

          if (result.response.status === 401) {
            return null;
          }

          return yield* unwrapEffect(() => Promise.resolve(result));
        });
    }),
  );
}

export class SignInProvidersQuery extends Query.Service<SignInProvidersQuery>()("session/Providers", {
  args: {},
  success: Schema.Array(Schema.String),
  error: ApiError,
  staleTime: "5 minutes",
  server: false,
  tags: [SessionTag],
}) {
  static readonly layer = this.toLayer(() =>
    Effect.tryPromise({
      try: async () => {
        const { data, error } = await authClient.listAccounts();

        if (error) {
          throw new Error(error.message ?? "Could not load sign-in providers");
        }

        return data.map((account) => account.providerId);
      },
      catch: (cause) => ApiError.network(cause instanceof Error ? cause : new Error(String(cause))),
    }),
  );
}

export class SignOutCommand extends Command.Service<SignOutCommand>()("session/SignOut", {
  args: {},
  success: Schema.Void,
  invalidates: () => [SessionTag],
}) {
  static readonly layer = this.toLayer(() =>
    Effect.tryPromise({
      try: async () => {
        await authClient.signOut();
      },
      catch: () => undefined,
    }).pipe(Effect.ignore),
  );
}

export const SessionLayer = Layer.mergeAll(SessionQuery.layer, SignInProvidersQuery.layer, SignOutCommand.layer);
