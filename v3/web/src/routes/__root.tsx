import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Scripts, createRootRouteWithContext, useMatches } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import type { ReactNode } from "react";
import { OverlayHost } from "@ui-sdk/react/overlays";
import { Preferences } from "@ui-sdk/react/preferences";
import { env } from "@/lib/env.ts";
import appCss from "../styles.css?url";
import { captureServerError } from "@/lib/sentry.ts";
import { sessionQuery } from "@/api/session.ts";
import { colorScheme } from "@/lib/colorScheme.ts";
import { baseLocale, getLocale } from "@/paraglide/runtime.js";
import { RouteError } from "@/components/RouteStates.tsx";

const getPublicConfig = createServerFn().handler(() => {
  const { API_URL, SENTRY_DSN, SENTRY_ENVIRONMENT } = env();

  return { apiUrl: API_URL, sentryDsn: SENTRY_DSN, sentryEnvironment: SENTRY_ENVIRONMENT };
});

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
  load: QueryClient["query"];
  loadFresh: QueryClient["query"];
}>()({
  beforeLoad: async ({ context }) => ({
    session: await context.queryClient.query(sessionQuery),
  }),
  loader: () => getPublicConfig(),
  staleTime: Infinity,
  head: ({ loaderData }) => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Blikka" },
      { name: "api-url", content: loaderData?.apiUrl },
      { name: "sentry-dsn", content: loaderData?.sentryDsn },
      { name: "sentry-environment", content: loaderData?.sentryEnvironment },
    ],
    links: [{ rel: "stylesheet", href: appCss }],
  }),
  shellComponent: RootDocument,
  errorComponent: RouteError,
  onError: captureServerError,
});

function RootDocument({ children }: { children: ReactNode }) {
  const { translated, surface } = useMatches({
    select: (matches) => ({
      translated: matches.some((match) => match.staticData.translated),
      surface: matches.findLast((match) => match.staticData.surface)?.staticData.surface,
    }),
  });

  return (
    <html lang={translated ? getLocale() : baseLocale} data-surface={surface} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <Preferences preferences={[colorScheme]}>
          {children}
          <OverlayHost />
        </Preferences>
        <Scripts />
      </body>
    </html>
  );
}
