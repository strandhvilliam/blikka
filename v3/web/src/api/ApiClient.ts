import * as Context from "effect/Context";
import * as Layer from "effect/Layer";
import createClient, { type Client } from "openapi-fetch";
import type { paths } from "@/api.gen.ts";
import { meta } from "@/lib/meta.ts";
import type { Caller } from "./caller.ts";

export type ApiFetchClient = Client<paths>;

const hasGuestCookieHeader = (header: string | undefined, competitionId: string) => {
  if (!header) {
    return false;
  }

  const target = `blikka_guest_${competitionId}=`;

  return header.split(";").some((part) => part.trimStart().startsWith(target));
};

export class ApiClient extends Context.Service<
  ApiClient,
  {
    readonly baseUrl: string;
    readonly client: (caller?: Caller) => ApiFetchClient;
    readonly mayBeSignedIn: () => boolean;
    readonly mayHaveGuestCookie: (competitionId: string) => boolean;
  }
>()("blikka/web/api/ApiClient") {
  static layerServer(options: { readonly baseUrl: string; readonly cookie: string | null }) {
    const cookie = options.cookie ?? undefined;

    return Layer.succeed(
      ApiClient,
      ApiClient.of({
        baseUrl: options.baseUrl,
        client: (caller) => {
          const headers: Record<string, string> = {};

          if (caller?.headers.authorization) {
            headers.authorization = caller.headers.authorization;
          }

          if (cookie) {
            headers.cookie = cookie;
          }

          return createClient<paths>({
            baseUrl: options.baseUrl,
            headers,
          });
        },
        mayBeSignedIn: () => cookie !== undefined,
        mayHaveGuestCookie: (competitionId) => hasGuestCookieHeader(cookie, competitionId),
      }),
    );
  }

  static layerBrowser(baseUrl?: string) {
    const resolvedBaseUrl = baseUrl ?? meta("api-url") ?? "";

    return Layer.succeed(
      ApiClient,
      ApiClient.of({
        baseUrl: resolvedBaseUrl,
        client: (caller) => {
          const headers: Record<string, string> = {};

          if (caller?.headers.authorization) {
            headers.authorization = caller.headers.authorization;
          }

          return createClient<paths>({
            baseUrl: resolvedBaseUrl,
            headers,
            credentials: "include",
          });
        },
        mayBeSignedIn: () => true,
        mayHaveGuestCookie: () => true,
      }),
    );
  }
}
