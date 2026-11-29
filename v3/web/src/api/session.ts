import { type QueryClient, queryOptions, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { api, unwrap } from "./client.ts";
import { authClient } from "./authClient.ts";

const mayBeSignedIn = createIsomorphicFn()
  .server(() => getRequestHeader("cookie") !== undefined)
  .client(() => true);

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async () => {
    if (!mayBeSignedIn()) {
      return null;
    }

    const result = await api().GET("/users/me");

    if (result.response.status === 401) {
      return null;
    }

    return unwrap(result);
  },
  staleTime: 5 * 60 * 1000,
});

export const markSignedOut = (client: QueryClient) => client.setQueryData(sessionQuery.queryKey, null);

export function useSignOut() {
  const queryClient = useQueryClient();
  const router = useRouter();

  return async () => {
    await authClient.signOut();
    queryClient.clear();
    await router.invalidate();
  };
}

// How the signed-in person signs in, from Better Auth's account rows: "google", or "credential" for an email code.
export const signInProvidersQuery = queryOptions({
  queryKey: ["session", "providers"],
  queryFn: async () => {
    const { data, error } = await authClient.listAccounts();

    if (error) {
      throw error;
    }

    return data.map((account) => account.providerId);
  },
  staleTime: 5 * 60 * 1000,
});
