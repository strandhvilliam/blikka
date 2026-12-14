import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { EmailCodeSignIn, type SignInCopy } from "@/components/EmailCodeSignIn.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";

const LOGIN_COPY: SignInCopy = {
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
};

const dashboardCallbackUrl = (): string => {
  const path = AppRoute.DashboardIndex.href();
  const origin = typeof window === "undefined" ? "" : window.location.origin;

  return origin ? new URL(path, origin).href : path;
};

const LoginMessage = UiSchema.TaggedEnum({
  SignedIn: {},
});

export const LoginPage = Html.component({
  name: "LoginPage",
  props: Schema.Struct({}),
  model: Schema.Struct({}),
  message: LoginMessage,
}).make({
  init: () => ({}),
  update: {
    SignedIn: ($) => $.run(AppNavigation.DashboardIndex.replace().pipe(Command.asNoop)),
  },
  view: (h) =>
    h.main.class("flex min-h-svh items-center justify-center p-6").children(
      h.div.class("flex w-full max-w-sm flex-col gap-6 text-center").children(
        EmailCodeSignIn(h, {
          key: "sign-in",
          props: {
            callbackURL: dashboardCallbackUrl(),
            copy: LOGIN_COPY,
          },
          onEmit: {
            SignedIn: () => LoginMessage.SignedIn(),
          },
        }),
      ),
    ),
});
