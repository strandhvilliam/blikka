import { createFileRoute } from "@tanstack/react-router";
import { LandingPage } from "@/features/landing/LandingPage.tsx";
import { m } from "@/paraglide/messages.js";

export const Route = createFileRoute("/")({
  staticData: { translated: true },
  head: () => ({
    meta: [{ title: m.landing_meta_title() }, { name: "description", content: m.landing_meta_description() }],
  }),
  component: Home,
});

function Home() {
  const { session } = Route.useRouteContext();

  return <LandingPage signedIn={session !== null} />;
}
