import type { QueryClient } from "@tanstack/react-query";
import { HeadContent, Scripts, createRootRouteWithContext } from "@tanstack/react-router";
import { createIsomorphicFn, createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import type { ReactNode } from "react";
import { Preferences } from "@ui-sdk/react/preferences";
import { env } from "@/lib/env.ts";
import appCss from "../styles.css?url";
import { captureServerError } from "@/lib/sentry.ts";
import { sessionQuery } from "@/api/session.ts";
import { colorScheme } from "@/lib/colorScheme.ts";
import { pickLocale, savedLocale } from "@/lib/locale.ts";
import { RouteError } from "@/components/RouteStates.tsx";

const getPublicConfig = createServerFn().handler(() => {
  const { API_URL, SENTRY_DSN, SENTRY_ENVIRONMENT } = env();

  return { apiUrl: API_URL, sentryDsn: SENTRY_DSN, sentryEnvironment: SENTRY_ENVIRONMENT };
});

const requestLocale = createIsomorphicFn()
  .server(() => pickLocale(savedLocale(), getRequestHeader("accept-language") ?? ""))
  .client(() => pickLocale(savedLocale(), navigator.languages.join(",")));

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
  load: QueryClient["query"];
  loadFresh: QueryClient["query"];
}>()({
  beforeLoad: async ({ context }) => ({
    session: await context.queryClient.query(sessionQuery),
    locale: requestLocale(),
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
  const locale = Route.useRouteContext({ select: (context) => context.locale });

  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <Preferences preferences={[colorScheme]}>{children}</Preferences>
        <Scripts />
      </body>
    </html>
  );
}
