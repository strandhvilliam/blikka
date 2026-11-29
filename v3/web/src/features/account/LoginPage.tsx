import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { Separator } from "@ui-sdk/react/separator";
import { authClient } from "@/api/authClient.ts";
import { sessionQuery } from "@/api/session.ts";
import { FormError } from "@/components/FormError.tsx";
import { OTP_LENGTH, useEmailCodeSignIn } from "./useEmailCodeSignIn.ts";

export function LoginPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();

  const { email, setEmail, otp, setOtp, otpSent, error, submitting, sendOtp, verifyOtp, changeEmail } =
    useEmailCodeSignIn({
      onSignedIn: async () => {
        await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
        await router.invalidate();
        await navigate({ to: "/dashboard" });
      },
    });

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-6 text-center">
        {otpSent ? (
          <form
            className="flex flex-col gap-6"
            onSubmit={(e) => {
              e.preventDefault();
              verifyOtp(otp);
            }}
          >
            <div className="flex flex-col gap-2">
              <h1 className="text-2xl font-semibold">Check your email</h1>
              <p className="text-muted-foreground">We sent a code to {email}</p>
            </div>
            <OTPInput
              aria-label="Code"
              autoFocus
              maxLength={OTP_LENGTH}
              pattern="digits"
              value={otp}
              onValueChange={setOtp}
              onValueCommit={verifyOtp}
              disabled={submitting}
              className="self-center"
            >
              <OTPInputGroup>
                {Array.from({ length: OTP_LENGTH }, (_, i) => (
                  <OTPInputSlot key={i} index={i} />
                ))}
              </OTPInputGroup>
            </OTPInput>
            <Button type="submit" data-variant="solid" disabled={submitting || otp.length < OTP_LENGTH}>
              Verify code
            </Button>
            <Button onClick={changeEmail}>Use a different email</Button>
          </form>
        ) : (
          <>
            <h1 className="text-2xl font-semibold">Sign in to Blikka</h1>
            <Button
              onClick={() =>
                authClient.signIn.social({
                  provider: "google",
                  callbackURL: new URL(router.buildLocation({ to: "/dashboard" }).href, window.location.origin).href,
                })
              }
            >
              Continue with Google
            </Button>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <Separator className="flex-1" />
              or
              <Separator className="flex-1" />
            </div>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                sendOtp();
              }}
            >
              <Input
                type="email"
                aria-label="Email"
                placeholder="you@example.com"
                autoComplete="email"
                required
                value={email}
                onValueChange={setEmail}
              />
              <Button type="submit" data-variant="solid" disabled={submitting || !email}>
                Email me a code
              </Button>
            </form>
          </>
        )}
        <FormError>{error?.message}</FormError>
      </div>
    </main>
  );
}
