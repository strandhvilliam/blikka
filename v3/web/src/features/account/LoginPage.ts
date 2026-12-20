import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { EmailCodeSignIn, type SignInCopy } from "@/components/EmailCodeSignIn.ts";
import { Wordmark } from "@/components/Wordmark.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";

const LOGIN_COPY: SignInCopy = {
  title: "Sign in to Blikka",
  body: "Enter your email for a one-time code, or continue with Google.",
  google: "Continue with Google",
  or: "or",
  emailLabel: "Email",
  emailPlaceholder: "you@club.org",
  sendCode: "Email me a code",
  checkEmail: "Check your email",
  codeSentTo: "We sent a 6-digit code to",
  codeLabel: "Code",
  verify: "Verify code",
  otherEmail: "Use a different email",
  agreeing: "By continuing you agree to Blikka's terms and privacy\u00A0policy.",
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
  head: () => [Head.title("Sign in · Blikka")],
  update: {
    SignedIn: ($) => $.run(AppNavigation.DashboardIndex.replace().pipe(Command.asNoop)),
  },
  view: (h) =>
    h.div.class("flex min-h-svh flex-col bg-muted text-foreground").children(
      h.header
        .class(
          "flex items-center justify-between gap-4 px-6 pt-[max(1.5rem,env(safe-area-inset-top,0px))] pb-4 sm:px-8 lg:px-12 lg:pt-8",
        )
        .children(
          h.a
            .attr("href", AppRoute.Index.href())
            .attr("aria-label", "Blikka")
            .class(
              "inline-flex shrink-0 items-center text-foreground no-underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring",
            )
            .children(Wordmark(h)),
          h.nav
            .attr("aria-label", "Navigation")
            .class(
              "inline-flex items-center gap-x-2.5 rounded-full bg-foreground/[0.04] px-3.5 py-2 text-[0.8125rem] whitespace-nowrap text-muted-foreground shadow-[inset_0_0_0_1px_light-dark(rgb(0_0_0/0.06),rgb(255_255_255/0.08))] sm:px-4",
            )
            .children(
              h.span.class("hidden sm:inline").children("Participant?"),
              h.a
                .attr("href", AppRoute.PortalIndex.href({ search: {} }))
                .class(
                  "font-medium text-foreground no-underline underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                )
                .children("Open portal"),
              h.span.attr("aria-hidden", "true").class("hidden opacity-40 sm:inline").children("·"),
              h.a
                .attr("href", AppRoute.Index.href())
                .class(
                  "hidden text-muted-foreground no-underline underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:inline",
                )
                .children("Back to home"),
            ),
        ),
      h.main
        .class(
          "mx-auto my-auto w-full max-w-[25.5rem] px-5 pt-4 pb-[max(2.5rem,env(safe-area-inset-bottom,0px))] sm:pb-16",
        )
        .children(
          h.section
            .attr("data-slot", "login-card")
            .class("grain-card rounded-3xl px-6 py-7 sm:px-7 sm:py-8 [corner-shape:squircle]")
            .children(
              EmailCodeSignIn(h, {
                key: "sign-in",
                props: {
                  variant: "dashboard",
                  callbackURL: AppRoute.DashboardIndex.href(),
                  copy: LOGIN_COPY,
                },
                onEmit: {
                  SignedIn: () => LoginMessage.SignedIn(),
                },
              }),
            ),
        ),
    ),
});
