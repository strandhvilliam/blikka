import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { authClient } from "@/api/authClient.ts";
import { trustedJson } from "@/api/client.ts";
import {
  AcceptInvitation,
  InvitationsLayer,
  invitedBy,
  type ReceivedInvitations,
  ReceivedInvitationsQuery,
} from "@/api/invitations.ts";
import { CreateOrganization } from "@/api/organizations.ts";
import { SessionTag, type SessionUser, SignOutCommand } from "@/api/session.ts";
import { FormError } from "@/components/FormError.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { Steps, StepView } from "@/components/Step.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { AppNavigation } from "@/routes/routes.ts";

const OnboardingStep = Schema.Literals(["name", "invitations", "organization"]);

class UpdateUserNameCommand extends Command.Service<UpdateUserNameCommand>()("account/UpdateUserName", {
  args: { name: Schema.String },
  success: Schema.Boolean,
  invalidates: () => [SessionTag],
}) {
  static readonly layer = this.toLayer(({ name }) =>
    Effect.tryPromise({
      try: async () => {
        const { error } = await authClient.updateUser({ name });

        return !error;
      },
      catch: () => false,
    }).pipe(Effect.catch((fallback) => Effect.succeed(fallback))),
  );
}

const RetryInvitationsCommand = Command.make("account/RetryInvitations", {}, () =>
  ReceivedInvitationsQuery.invalidate({}).pipe(Effect.as(Component.noop)),
);

const OnboardingMessage = UiSchema.TaggedEnum({
  LoadedInvitations: { hasInvitations: Schema.Boolean },
  RetriedInvitations: {},
  UpdatedName: { value: Schema.String },
  SubmittedName: {},
  SavedName: { ok: Schema.Boolean },
  UpdatedOrganization: { value: Schema.String },
  SubmittedOrganization: {},
  CreatedOrganization: { orgSlug: Schema.String },
  FailedCreateOrganization: {},
  ClickedAcceptInvitation: { id: Schema.String, orgSlug: Schema.String },
  AcceptedInvitation: { orgSlug: Schema.String },
  FailedAcceptInvitation: {},
  ClickedCreateOwn: {},
  ClickedBack: { step: OnboardingStep },
  ClickedSignOut: {},
  SignedOut: {},
});

type OnboardingMessage = typeof OnboardingMessage.Type;

const Answer = (
  h: Html.H<OnboardingMessage>,
  opts: {
    readonly labelId: string;
    readonly placeholder?: string | undefined;
    readonly autoComplete: string;
    readonly value: string;
    readonly onChange: (value: string) => OnboardingMessage;
  },
) =>
  UiInput(h, {
    "aria-labelledby": opts.labelId,
    autofocus: true,
    autocomplete: opts.autoComplete,
    placeholder: opts.placeholder,
    required: true,
    maxLength: 100,
    value: opts.value,
    onInput: opts.onChange,
  });

const InvitationsView = (
  h: Html.H<OnboardingMessage>,
  opts: {
    readonly greeting: string;
    readonly invitations: ReceivedInvitations;
    readonly progress?: readonly [step: number, of: number] | undefined;
    readonly joining: boolean;
    readonly acceptError: boolean;
    readonly back?: OnboardingMessage | undefined;
  },
) =>
  h.div
    .key("invitations")
    .class("flex w-full max-w-sm flex-col gap-6 text-center")
    .children(
      opts.progress ? Steps(h, opts.progress) : null,
      h.div
        .class("flex flex-col gap-2")
        .children(
          h.p.class("text-muted-foreground").children(opts.greeting),
          h.h1.class("text-2xl font-semibold").children("You've been invited"),
          h.p
            .class("text-sm text-balance text-muted-foreground")
            .children("Join to run events together with your team."),
        ),
      h.ul.class("flex flex-col divide-y divide-border border-y border-border").children(
        ...opts.invitations.map((invitation) =>
          h.li
            .key(invitation.id)
            .class("flex items-center gap-3 py-3 text-left")
            .children(
              OrgAvatar(h, {
                name: invitation.organization.name,
                avatarUrl: invitation.organization.avatar_url,
                class: "size-9 rounded-xl text-sm [corner-shape:squircle]",
              }),
              h.div
                .class("flex min-w-0 flex-1 flex-col")
                .children(
                  h.span.class("font-medium").children(invitation.organization.name),
                  h.span.class("text-sm wrap-anywhere text-muted-foreground").children(invitedBy(invitation)),
                ),
              UiButton(h, {
                variant: "solid",
                disabled: opts.joining,
                onClick: OnboardingMessage.ClickedAcceptInvitation({
                  id: invitation.id,
                  orgSlug: invitation.organization.slug,
                }),
                children: "Join",
              }),
            ),
        ),
      ),
      h.div.class("flex flex-col gap-2").children(
        UiButton(h, {
          disabled: opts.joining,
          onClick: OnboardingMessage.ClickedCreateOwn(),
          children: "Create my own organization instead",
        }),
        opts.back !== undefined
          ? UiButton(h, {
              disabled: opts.joining,
              onClick: opts.back,
              children: "Back",
            })
          : null,
      ),
      FormError(h, opts.acceptError ? "That invitation is no longer open." : null),
    );

