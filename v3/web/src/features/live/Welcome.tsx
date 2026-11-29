import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { authClient } from "@/api/authClient.ts";
import { isTryingAsGuest } from "@/api/caller.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { GoogleMark } from "@/components/GoogleMark.tsx";
import { useSignOut } from "@/api/session.ts";
import { m } from "@/paraglide/messages.js";
import { holdKeyboard } from "./keyboard.ts";
import { firstEntryStep } from "./entry.logic.ts";

const route = getRouteApi("/e/$slug/");

export function Welcome({ competition }: { competition: LiveCompetition }) {
  const { session: signedIn } = route.useRouteContext();
  const session = isTryingAsGuest(competition.id) ? null : signedIn;
  const navigate = useNavigate();
  const router = useRouter();
  const signOut = useSignOut();

  // A number from a card's QR code goes along to fill in the number step.
  const { number } = route.useSearch();

  const firstStep = (guest: boolean) =>
    firstEntryStep({
      typed: competition.reference_mode === "typed",
      guest,
      nameless: !guest && !!session && !session.name,
      hasClasses: competition.classes.length > 0,
      hasDivisions: competition.divisions.length > 0,
    });

  const start = () => {
    const step = firstStep(!session);

    if (step === "number" || step === "you") {
      holdKeyboard();
    }

    void navigate({
      to: "/e/$slug/join/$step",
      params: { slug: competition.slug, step },
      search: { number },
    });
  };

  // Google sends them on to the steps, signed in.
  const google = () => {
    const join = router.buildLocation({
      to: "/e/$slug/join/$step",
      params: { slug: competition.slug, step: firstStep(false) },
      search: { number },
    });

    void authClient.signIn.social({ provider: "google", callbackURL: new URL(join.href, window.location.origin).href });
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3">
        {session ? (
          <>
            <Button data-variant="solid" className="h-12 text-base" onClick={start}>
              {m.live_continue()}
            </Button>
            <div className="flex flex-col items-center">
              <p className="text-center text-sm text-muted-foreground wrap-break-word">
                {m.live_signed_in_as()}{" "}
                <span className="inline-block max-w-full font-medium text-balance text-foreground">
                  <BreakableEmail email={session.email} />
                </span>
              </p>
              <Button
                data-variant="ghost"
                className="h-8 px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground pointer-coarse:h-11"
                onClick={() => void signOut()}
              >
                {m.live_switch_account()}
              </Button>
            </div>
          </>
        ) : (
          <>
            <Button data-variant="solid" className="h-12 text-base" onClick={start}>
              {m.live_guest()}
            </Button>
            <Button className="h-12 gap-2.5 text-base [--button-bg:var(--ui-card)]" onClick={google}>
              <GoogleMark />
              {m.live_google()}
            </Button>
            <p className="text-center text-xs text-muted-foreground">{m.live_agreeing()}</p>
          </>
        )}
      </div>
    </div>
  );
}
