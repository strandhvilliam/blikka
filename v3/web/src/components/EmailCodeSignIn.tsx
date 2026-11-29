import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { Separator } from "@ui-sdk/react/separator";
import { authClient } from "@/api/authClient.ts";
import { BreakableEmail } from "./BreakableEmail.tsx";
import { FormError } from "./FormError.tsx";
import { GoogleMark } from "./GoogleMark.tsx";
import { OTP_LENGTH, useEmailCodeSignIn } from "./useEmailCodeSignIn.ts";

export type SignInCopy = {
  title: string;
  body?: string;
  google: string;
  or: string;
  emailLabel: string;
  emailPlaceholder?: string;
  sendCode: string;
  checkEmail: string;
  codeSentTo: string;
  codeLabel: string;
  verify: string;
  otherEmail: string;
  agreeing?: string;
  errorMessage?: (error: { step: "send" | "verify"; message: string }) => string;
};

export function EmailCodeSignIn({
  initialEmail,
  callbackURL,
  onSignedIn,
  copy,
  variant = "compact",
}: {
  initialEmail?: string;
  callbackURL: string;
  onSignedIn: () => Promise<void> | void;
  copy: SignInCopy;
  variant?: "compact" | "portal";
}) {
  const { email, setEmail, otp, setOtp, otpSent, error, submitting, sendOtp, verifyOtp, changeEmail } =
    useEmailCodeSignIn({ initialEmail, onSignedIn });

  const google = () => authClient.signIn.social({ provider: "google", callbackURL });
  const errorMessage = error && (copy.errorMessage ? copy.errorMessage(error) : error.message);

  if (variant === "portal") {
    return (
      <>
        {otpSent ? (
          <form
            className="flex flex-col gap-5"
            onSubmit={(e) => {
              e.preventDefault();
              void verifyOtp(otp);
            }}
          >
            <div className="flex flex-col gap-1.5 text-center">
              <h1 className="text-2xl font-semibold tracking-[-0.02em]">{copy.checkEmail}</h1>
              <p className="text-sm text-balance text-muted-foreground wrap-break-word">
                {copy.codeSentTo}{" "}
                <span className="inline-block max-w-full font-medium text-foreground">
                  <BreakableEmail email={email} />
                </span>
              </p>
            </div>
            <OTPInput
              aria-label={copy.codeLabel}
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
                {copy.verify}
              </Button>
              <Button data-variant="ghost" className="h-11 text-sm" onClick={changeEmail}>
                {copy.otherEmail}
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="flex flex-col gap-1.5 text-center">
              <h1 className="text-2xl font-semibold tracking-[-0.02em]">{copy.title}</h1>
              {copy.body && <p className="text-sm text-balance text-muted-foreground">{copy.body}</p>}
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
                aria-label={copy.emailLabel}
                placeholder={copy.emailPlaceholder ?? "you@example.com"}
                autoComplete="email"
                required
                className="h-12 text-base"
                value={email}
                onValueChange={setEmail}
              />
              <FormError>{errorMessage}</FormError>
              <Button type="submit" data-variant="solid" className="h-12 text-base" disabled={submitting || !email}>
                {copy.sendCode}
              </Button>
            </form>
            <div className="flex items-center gap-3 text-sm text-muted-foreground">
              <Separator className="flex-1" />
              {copy.or}
              <Separator className="flex-1" />
            </div>
            <Button className="h-12 gap-2.5 text-base [--button-bg:var(--ui-card)]" onClick={google}>
              <GoogleMark />
              {copy.google}
            </Button>
            {copy.agreeing && <p className="text-center text-xs text-balance text-muted-foreground">{copy.agreeing}</p>}
          </>
        )}
      </>
    );
  }

  return (
    <>
      {otpSent ? (
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            void verifyOtp(otp);
          }}
        >
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold">{copy.checkEmail}</h1>
            <p className="text-muted-foreground">
              {copy.codeSentTo} {email}
            </p>
          </div>
          <OTPInput
            aria-label={copy.codeLabel}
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
          <Button type="submit" data-variant="solid" disabled={submitting || otp.length < OTP_LENGTH}>
            {copy.verify}
          </Button>
          <Button onClick={changeEmail}>{copy.otherEmail}</Button>
        </form>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">{copy.title}</h1>
          <Button onClick={google}>{copy.google}</Button>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Separator className="flex-1" />
            {copy.or}
            <Separator className="flex-1" />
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
              aria-label={copy.emailLabel}
              placeholder={copy.emailPlaceholder ?? "you@example.com"}
              autoComplete="email"
              required
              value={email}
              onValueChange={setEmail}
            />
            <Button type="submit" data-variant="solid" disabled={submitting || !email}>
              {copy.sendCode}
            </Button>
          </form>
        </>
      )}
      <FormError>{errorMessage}</FormError>
    </>
  );
}
