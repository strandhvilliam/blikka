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
import { LiveTag } from "@/api/live.ts";
import { SessionTag } from "@/api/session.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { OTP_LENGTH } from "@/components/EmailCodeSignIn.ts";
import { FormError } from "@/components/FormError.ts";
import { SheetView } from "@/components/Sheet.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";

class SendRecoveryOtp extends Command.Service<SendRecoveryOtp>()("live/SendRecoveryOtp", {
  args: { email: Schema.String },
  success: Schema.Boolean,
}) {
  static readonly layer = this.toLayer(({ email }) =>
    Effect.tryPromise({
      try: async () => {
        const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });

        return !error;
      },
      catch: () => false,
    }).pipe(Effect.catch(() => Effect.succeed(false))),
  );
}

class VerifyRecoveryOtp extends Command.Service<VerifyRecoveryOtp>()("live/VerifyRecoveryOtp", {
  args: { email: Schema.String, otp: Schema.String },
  success: Schema.Boolean,
  invalidates: () => [SessionTag, LiveTag],
}) {
  static readonly layer = this.toLayer(({ email, otp }) =>
    Effect.tryPromise({
      try: async () => {
        const { error } = await authClient.signIn.emailOtp({ email, otp });

        return !error;
      },
      catch: () => false,
    }).pipe(Effect.catch(() => Effect.succeed(false))),
  );
}

const RecoveryMessage = UiSchema.TaggedEnum({
  SyncFromProps: { email: Schema.String, autoSend: Schema.Boolean },
  OpenChanged: { open: Schema.Boolean },
  UpdatedEmail: { email: Schema.String },
  UpdatedOtp: { otp: Schema.String },
  SubmittedEmail: {},
  SentOtp: { ok: Schema.Boolean },
  SubmittedOtp: { code: Schema.String },
  VerifiedOtp: { ok: Schema.Boolean },
  ClickedChangeEmail: {},
});

export const EntryRecoverySheetEvents = UiSchema.TaggedEnum({
  OpenChanged: { open: Schema.Boolean },
  SignedIn: {},
});

