import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import { OTPField } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { authClient } from "@/api/authClient.ts";
import { SessionTag } from "@/api/session.ts";
import { BreakableEmail } from "./BreakableEmail.ts";
import { FormError } from "./FormError.ts";
import { GoogleMark } from "./GoogleMark.ts";
import { IconArrowLeft } from "./icons.ts";
import { LegalAgreementNotice } from "./LegalAgreementText.ts";
import { UiButton, UiInput, UiSeparator } from "./ui/kit.ts";

export const OTP_LENGTH = 6;

export const SignInCopySchema = Schema.Struct({
  title: Schema.String,
  body: Schema.optional(Schema.String),
  google: Schema.String,
  or: Schema.String,
  emailLabel: Schema.String,
  emailPlaceholder: Schema.optional(Schema.String),
  sendCode: Schema.String,
  checkEmail: Schema.String,
  codeSentTo: Schema.String,
  codeLabel: Schema.String,
  verify: Schema.String,
  otherEmail: Schema.String,
  agreeing: Schema.optional(Schema.String),
  sendErrorFallback: Schema.optional(Schema.String),
  verifyErrorFallback: Schema.optional(Schema.String),
});

export type SignInCopy = typeof SignInCopySchema.Type;

class SendOtpCommand extends Command.Service<SendOtpCommand>()("auth/SendOtp", {
  args: { email: Schema.String },
  success: Schema.Struct({ ok: Schema.Boolean, message: Schema.String }),
}) {
  static readonly layer = this.toLayer(({ email }) =>
    Effect.tryPromise({
      try: async () => {
        const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });

        return error ? { ok: false, message: error.message ?? "" } : { ok: true, message: "" };
      },
      catch: () => ({ ok: false, message: "Couldn't send a code. Try again." }),
    }).pipe(Effect.catch((fallback) => Effect.succeed(fallback))),
  );
}

class VerifyOtpCommand extends Command.Service<VerifyOtpCommand>()("auth/VerifyOtp", {
  args: { email: Schema.String, otp: Schema.String },
  success: Schema.Struct({ ok: Schema.Boolean, message: Schema.String }),
  invalidates: () => [SessionTag],
}) {
  static readonly layer = this.toLayer(({ email, otp }) =>
    Effect.tryPromise({
      try: async () => {
        const { error } = await authClient.signIn.emailOtp({ email, otp });

        return error ? { ok: false, message: error.message ?? "" } : { ok: true, message: "" };
      },
      catch: () => ({ ok: false, message: "Couldn't verify that code. Try again." }),
    }).pipe(Effect.catch((fallback) => Effect.succeed(fallback))),
  );
}

