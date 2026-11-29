import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { sessionQuery } from "@/api/session.ts";
import { EmailCodeSignIn } from "@/components/EmailCodeSignIn.tsx";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";

export function LoginPage() {
  const navigate = useNavigate();
  const router = useRouter();
  const queryClient = useQueryClient();
  const origin = useBrowserValue(() => window.location.origin, "");
  const callbackPath = router.buildLocation({ to: "/dashboard" }).href;

  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-sm flex-col gap-6 text-center">
        <EmailCodeSignIn
          callbackURL={origin ? new URL(callbackPath, origin).href : callbackPath}
          onSignedIn={async () => {
            await queryClient.invalidateQueries({ queryKey: sessionQuery.queryKey });
            await router.invalidate();
            await navigate({ to: "/dashboard" });
          }}
          copy={{
            title: "Sign in to Blikka",
            google: "Continue with Google",
            or: "or",
            emailLabel: "Email",
            sendCode: "Email me a code",
            checkEmail: "Check your email",
            codeSentTo: "We sent a code to",
            codeLabel: "Code",
            verify: "Verify code",
            otherEmail: "Use a different email",
          }}
        />
      </div>
    </main>
  );
}
