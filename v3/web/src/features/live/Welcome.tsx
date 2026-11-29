import { getRouteApi, useNavigate, useRouter } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { authClient } from "@/api/authClient.ts";
import { isTryingAsGuest } from "@/api/caller.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { useSignOut } from "@/api/session.ts";
import { m } from "@/paraglide/messages.js";
import { holdKeyboard } from "./keyboard.ts";
import { firstEntryStep } from "./entry.logic.ts";

const route = getRouteApi("/e/$slug");

const GoogleMark = () => (
  <svg aria-hidden width="18" height="18" viewBox="0 0 18 18">
    <path
      fill="#4285F4"
      d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
    />
    <path
      fill="#34A853"
      d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"
    />
    <path
      fill="#FBBC05"
      d="M3.96 10.71A5.41 5.41 0 0 1 3.68 9c0-.6.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l3-2.33z"
    />
    <path
      fill="#EA4335"
      d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.66 3.58 9 3.58z"
    />
  </svg>
);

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
      nameless: !guest && !!session && !session.user.name,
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
                  <BreakableEmail email={session.user.email} />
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
