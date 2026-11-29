import { IconPhoto } from "@tabler/icons-react";
import { useQueryClient } from "@tanstack/react-query";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { Separator } from "@ui-sdk/react/separator";
import { authClient } from "@/api/authClient.ts";
import { sessionQuery, useSignOut } from "@/api/session.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { FormError } from "@/components/FormError.tsx";
import { GoogleMark } from "@/components/GoogleMark.tsx";
import { OTP_LENGTH, useEmailCodeSignIn } from "@/features/account/useEmailCodeSignIn.ts";
import { Wordmark } from "@/features/live/EventPage.tsx";
import { LanguageSelect } from "@/features/live/LanguageSelect.tsx";
import { m } from "@/paraglide/messages.js";

const route = getRouteApi("/portal/");

// A participant's own page across every event they've joined. Signed out, it's the way in: an emailed code or
// Google. Signing in takes over their guest registrations with the same email (ADR-0004), so they're all here.
export function PortalPage() {
  const { session } = route.useRouteContext();
  const search = route.useSearch();

  return (
    <PortalShell>
      {session ? (
        <PortalHome email={session.email} />
      ) : (
        <PortalSignIn initialEmail={search.email} callbackPath="/portal" />
      )}
    </PortalShell>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-muted">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-5 px-4 pt-2 pb-8 sm:px-5">
        <div className="flex h-12 items-center justify-between gap-4">
          <Wordmark />
          <LanguageSelect />
        </div>
        {children}
      </main>
    </div>
  );
}

export function PortalFooter({ email }: { email: string }) {
  const signOut = useSignOut();

  return (
    <div className="mt-auto flex flex-col items-center pt-4">
      <p className="text-center text-sm text-muted-foreground wrap-break-word">
        {m.live_signed_in_as()}{" "}
        <span className="inline-block max-w-full font-medium text-balance text-foreground">
          <BreakableEmail email={email} />
        </span>
      </p>
      <Button
        data-variant="ghost"
        className="h-8 px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground pointer-coarse:h-11"
        onClick={() => void signOut()}
      >
        {m.portal_sign_out()}
      </Button>
    </div>
  );
}

function PortalHome({ email }: { email: string }) {
  return (
    <section className="flex flex-1 flex-col gap-5">
      <h1 className="mt-4 px-1 text-[1.75rem] leading-tight font-semibold tracking-tight">{m.portal_title()}</h1>
      <div className="rounded-2xl bg-card ring-1 ring-foreground/[0.06] [corner-shape:squircle]">
        <EmptyState icon={IconPhoto} title={m.portal_empty_title()} description={m.portal_empty_body()} />
      </div>
      <PortalFooter email={email} />
    </section>
  );
}

// Nothing is sent until they ask: a code sent on page load would go out again on every refresh or link preview,
// and five an hour is the limit.
export function PortalSignIn({
  initialEmail,
  callbackPath,
  title,
  body,
}: {
  initialEmail?: string;
  callbackPath: string;
  title?: string;
  body?: string;
}) {
  const queryClient = useQueryClient();
  const router = useRouter();

  const { email, setEmail, otp, setOtp, otpSent, error, submitting, sendOtp, verifyOtp, changeEmail } =
    useEmailCodeSignIn({
      initialEmail,
      onSignedIn: async () => {
        await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
        await router.invalidate();
      },
    });

  const google = () =>
    void authClient.signIn.social({
      provider: "google",
      callbackURL: new URL(callbackPath, window.location.origin).href,
    });

  const errorMessage = error && (error.step === "send" ? m.portal_send_failed() : m.portal_code_failed());

  return (
    <section className="my-auto flex flex-col gap-6 rounded-2xl bg-card p-5 ring-1 ring-foreground/[0.06] [corner-shape:squircle] sm:p-6">
      {otpSent ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void verifyOtp(otp);
          }}
        >
          <div className="flex flex-col gap-1.5 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">{m.portal_check_email()}</h1>
            <p className="text-sm text-balance text-muted-foreground wrap-break-word">
              {m.portal_code_sent_to()}{" "}
              <span className="inline-block max-w-full font-medium text-foreground">
                <BreakableEmail email={email} />
              </span>
            </p>
          </div>
          <OTPInput
            aria-label={m.portal_code()}
            autoFocus
            maxLength={OTP_LENGTH}
            pattern="digits"
            value={otp}
            onValueChange={setOtp}
            onValueCommit={(code) => void verifyOtp(code)}
            disabled={submitting}
            className="self-center"
          >
            <OTPInputGroup>
              {Array.from({ length: OTP_LENGTH }, (_, i) => (
                <OTPInputSlot key={i} index={i} />
              ))}
            </OTPInputGroup>
          </OTPInput>
          <FormError>{errorMessage}</FormError>
          <div className="flex flex-col gap-2">
            <Button
              type="submit"
              data-variant="solid"
              className="h-12 text-base"
              disabled={submitting || otp.length < OTP_LENGTH}
            >
              {m.portal_verify()}
            </Button>
            <Button data-variant="ghost" className="h-11 text-sm" onClick={changeEmail}>
              {m.portal_other_email()}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="flex flex-col gap-1.5 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">{title ?? m.portal_title()}</h1>
            <p className="text-sm text-balance text-muted-foreground">{body ?? m.portal_sign_in_body()}</p>
          </div>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void sendOtp();
            }}
          >
            <Input
              type="email"
              aria-label={m.portal_email()}
              placeholder="you@example.com"
              autoComplete="email"
              required
              value={email}
              onValueChange={setEmail}
              className="h-12 text-base"
            />
            <FormError>{errorMessage}</FormError>
            <Button type="submit" data-variant="solid" className="h-12 text-base" disabled={submitting || !email}>
              {m.portal_send_code()}
            </Button>
          </form>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Separator className="flex-1" />
            {m.portal_or()}
            <Separator className="flex-1" />
          </div>
          <Button className="h-12 gap-2.5 text-base [--button-bg:var(--ui-card)]" onClick={google}>
            <GoogleMark />
            {m.live_google()}
          </Button>
          <p className="text-center text-xs text-balance text-muted-foreground">{m.live_agreeing()}</p>
        </>
      )}
    </section>
  );
}
