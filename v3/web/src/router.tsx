import { QueryClient } from "@tanstack/react-query";
import { createRouter, notFound, redirect } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import { ApiError } from "./api/client.ts";
import { RouteError, RouteNotFound, RoutePending } from "./components/RouteStates.tsx";
import { routeTree } from "./routeTree.gen";

// What a loader does with an Api error: a missing thing, or an id that isn't one, is the not found page, and a
// signed-out caller goes to sign in. Anything else reaches the route's error component.
const routed = async <T,>(loading: Promise<T>) => {
  try {
    return await loading;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 404 || error.status === 400)) {
      throw notFound();
    }

    if (error instanceof ApiError && error.status === 401) {
      throw redirect({ to: "/login" });
    }

    throw error;
  }
};

export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        // Long enough that a page preloaded on hover isn't fetched again on the click, and that hydration doesn't
        // repeat what the server just fetched. Pages that follow an event live set their own refetchInterval.
        staleTime: 30_000,
        // The Api's own answers (not found, not allowed) don't change on a second try.
        retry: (failures, error) => !(error instanceof ApiError && error.status < 500) && failures < 3,
      },
    },
  });

  // Loaders fill the cache through this, so every Api error is routed the same way.
  const load: QueryClient["ensureQueryData"] = (options) => routed(queryClient.ensureQueryData(options));

  const router = createRouter({
    routeTree,
    context: { queryClient, load },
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
