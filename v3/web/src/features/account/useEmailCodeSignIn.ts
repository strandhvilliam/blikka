import { useState } from "react";
import { authClient } from "@/api/authClient.ts";

export const OTP_LENGTH = 6;

// The two steps of signing in with an emailed code: send a code to the email, then verify what they type. Each page
// draws its own form and words its own errors; Better Auth's messages are English only.
export function useEmailCodeSignIn({
  initialEmail = "",
  onSignedIn,
}: {
  initialEmail?: string;
  onSignedIn: () => Promise<void> | void;
}) {
  const [email, setEmail] = useState(initialEmail);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState<{ step: "send" | "verify"; message: string }>();
  const [submitting, setSubmitting] = useState(false);

  const sendOtp = async () => {
    setSubmitting(true);
    const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
    setSubmitting(false);

    if (error) {
      return setError({ step: "send", message: error.message ?? "" });
    }

    setError(undefined);
    setOtpSent(true);
  };

  const verifyOtp = async (code: string) => {
    setSubmitting(true);
    const { error } = await authClient.signIn.emailOtp({ email, otp: code });

    if (error) {
      setError({ step: "verify", message: error.message ?? "" });
      setOtp("");
      setSubmitting(false);

      return;
    }

    await onSignedIn();
  };

  const changeEmail = () => {
    setOtpSent(false);
    setOtp("");
    setError(undefined);
  };

  return { email, setEmail, otp, setOtp, otpSent, error, submitting, sendOtp, verifyOtp, changeEmail };
}
