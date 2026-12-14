import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { authClient } from "@/api/authClient.ts";
import { trustedJson } from "@/api/client.ts";
import { type LiveCompetition, MyParticipantQuery } from "@/api/live.ts";
import { type SessionUser, SignOutCommand } from "@/api/session.ts";
import { NowShared } from "@/lib/now.ts";
import { windowState } from "@/lib/window.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { ClosedRegistration } from "./ClosedRegistration.ts";
import { firstEntryStep } from "./entry.logic.ts";
import { holdKeyboard } from "./keyboard.ts";
import { Welcome } from "./Welcome.ts";

const HoldKeyboardAndContinue = Command.make("HoldKeyboard", { args: { hold: Schema.Boolean } }, ({ hold }) =>
  Effect.sync(() => {
    if (hold) {
      holdKeyboard();
    }

    return Component.noop;
  }),
);

const StartGoogleSignIn = Command.make("StartGoogleSignIn", { args: { path: Schema.String } }, ({ path }) =>
  Effect.tryPromise({
    try: async () => {
      const callbackURL = new URL(path, window.location.origin).href;

      await authClient.signIn.social({ provider: "google", callbackURL });
    },
    catch: () => undefined,
  }).pipe(Effect.ignore, Effect.as(Component.noop)),
);

const RegistrationMessage = UiSchema.TaggedEnum({
  ParticipantLoaded: { registered: Schema.Boolean },
  ClickedStart: {},
  ClickedGoogle: {},
  ClickedSignOut: {},
});

const firstStepFor = (competition: LiveCompetition, session: SessionUser | null, guest: boolean) =>
  firstEntryStep({
    typed: competition.reference_mode === "typed",
    guest,
    nameless: !guest && session !== null && !session.name,
    hasClasses: competition.classes.length > 0,
    hasDivisions: competition.divisions.length > 0,
  });

const joinSearch = (number: number | undefined): { readonly number?: number } =>
  number !== undefined ? { number } : {};

export const Registration = Html.component({
  name: "Registration",
  props: Schema.Struct({
    competition: trustedJson<LiveCompetition>(),
    session: trustedJson<SessionUser | null>(),
    number: Schema.optional(Schema.Number),
  }),
  model: Schema.Struct({ redirected: Schema.Boolean }),
  message: RegistrationMessage,
  reads: { now: NowShared },
  queries: {
    participant: {
      query: MyParticipantQuery,
      args: ({ props }) => ({ competitionId: props.competition.id, signedIn: props.session !== null }),
      onChange: (result) =>
        AsyncResult.isSuccess(result) && result.value !== null
          ? RegistrationMessage.ParticipantLoaded({ registered: true })
          : undefined,
    },
  },
}).make({
  init: () => ({ redirected: false }),
  update: {
    ParticipantLoaded: ($, { registered }) => {
      if (!registered || $.model.redirected) {
        return $.model;
      }

      return $.evolve({ redirected: true }).run(
        AppNavigation.EventLive.replace({ params: { slug: $.props.competition.slug } }).pipe(Command.asNoop),
      );
    },
    ClickedStart: ($) => {
      const step = firstStepFor($.props.competition, $.props.session, $.props.session === null);
      const hold = step === "number" || step === "you";

      return $.run(
        HoldKeyboardAndContinue.make({ hold }),
        AppNavigation.EventJoin.push({
          params: { slug: $.props.competition.slug, step },
          search: joinSearch($.props.number),
        }).pipe(Command.asNoop),
      );
    },
    ClickedGoogle: ($) => {
      const step = firstStepFor($.props.competition, $.props.session, false);

      const path = AppRoute.EventJoin.href({
        params: { slug: $.props.competition.slug, step },
        search: joinSearch($.props.number),
      });

      return $.run(StartGoogleSignIn.make({ path }));
    },
    ClickedSignOut: ($) => $.run(SignOutCommand.make({}).pipe(Command.asNoop)),
  },
  view: (h) => {
    const participantResult = h.queries.participant;

    if (!AsyncResult.isSuccess(participantResult) || participantResult.value !== null) {
      return h.div.style({ display: "contents" });
    }

    const { competition, session } = h.props;
    const now = new Date(h.reads.now);

    if (windowState(competition, now) === "closed") {
      return ClosedRegistration(h, {
        slug: competition.slug,
        signedInEmail: session?.email ?? null,
        onSignOut: RegistrationMessage.ClickedSignOut(),
      });
    }

    return Welcome(h, {
      session,
      onStart: RegistrationMessage.ClickedStart(),
      onGoogle: RegistrationMessage.ClickedGoogle(),
      onSignOut: RegistrationMessage.ClickedSignOut(),
    });
  },
});