const EntryRecoverySheetInner = Html.component({
  name: "EntryRecoverySheet",
  props: Schema.Struct({
    open: Schema.Boolean,
    initialEmail: Schema.String,
    openSeq: Schema.Number,
    autoSend: Schema.Boolean,
  }),
  model: Schema.Struct({
    email: Schema.String,
    otp: Schema.String,
    otpSent: Schema.Boolean,
    errorStep: Schema.NullOr(Schema.Literals(["send", "verify"])),
  }),
  message: RecoveryMessage,
  events: EntryRecoverySheetEvents,
}).make({
  init: ($) => ({
    email: $.props.initialEmail,
    otp: "",
    otpSent: false,
    errorStep: null,
  }),
  onPropsChange: (props, previous) => {
    if (props.openSeq !== previous.openSeq && props.open) {
      return RecoveryMessage.SyncFromProps({ email: props.initialEmail, autoSend: props.autoSend });
    }

    return undefined;
  },
  update: {
    SyncFromProps: ($, { email, autoSend }) => {
      const target = email.trim();
      const base = $.evolve({ email, otp: "", otpSent: false, errorStep: null });

      if (autoSend && target !== "") {
        return base.run(
          SendRecoveryOtp.make({ email: target }).pipe(Command.map((ok) => RecoveryMessage.SentOtp({ ok }))),
        );
      }

      return base;
    },
    OpenChanged: ($, { open }) => $.emit(EntryRecoverySheetEvents.OpenChanged({ open })),
    UpdatedEmail: ($, { email }) => $.evolve({ email, errorStep: null }),
    UpdatedOtp: ($, { otp }) => $.evolve({ otp, errorStep: null }),
    SubmittedEmail: ($) => {
      const target = $.model.email.trim();

      if (target === "") {
        return $.model;
      }

      return $.evolve({ errorStep: null }).run(
        SendRecoveryOtp.make({ email: target }).pipe(Command.map((ok) => RecoveryMessage.SentOtp({ ok }))),
      );
    },
    SentOtp: ($, { ok }) => (ok ? $.evolve({ otpSent: true, errorStep: null }) : $.evolve({ errorStep: "send" })),
    SubmittedOtp: ($, { code }) => {
      if (code.length < OTP_LENGTH) {
        return $.model;
      }

      return $.evolve({ errorStep: null }).run(
        VerifyRecoveryOtp.make({ email: $.model.email.trim(), otp: code }).pipe(
          Command.map((ok) => RecoveryMessage.VerifiedOtp({ ok })),
        ),
      );
    },
    VerifiedOtp: ($, { ok }) =>
      ok
        ? $.evolve({ otp: "", otpSent: false, errorStep: null }).emit(EntryRecoverySheetEvents.SignedIn())
        : $.evolve({ otp: "", errorStep: "verify" }),
    ClickedChangeEmail: ($) => $.evolve({ otpSent: false, otp: "", errorStep: null }),
  },
  view: (h, model) => {
    const submitting = h.isRunning(SendRecoveryOtp) || h.isRunning(VerifyRecoveryOtp);

    let errorMessage: string | null = null;

    if (model.errorStep === "send") {
      errorMessage = m.portal_send_failed();
    } else if (model.errorStep === "verify") {
      errorMessage = m.portal_code_failed();
    }

    return SheetView(h, {
      key: "entry-recovery-sheet",
      open: h.props.open,
      onOpenChange: (open) => RecoveryMessage.OpenChanged({ open }),
      title: model.otpSent ? m.portal_check_email() : m.live_entry_recover_title(),
      description: model.otpSent
        ? h.span
            .style({ display: "contents" })
            .children(
              `${m.portal_code_sent_to()} `,
              h.span.class("font-medium text-foreground").children(BreakableEmail(h, model.email)),
            )
        : m.live_entry_recover_body(),
      children: model.otpSent
        ? h.form
            .class("flex flex-col gap-5")
            .on("submit", RecoveryMessage.SubmittedOtp({ code: model.otp }))
            .children(
              OTPField(h, {
                key: "recovery-otp-field",
                props: {
                  length: OTP_LENGTH,
                  value: Redacted.make(model.otp),
                  validationType: "numeric",
                  disabled: submitting,
                  inputMode: "numeric",
                },
                onEmit: {
                  Updated: ({ value }) => RecoveryMessage.UpdatedOtp({ otp: Redacted.value(value) }),
                  Completed: ({ value }) => RecoveryMessage.SubmittedOtp({ code: Redacted.value(value) }),
                  Rejected: () => undefined,
                },
                view: (otp) =>
                  otp
                    .root(h.div.attr("data-slot", "otp-input").attr("aria-label", m.portal_code()).class("self-center"))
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
              }),
              FormError(h, errorMessage),
              h.div.class("flex flex-col gap-2").children(
                UiButton(h, {
                  type: "submit",
                  variant: "solid",
                  class: "h-12 text-base",
                  disabled: submitting || model.otp.length < OTP_LENGTH,
                  pending: h.isRunning(VerifyRecoveryOtp),
                  children: m.portal_verify(),
                }),
                UiButton(h, {
                  variant: "ghost",
                  class: "h-11 text-sm",
                  onClick: RecoveryMessage.ClickedChangeEmail(),
                  children: m.portal_other_email(),
                }),
              ),
            )
        : h.form
            .class("flex flex-col gap-3")
            .on("submit", RecoveryMessage.SubmittedEmail())
            .children(
              UiInput(h, {
                type: "email",
                "aria-label": m.portal_email(),
                placeholder: "you@example.com",
                autocomplete: "email",
                required: true,
                class: "h-12 text-base",
                value: model.email,
                onInput: (email) => RecoveryMessage.UpdatedEmail({ email }),
              }),
              FormError(h, errorMessage),
              UiButton(h, {
                type: "submit",
                variant: "solid",
                class: "h-12 text-base",
                disabled: submitting || model.email.trim() === "",
                pending: h.isRunning(SendRecoveryOtp),
                children: m.portal_send_code(),
              }),
            ),
    });
  },
});

export const EntryRecoverySheet = EntryRecoverySheetInner.pipe(
  Component.provide(Layer.mergeAll(SendRecoveryOtp.layer, VerifyRecoveryOtp.layer)),
);
