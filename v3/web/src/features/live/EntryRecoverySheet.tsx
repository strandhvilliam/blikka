import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { OTPInput, OTPInputGroup, OTPInputSlot } from "@ui-sdk/react/otp-input";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { FormError } from "@/components/FormError.tsx";
import { Sheet } from "@/components/Sheet.tsx";
import { OTP_LENGTH, type useEmailCodeSignIn } from "@/components/useEmailCodeSignIn.ts";
import { m } from "@/paraglide/messages.js";

export type EntryRecoverySignIn = ReturnType<typeof useEmailCodeSignIn>;

export function EntryRecoverySheet({
  open,
  onOpenChange,
  signIn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  signIn: EntryRecoverySignIn;
}) {
  const errorMessage = signIn.error && (signIn.error.step === "send" ? m.portal_send_failed() : m.portal_code_failed());

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={signIn.otpSent ? m.portal_check_email() : m.live_entry_recover_title()}
      description={
        signIn.otpSent ? (
          <>
            {m.portal_code_sent_to()}{" "}
            <span className="font-medium text-foreground">
              <BreakableEmail email={signIn.email} />
            </span>
          </>
        ) : (
          m.live_entry_recover_body()
        )
      }
    >
      {signIn.otpSent ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void signIn.verifyOtp(signIn.otp);
          }}
        >
          <OTPInput
            aria-label={m.portal_code()}
            autoFocus
            maxLength={OTP_LENGTH}
            pattern="digits"
            value={signIn.otp}
            onValueChange={signIn.setOtp}
            onValueCommit={(code) => void signIn.verifyOtp(code)}
            disabled={signIn.submitting}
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
              disabled={signIn.submitting || signIn.otp.length < OTP_LENGTH}
            >
              {m.portal_verify()}
            </Button>
            <Button data-variant="ghost" className="h-11 text-sm" onClick={signIn.changeEmail}>
              {m.portal_other_email()}
            </Button>
          </div>
        </form>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void signIn.sendOtp();
          }}
        >
          <Input
            type="email"
            aria-label={m.portal_email()}
            placeholder="you@example.com"
            autoComplete="email"
            required
            className="h-12 text-base"
            value={signIn.email}
            onValueChange={signIn.setEmail}
          />
          <FormError>{errorMessage}</FormError>
          <Button
            type="submit"
            data-variant="solid"
            className="h-12 text-base"
            disabled={signIn.submitting || signIn.email.trim() === ""}
          >
            {m.portal_send_code()}
          </Button>
        </form>
      )}
    </Sheet>
  );
}
