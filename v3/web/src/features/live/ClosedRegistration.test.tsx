import { afterEach, expect, test } from "bun:test";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { createAgent } from "@ui-sdk/react/agent";
import { act, type ReactNode } from "react";
import { type Mounted, mountComponent, setupDom } from "@/test/dom.ts";
import { ClosedRegistration } from "./ClosedRegistration.tsx";

setupDom();

const agent = createAgent();
let mounted: Mounted | null = null;

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
    mounted = null;
  }
});

async function mountWithRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: Outlet });
  const indexRoute = createRoute({ getParentRoute: () => rootRoute, path: "/", component: () => ui });
  const portalRoute = createRoute({ getParentRoute: () => rootRoute, path: "/portal", component: () => null });

  const portalEventRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/portal/$slug",
    component: () => null,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute, portalRoute, portalEventRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });

  await router.load();

  return mountComponent(<RouterProvider router={router} />);
}

test("ClosedRegistration prompts returning participants to sign in to the event portal", async () => {
  mounted = await mountWithRouter(
    <ClosedRegistration slug="fotomaraton-2025" signedInEmail={null} onSignOut={() => {}} />,
  );

  expect(document.body.textContent).toContain("Already entered?");
  expect(document.body.textContent).toContain("Sign in to see the photos you handed in for this event.");

  const link = document.querySelector("a");

  expect(link?.textContent).toContain("Sign in to see your photos");
  expect(link?.getAttribute("href")).toBe("/portal/fotomaraton-2025");

  const controls = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more");

  for (const control of controls) {
    expect(control.label).toBeTruthy();
  }
});

test("ClosedRegistration tells a signed-in visitor who is not entered and lets them switch account", async () => {
  let signedOut = 0;

  mounted = await mountWithRouter(
    <ClosedRegistration
      slug="fotomaraton-2025"
      signedInEmail="ada@example.com"
      onSignOut={() => {
        signedOut += 1;
      }}
    />,
  );

  expect(document.body.textContent).toContain("Signed in as");
  expect(document.body.textContent).toContain("ada@example.com");
  expect(document.body.textContent).toContain("This account isn't entered in this event.");

  const link = document.querySelector("a");

  expect(link?.textContent).toContain("Your events");
  expect(link?.getAttribute("href")).toBe("/portal");

  let result: Awaited<ReturnType<typeof agent.act>> | undefined;

  await act(async () => {
    result = await agent.act({
      steps: [{ ref: "Switch account", action: "press" }],
    });
  });

  expect(result?.ok).toBe(true);
  expect(signedOut).toBe(1);
});
