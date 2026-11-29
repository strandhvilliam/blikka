import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { authClient } from "@/api/authClient.ts";
import { isTryingAsGuest } from "@/api/caller.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { useSignOut } from "@/api/session.ts";
import { useMessages } from "./messages.ts";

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
  const t = useMessages();
  const { session: signedIn } = route.useRouteContext();
  const session = isTryingAsGuest(competition.id) ? null : signedIn;
  const navigate = useNavigate();
  const signOut = useSignOut();

  const start = () =>
    void navigate({
      to: "/e/$slug",
      params: { slug: competition.slug },
      search: (search) => ({ ...search, start: true }),
    });

  const google = () => {
    const back = new URL(window.location.href);

    back.searchParams.set("start", "true");
    void authClient.signIn.social({ provider: "google", callbackURL: back.href });
  };

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div className="flex flex-col gap-3">
        {session ? (
          <>
            <div className="flex items-center gap-3 rounded-xl border border-border bg-card py-2.5 ps-3 pe-2.5">
              <span
                aria-hidden
                className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium text-muted-foreground uppercase"
              >
                {(session.user.name || session.user.email).trim().charAt(0)}
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-sm font-medium wrap-anywhere">{session.user.name || session.user.email}</span>
                {session.user.name && (
                  <span className="text-sm text-muted-foreground wrap-anywhere">{session.user.email}</span>
                )}
              </div>
              <Button className="h-8 shrink-0 px-3 text-sm" onClick={() => void signOut()}>
                {t.switchAccount}
              </Button>
            </div>
            <Button data-variant="solid" className="h-12 text-base" onClick={start}>
              {t.continue}
            </Button>
          </>
        ) : (
          <>
            <Button data-variant="solid" className="h-12 text-base" onClick={start}>
              {t.guest}
            </Button>
            <Button className="h-12 gap-2.5 text-base [--button-bg:var(--ui-card)]" onClick={google}>
              <GoogleMark />
              {t.google}
            </Button>
            <p className="text-center text-xs text-muted-foreground">{t.agreeing}</p>
          </>
        )}
      </div>
    </div>
  );
}
