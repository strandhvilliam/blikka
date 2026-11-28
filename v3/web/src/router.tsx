import { QueryClient } from "@tanstack/react-query";
import { createRouter, notFound, redirect } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { ApiError } from "./api/client.ts";
import { markSignedOut } from "./api/session.ts";
import { RouteError, RouteNotFound, RoutePending } from "./components/RouteStates.tsx";
import { routeTree } from "./routeTree.gen";

const routeApiErrors = async <T,>(queryClient: QueryClient, loading: Promise<T>) => {
  try {
    return await loading;
  } catch (error) {
    const status = error instanceof ApiError ? error.status : undefined;
    const missingOrNotAnId = status === 404 || status === 400;
    const signedOut = status === 401;

    if (missingOrNotAnId) {
      throw notFound();
    }

    if (signedOut) {
      markSignedOut(queryClient);

      throw redirect({ to: "/login" });
    }

    throw error;
  }
};

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failures, error) => !(error instanceof ApiError && error.status < 500) && failures < 3,
      },
    },
  });

  const load: QueryClient["query"] = (options) =>
    routeApiErrors(queryClient, queryClient.query({ ...options, staleTime: "static" }));

  const loadFresh: QueryClient["query"] = (options) =>
    routeApiErrors(queryClient, queryClient.query({ ...options, staleTime: 0 }));

  const router = createRouter({
    routeTree,
    context: { queryClient, load, loadFresh },
    scrollRestoration: true,
    defaultPreload: "intent",
    // The query cache decides what is fresh, not the router.
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: RoutePending,
    defaultErrorComponent: RouteError,
    defaultNotFoundComponent: RouteNotFound,
  });

  setupRouterSsrQueryIntegration({ router, queryClient });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
