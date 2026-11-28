import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Button } from "@ui-sdk/react/button";
import { isTryingAsGuest } from "@/api/caller.ts";
import { type LiveCompetition, stopTryingAsGuest, tryAsGuest } from "@/api/live.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { windowState } from "@/lib/window.ts";
import { Registration } from "./Registration.tsx";

const route = getRouteApi("/e/$slug");

const when = (competition: LiveCompetition) => {
  const state = windowState(competition);
  const at = (iso: string) => formatIn(iso, competition.time_zone);

  if (state === "closed") {
    return "Registration is closed.";
  }

  if (competition.opens_at && state === "not-open") {
    return `Photos from ${at(competition.opens_at)}.`;
  }

  if (competition.closes_at) {
    return `Photos until ${at(competition.closes_at)}.`;
  }

  return null;
};

export function EventPage() {
  const competition = route.useLoaderData();
  const { as } = route.useSearch();
  const navigate = useNavigate();
  // Which way to call the Api is only known in the browser, so it's undefined on the server and while hydrating.
  const asGuest = useBrowserValue(() => isTryingAsGuest(competition.id), undefined);

  useEffect(() => {
    if (as === "guest") {
      tryAsGuest(competition.id);
      void navigate({
        to: "/e/$slug",
        params: { slug: competition.slug },
        search: ({ number }) => (number ? { number } : {}),
        replace: true,
      });
    }
  }, [as, competition.id, competition.slug, navigate]);

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-8 text-center">
        {asGuest && (
          <div className="flex flex-col gap-3 rounded-xl border border-border px-4 py-3 text-start text-sm">
            <p className="text-muted-foreground">
              You're trying this event as a guest, without your account. Registering here adds a real participant.
            </p>
            <Button
              className="h-8 self-start"
              onClick={() => {
                stopTryingAsGuest(competition.id);
                window.location.reload();
              }}
            >
              Back to my account
            </Button>
          </div>
        )}
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold text-balance">{competition.name}</h1>
          {competition.description && (
            <p className="whitespace-pre-line text-muted-foreground">{competition.description}</p>
          )}
          <p className="text-sm text-muted-foreground">{when(competition)}</p>
        </div>
        {/* Not before the browser says which way to call the Api, nor before ?as=guest has been taken in. */}
        {asGuest !== undefined && as === undefined && <Registration competition={competition} />}
      </div>
    </main>
  );
}
