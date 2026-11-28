import { getRouteApi, useNavigate } from "@tanstack/react-router";
import { useSelector } from "@xstate/store-react";
import { useRef } from "react";
import { IconCheck } from "@tabler/icons-react";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { authClient } from "@/api/authClient.ts";
import { isTryingAsGuest } from "@/api/caller.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { useSignOut } from "@/api/session.ts";
import { FormError } from "@/components/FormError.tsx";
import { useMessages } from "./messages.ts";
import type { RegistrationStore } from "./registration.store.ts";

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

export function Welcome({ competition, store }: { competition: LiveCompetition; store: RegistrationStore }) {
  const t = useMessages();
  const { session: signedIn } = route.useRouteContext();
  const session = isTryingAsGuest(competition.id) ? null : signedIn;
  const navigate = useNavigate();
  const signOut = useSignOut();
  const checkbox = useRef<HTMLButtonElement>(null);
  const termsRow = useRef<HTMLLabelElement>(null);
  const accepted = useSelector(store, (snapshot) => snapshot.context.termsAccepted);
  const missed = useSelector(store, (snapshot) => snapshot.context.termsMissed);

  const pointAtTerms = () => {
    checkbox.current?.focus();

    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      termsRow.current?.animate(
        { transform: ["translateX(0)", "translateX(-3px)", "translateX(3px)", "translateX(-2px)", "translateX(0)"] },
        { duration: 280, easing: "ease-out" },
      );
    }
  };

  const proceed = (go: () => void) => store.trigger.proceeded({ go, pointAtTerms });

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
        <label
          ref={termsRow}
          className="flex min-h-13 cursor-pointer items-center gap-3 rounded-xl bg-muted px-3.5 py-3 font-medium sm:min-h-14 sm:px-4 has-aria-invalid:text-destructive"
        >
          <Checkbox
            ref={checkbox}
            className="mt-0! size-6 rounded-md data-checked:border-foreground data-checked:bg-foreground data-checked:text-background"
            checked={accepted}
            aria-invalid={missed && !accepted ? true : undefined}
            onCheckedChange={(next) => store.trigger.termsChanged({ accepted: next === true })}
          >
            <CheckboxIndicator>
              <IconCheck aria-hidden />
            </CheckboxIndicator>
          </Checkbox>
          {t.terms}
        </label>
        <FormError className="px-1">{missed && !accepted && t.termsMissing}</FormError>
        {session ? (
          <>
            <Button data-variant="solid" className="h-12 text-base" onClick={() => proceed(start)}>
              <span className="truncate">{t.continueAs(session.user.name || session.user.email)}</span>
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              {t.notYou}{" "}
              <button
                type="button"
                className="underline underline-offset-4 hover:text-foreground"
                onClick={() => void signOut()}
              >
                {t.signOut}
              </button>
            </p>
          </>
        ) : (
          <>
            <Button data-variant="solid" className="h-12 text-base" onClick={() => proceed(start)}>
              {t.guest}
            </Button>
            <Button className="h-12 gap-2.5 text-base [--button-bg:var(--ui-card)]" onClick={() => proceed(google)}>
              <GoogleMark />
              {t.google}
            </Button>
            <p className="text-center text-sm text-muted-foreground">{t.guestKept}</p>
          </>
        )}
      </div>
    </div>
  );
}