class GoogleSignInCommand extends Command.Service<GoogleSignInCommand>()("auth/GoogleSignIn", {
  args: { callbackURL: Schema.String },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(({ callbackURL }) =>
    Effect.tryPromise({
      try: async () => {
        const resolved = new URL(callbackURL, window.location.origin).href;

        await authClient.signIn.social({ provider: "google", callbackURL: resolved });
      },
      catch: () => undefined,
    }).pipe(Effect.ignore),
  );
}

const EmailSignInMessage = UiSchema.TaggedEnum({
  UpdatedEmail: { email: Schema.String },
  UpdatedOtp: { otp: Schema.String },
  ClickedGoogle: {},
  SubmittedEmail: {},
  SentOtp: { ok: Schema.Boolean, message: Schema.String },
  SubmittedOtp: { code: Schema.String },
  VerifiedOtp: { ok: Schema.Boolean, message: Schema.String },
  ClickedChangeEmail: {},
});

export const EmailSignInEvents = UiSchema.TaggedEnum({
  SignedIn: {},
});

const EmailCodeSignInInner = Html.component({
  name: "EmailCodeSignIn",
  props: Schema.Struct({
    initialEmail: Schema.optional(Schema.String),
    callbackURL: Schema.String,
    copy: SignInCopySchema,
    variant: Schema.optional(Schema.Literals(["compact", "portal", "dashboard"])),
  }),
  model: Schema.Struct({
    email: Schema.String,
    otp: Schema.String,
    otpSent: Schema.Boolean,
    hasSwitchedStep: Schema.Boolean,
    errorStep: Schema.NullOr(Schema.Literals(["send", "verify"])),
    errorMessage: Schema.NullOr(Schema.String),
  }),
  message: EmailSignInMessage,
  events: EmailSignInEvents,
}).make({
  init: ($) => ({
    email: $.props.initialEmail ?? "",
    otp: "",
    otpSent: false,
    hasSwitchedStep: false,
    errorStep: null,
    errorMessage: null,
  }),
  update: {
    UpdatedEmail: ($, { email }) =>
      $.evolve({
        email,
        errorStep: $.model.errorStep === "send" ? null : $.model.errorStep,
        errorMessage: $.model.errorStep === "send" ? null : $.model.errorMessage,
      }),
    UpdatedOtp: ($, { otp }) =>
      $.evolve({
        otp,
        errorStep: $.model.errorStep === "verify" ? null : $.model.errorStep,
        errorMessage: $.model.errorStep === "verify" ? null : $.model.errorMessage,
      }),
    ClickedGoogle: ($) => $.run(GoogleSignInCommand.make({ callbackURL: $.props.callbackURL }).pipe(Command.asNoop)),
    SubmittedEmail: ($) => {
      const target = $.model.email.trim();

      if (!target) {
        return $.model;
      }

      return $.evolve({ errorStep: null, errorMessage: null }).run(
        SendOtpCommand.make({ email: target }).pipe(
          Command.map(({ ok, message }) => EmailSignInMessage.SentOtp({ ok, message })),
        ),
      );
    },
    SentOtp: ($, { ok, message }) =>
      ok
        ? $.evolve({ otpSent: true, hasSwitchedStep: true, errorStep: null, errorMessage: null })
        : $.evolve({
            errorStep: "send",
            errorMessage: message || $.props.copy.sendErrorFallback || "Couldn't send a code. Try again.",
          }),
    SubmittedOtp: ($, { code }) => {
      if (code.length < OTP_LENGTH) {
        return $.model;
      }

      return $.evolve({ errorStep: null, errorMessage: null }).run(
        VerifyOtpCommand.make({ email: $.model.email.trim(), otp: code }).pipe(
          Command.map(({ ok, message }) => EmailSignInMessage.VerifiedOtp({ ok, message })),
        ),
      );
    },
    VerifiedOtp: ($, { ok, message }) =>
      ok
        ? $.emit(EmailSignInEvents.SignedIn())
        : $.evolve({
            otp: "",
            errorStep: "verify",
            errorMessage: message || $.props.copy.verifyErrorFallback || "Couldn't verify that code. Try again.",
          }),
    ClickedChangeEmail: ($) =>
      $.evolve({ otpSent: false, hasSwitchedStep: true, otp: "", errorStep: null, errorMessage: null }),
  },
  view: (h, model) => {
    const { copy } = h.props;
    const submitting = h.isRunning(SendOtpCommand) || h.isRunning(VerifyOtpCommand);
    const portal = h.props.variant === "portal";
    const dashboard = h.props.variant === "dashboard";

    const otpWidget = OTPField(h, {
      key: "otp-field",
      props: {
        length: OTP_LENGTH,
        value: Redacted.make(model.otp),
        validationType: "numeric",
        disabled: submitting,
        inputMode: "numeric",
      },
      onEmit: {
        Updated: ({ value }) => EmailSignInMessage.UpdatedOtp({ otp: Redacted.value(value) }),
        Completed: ({ value }) => EmailSignInMessage.SubmittedOtp({ code: Redacted.value(value) }),
        Rejected: () => undefined,
      },
      view: (otp) =>
        otp
          .root(
            h.div
              .attr("data-slot", "otp-input")
              .attr("aria-label", copy.codeLabel)
              .class(dashboard ? "mx-0 max-w-none" : "self-center"),
          )
          .children(
            h.div.attr("data-slot", "otp-input-group").children(
              ...Array.from({ length: OTP_LENGTH }, (_, index) =>
                otp.input({
                  element: h.input.attr("data-slot", "otp-input-slot").class("text-center"),
                  index,
                }),
              ),
            ),
          ),
    });

    if (dashboard) {
      if (model.otpSent) {
        return h.form
          .key("otp-step")
          .attr("data-slot", "sign-in-step")
          .class("flex flex-col gap-5 text-left")
          .on("submit", EmailSignInMessage.SubmittedOtp({ code: model.otp }))
          .children(
            h.div
              .class("flex flex-col gap-2")
              .children(
                h.h1
                  .class("text-[1.625rem] leading-[1.14] font-semibold tracking-[-0.03em] text-balance")
                  .children(copy.checkEmail),
                h.p
                  .class("text-sm leading-relaxed text-pretty text-muted-foreground wrap-break-word")
                  .children(
                    `${copy.codeSentTo} `,
                    h.span
                      .class("inline-block max-w-full font-medium text-foreground")
                      .children(BreakableEmail(h, model.email)),
                  ),
              ),
            otpWidget,
            FormError(h, model.errorMessage),
            h.div.class("flex flex-col gap-2").children(
              UiButton(h, {
                type: "submit",
                variant: "solid",
                class: "h-12 w-full text-base",
                disabled: submitting || model.otp.length < OTP_LENGTH,
                pending: h.isRunning(VerifyOtpCommand),
                children: copy.verify,
              }),
              UiButton(h, {
                variant: "ghost",
                class: "h-11 w-full gap-1.5 text-sm text-muted-foreground hover:text-foreground",
                onClick: EmailSignInMessage.ClickedChangeEmail(),
                children: [IconArrowLeft(h, { size: 15, "aria-hidden": true }), copy.otherEmail],
              }),
            ),
          );
      }

      let emailStep = h.div.key("email-step").class("flex flex-col gap-5 text-left");

      if (model.hasSwitchedStep) {
        emailStep = emailStep.attr("data-slot", "sign-in-step");
      }

      return emailStep.children(
        h.div
          .class("flex flex-col gap-2")
          .children(
            h.h1
              .class("text-[1.625rem] leading-[1.14] font-semibold tracking-[-0.03em] text-balance")
              .children(copy.title),
            copy.body
              ? h.p.class("text-sm leading-relaxed text-pretty text-muted-foreground").children(copy.body)
              : null,
          ),
        h.form
          .class("flex flex-col gap-3")
          .on("submit", EmailSignInMessage.SubmittedEmail())
          .children(
            h.div.class("flex flex-col gap-1.5").children(
              h.label
                .attr("for", "dashboard-sign-in-email")
                .class("text-xs font-medium text-muted-foreground")
                .children(copy.emailLabel),
              UiInput(h, {
                id: "dashboard-sign-in-email",
                type: "email",
                inputmode: "email",
                placeholder: copy.emailPlaceholder ?? "you@example.com",
                autocomplete: "email",
                required: true,
                invalid: model.errorStep === "send",
                class: "h-12 rounded-xl px-3.5 text-base",
                value: model.email,
                onInput: (email) => EmailSignInMessage.UpdatedEmail({ email }),
              }),
            ),
            FormError(h, model.errorMessage),
            UiButton(h, {
              type: "submit",
              variant: "solid",
              class: "h-12 w-full text-base",
              disabled: submitting || !model.email.trim(),
              pending: h.isRunning(SendOtpCommand),
              children: copy.sendCode,
            }),
          ),
        h.div
          .class("flex items-center gap-3 text-xs text-muted-foreground")
          .children(UiSeparator(h, { class: "flex-1" }), copy.or, UiSeparator(h, { class: "flex-1" })),
        UiButton(h, {
          class: "h-12 w-full gap-2.5 text-base [--button-bg:var(--ui-card)]",
          onClick: EmailSignInMessage.ClickedGoogle(),
          children: [GoogleMark(h), copy.google],
        }),
        copy.agreeing ? LegalAgreementNotice(h, { translated: false, align: "left", class: "leading-relaxed" }) : null,
      );
    }

    if (portal) {
      return h.div.style({ display: "contents" }).children(
        model.otpSent
          ? h.form
              .class("flex flex-col gap-5")
              .on("submit", EmailSignInMessage.SubmittedOtp({ code: model.otp }))
              .children(
                h.div
                  .class("flex flex-col gap-1.5 text-center")
                  .children(
                    h.h1.class("text-2xl font-semibold tracking-[-0.02em]").children(copy.checkEmail),
                    h.p
                      .class("text-sm text-balance text-muted-foreground wrap-break-word")
                      .children(
                        `${copy.codeSentTo} `,
                        h.span
                          .class("inline-block max-w-full font-medium text-foreground")
                          .children(BreakableEmail(h, model.email)),
                      ),
                  ),
                otpWidget,
                FormError(h, model.errorMessage),
                h.div.class("flex flex-col gap-2").children(
                  UiButton(h, {
                    type: "submit",
                    variant: "solid",
                    class: "h-12 text-base",
                    disabled: submitting || model.otp.length < OTP_LENGTH,
                    pending: h.isRunning(VerifyOtpCommand),
                    children: copy.verify,
                  }),
                  UiButton(h, {
                    variant: "ghost",
                    class: "h-11 text-sm",
                    onClick: EmailSignInMessage.ClickedChangeEmail(),
                    children: copy.otherEmail,
                  }),
                ),
              )
          : h.div.style({ display: "contents" }).children(
              h.div
                .class("flex flex-col gap-1.5 text-center")
                .children(
                  h.h1.class("text-2xl font-semibold tracking-[-0.02em]").children(copy.title),
                  copy.body ? h.p.class("text-sm text-balance text-muted-foreground").children(copy.body) : null,
                ),
              h.form
                .class("flex flex-col gap-3")
                .on("submit", EmailSignInMessage.SubmittedEmail())
                .children(
                  UiInput(h, {
                    type: "email",
                    "aria-label": copy.emailLabel,
                    placeholder: copy.emailPlaceholder ?? "you@example.com",
                    autocomplete: "email",
                    required: true,
                    class: "h-12 text-base",
                    value: model.email,
                    onInput: (email) => EmailSignInMessage.UpdatedEmail({ email }),
                  }),
                  FormError(h, model.errorMessage),
                  UiButton(h, {
                    type: "submit",
                    variant: "solid",
                    class: "h-12 text-base",
                    disabled: submitting || !model.email.trim(),
                    pending: h.isRunning(SendOtpCommand),
                    children: copy.sendCode,
                  }),
                ),
              h.div
                .class("flex items-center gap-3 text-sm text-muted-foreground")
                .children(UiSeparator(h, { class: "flex-1" }), copy.or, UiSeparator(h, { class: "flex-1" })),
              UiButton(h, {
                class: "h-12 gap-2.5 text-base [--button-bg:var(--ui-card)]",
                onClick: EmailSignInMessage.ClickedGoogle(),
                children: [GoogleMark(h), copy.google],
              }),
              copy.agreeing ? LegalAgreementNotice(h) : null,
            ),
      );
    }

    return h.div.style({ display: "contents" }).children(
      model.otpSent
        ? h.form
            .class("flex flex-col gap-6")
            .on("submit", EmailSignInMessage.SubmittedOtp({ code: model.otp }))
            .children(
              h.div
                .class("flex flex-col gap-2")
                .children(
                  h.h1.class("text-2xl font-semibold").children(copy.checkEmail),
                  h.p.class("text-muted-foreground").children(`${copy.codeSentTo} ${model.email}`),
                ),
              otpWidget,
              UiButton(h, {
                type: "submit",
                variant: "solid",
                disabled: submitting || model.otp.length < OTP_LENGTH,
                pending: h.isRunning(VerifyOtpCommand),
                children: copy.verify,
              }),
              UiButton(h, {
                onClick: EmailSignInMessage.ClickedChangeEmail(),
                children: copy.otherEmail,
              }),
            )
        : h.div.style({ display: "contents" }).children(
            h.h1.class("text-2xl font-semibold").children(copy.title),
            UiButton(h, {
              onClick: EmailSignInMessage.ClickedGoogle(),
              children: copy.google,
            }),
            h.div
              .class("flex items-center gap-3 text-sm text-muted-foreground")
              .children(UiSeparator(h, { class: "flex-1" }), copy.or, UiSeparator(h, { class: "flex-1" })),
            h.form
              .class("flex flex-col gap-3")
              .on("submit", EmailSignInMessage.SubmittedEmail())
              .children(
                UiInput(h, {
                  type: "email",
                  "aria-label": copy.emailLabel,
                  placeholder: copy.emailPlaceholder ?? "you@example.com",
                  autocomplete: "email",
                  required: true,
                  value: model.email,
                  onInput: (email) => EmailSignInMessage.UpdatedEmail({ email }),
                }),
                UiButton(h, {
                  type: "submit",
                  variant: "solid",
                  disabled: submitting || !model.email.trim(),
                  pending: h.isRunning(SendOtpCommand),
                  children: copy.sendCode,
                }),
              ),
          ),
      FormError(h, model.errorMessage),
    );
  },
});

export const EmailCodeSignIn = EmailCodeSignInInner.pipe(
  Component.provide(Layer.mergeAll(SendOtpCommand.layer, VerifyOtpCommand.layer, GoogleSignInCommand.layer)),
);