const OnboardingPageInner = Html.component({
  name: "OnboardingPage",
  props: Schema.Struct({
    session: trustedJson<SessionUser>(),
  }),
  model: Schema.Struct({
    asksName: Schema.Boolean,
    invited: Schema.NullOr(Schema.Boolean),
    step: Schema.NullOr(OnboardingStep),
    name: Schema.String,
    organization: Schema.String,
    nameError: Schema.NullOr(Schema.String),
    organizationError: Schema.NullOr(Schema.String),
    acceptError: Schema.Boolean,
    accepted: Schema.Boolean,
    createdOrganization: Schema.Boolean,
  }),
  message: OnboardingMessage,
  queries: {
    invitations: {
      query: ReceivedInvitationsQuery,
      args: () => ({}),
      onChange: (result) =>
        AsyncResult.match(result, {
          onInitial: () => undefined,
          onFailure: () => undefined,
          onSuccess: ({ value }) => OnboardingMessage.LoadedInvitations({ hasInvitations: value.length > 0 }),
        }),
    },
  },
}).make({
  init: ($) => {
    const trimmedName = $.props.session.name.trim();

    return {
      asksName: !trimmedName,
      invited: null,
      step: null,
      name: trimmedName,
      organization: "",
      nameError: null,
      organizationError: null,
      acceptError: false,
      accepted: false,
      createdOrganization: false,
    };
  },
  update: {
    LoadedInvitations: ($, { hasInvitations }) =>
      $.model.invited === null
        ? $.evolve({
            invited: hasInvitations,
            step: $.model.step ?? ($.model.asksName ? "name" : hasInvitations ? "invitations" : "organization"),
          })
        : $.model,
    RetriedInvitations: ($) => $.run(RetryInvitationsCommand.make()),
    UpdatedName: ($, { value }) => $.evolve({ name: value }),
    SubmittedName: ($) => {
      const trimmed = $.model.name.trim();

      if (!trimmed) {
        return $.model;
      }

      return $.evolve({ nameError: null }).run(
        UpdateUserNameCommand.make({ name: trimmed }).pipe(Command.map((ok) => OnboardingMessage.SavedName({ ok }))),
      );
    },
    SavedName: ($, { ok }) => {
      if (!ok) {
        return $.evolve({ nameError: "Couldn't save your name. Try again." });
      }

      const hasInvitations =
        $.model.invited ??
        AsyncResult.match($.queries.invitations, {
          onInitial: () => false,
          onFailure: () => false,
          onSuccess: ({ value }) => value.length > 0,
        });

      return $.evolve({
        invited: hasInvitations,
        step: hasInvitations ? "invitations" : "organization",
        nameError: null,
      });
    },
    UpdatedOrganization: ($, { value }) => $.evolve({ organization: value }),
    SubmittedOrganization: ($) => {
      const trimmed = $.model.organization.trim();

      if (!trimmed) {
        return $.model;
      }

      return $.evolve({ organizationError: null }).run(
        CreateOrganization.make({ name: trimmed }).pipe(
          Command.match({
            onSuccess: (created) => OnboardingMessage.CreatedOrganization({ orgSlug: created.slug }),
            onFailure: () => OnboardingMessage.FailedCreateOrganization(),
          }),
        ),
      );
    },
    CreatedOrganization: ($, { orgSlug }) =>
      $.evolve({ createdOrganization: true }).run(
        AppNavigation.OrgEvents.push({ params: { orgSlug } }).pipe(Command.asNoop),
      ),
    FailedCreateOrganization: ($) => $.evolve({ organizationError: "Couldn't create your organization. Try again." }),
    ClickedAcceptInvitation: ($, { id, orgSlug }) =>
      $.evolve({ invited: true, acceptError: false }).run(
        AcceptInvitation.make({ id }).pipe(
          Command.match({
            onSuccess: () => OnboardingMessage.AcceptedInvitation({ orgSlug }),
            onFailure: () => OnboardingMessage.FailedAcceptInvitation(),
          }),
        ),
      ),
    AcceptedInvitation: ($, { orgSlug }) =>
      $.evolve({ accepted: true }).run(AppNavigation.OrgEvents.push({ params: { orgSlug } }).pipe(Command.asNoop)),
    FailedAcceptInvitation: ($) => $.evolve({ acceptError: true }),
    ClickedCreateOwn: ($) => $.evolve({ invited: true, step: "organization", organizationError: null }),
    ClickedBack: ($, { step }) => $.evolve({ step, nameError: null, organizationError: null, acceptError: false }),
    ClickedSignOut: ($) => $.run(SignOutCommand.make().pipe(Command.map(() => OnboardingMessage.SignedOut()))),
    SignedOut: ($) => $.run(AppNavigation.Login.replace().pipe(Command.asNoop)),
  },
  view: (h, model) => {
    const firstName = model.name.split(" ")[0] ?? "";
    const greeting = `${model.asksName ? "Nice to meet you" : "Welcome"}, ${firstName}.`;

    const content = AsyncResult.match(h.queries.invitations, {
      onInitial: () => RoutePending(h),
      onFailure: () => RouteError(h, OnboardingMessage.RetriedInvitations()),
      onSuccess: ({ value: invitations }) => {
        const invited = model.invited ?? invitations.length > 0;
        const afterName = invited ? "invitations" : "organization";
        const step = model.step ?? (model.asksName ? "name" : afterName);

        if (step === "name") {
          return h.div
            .key("name")
            .class("w-full max-w-sm text-center")
            .children(
              StepView(h, {
                id: "onboarding-name-question",
                question: "What's your name?",
                hint: "So your team knows who's who.",
                complete: Boolean(model.name.trim()),
                progress: model.asksName ? [1, 2] : undefined,
                submitting: h.isRunning(UpdateUserNameCommand),
                error: model.nameError,
                onSubmit: OnboardingMessage.SubmittedName(),
                children: Answer(h, {
                  labelId: "onboarding-name-question",
                  autoComplete: "name",
                  value: model.name,
                  onChange: (value) => OnboardingMessage.UpdatedName({ value }),
                }),
              }),
            );
        }

        if (step === "invitations") {
          return InvitationsView(h, {
            greeting,
            invitations,
            progress: model.asksName ? [2, 2] : undefined,
            joining: h.isRunning(AcceptInvitation) || model.accepted,
            acceptError: model.acceptError,
            back: model.asksName ? OnboardingMessage.ClickedBack({ step: "name" }) : undefined,
          });
        }

        return h.div
          .key("organization")
          .class("w-full max-w-sm text-center")
          .children(
            StepView(h, {
              id: "onboarding-organization-question",
              greeting: invited ? undefined : greeting,
              question: "What's your organization called?",
              hint: "The club, company or team behind your events.",
              complete: Boolean(model.organization.trim()),
              progress: model.asksName && !invited ? [2, 2] : undefined,
              submitting: h.isRunning(CreateOrganization) || model.createdOrganization,
              error: model.organizationError,
              onSubmit: OnboardingMessage.SubmittedOrganization(),
              onBack: invited
                ? OnboardingMessage.ClickedBack({ step: "invitations" })
                : model.asksName
                  ? OnboardingMessage.ClickedBack({ step: "name" })
                  : undefined,
              children: Answer(h, {
                labelId: "onboarding-organization-question",
                placeholder: "Malmö Photo Club",
                autoComplete: "organization",
                value: model.organization,
                onChange: (value) => OnboardingMessage.UpdatedOrganization({ value }),
              }),
            }),
          );
      },
    });

    return h.main.class("flex min-h-svh flex-col items-center p-6").children(
      h.div.class("flex w-full flex-1 items-center justify-center").children(content),
      h.p.class("flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground").children(
        `Signed in as ${h.props.session.email}`,
        UiButton(h, {
          disabled: h.isRunning(SignOutCommand),
          onClick: OnboardingMessage.ClickedSignOut(),
          children: "Sign out",
        }),
      ),
    );
  },
});

export const OnboardingPage = OnboardingPageInner.pipe(
  Component.provide(Layer.mergeAll(UpdateUserNameCommand.layer, InvitationsLayer)),
);
