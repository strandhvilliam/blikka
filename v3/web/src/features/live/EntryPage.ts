import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Mount from "effect/ui/Mount";
import * as Router from "effect/ui/Router";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiClient, ApiError, type ErrorTag, trustedJson, unwrapEffect } from "@/api/client.ts";
import {
  type GuestDetails,
  type LiveCompetition,
  LiveCompetitionQuery,
  MyParticipantQuery,
  RegisterParticipant,
} from "@/api/live.ts";
import { type SessionUser, SignInProvidersQuery } from "@/api/session.ts";
import { IconChevronLeft } from "@/components/icons.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { isValidEmail } from "@/lib/email.ts";
import { parseReference } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";
import { AppNavigation } from "@/routes/routes.ts";
import {
  ENTRY_STEPS,
  askedAfter,
  entrySteps,
  hasName,
  isClaiming,
  referenceToSend,
  refusalStep,
  stepAfter,
  stepBefore,
  stepToShow,
} from "./entry.logic.ts";
import { EntryRecoverySheet } from "./EntryRecoverySheet.ts";
import {
  type EntryDraft,
  EntryDraftSchema,
  entryAnswersOf,
  forgetEntry,
  initialEntryDraft,
  readEntryDraft,
  readRememberedGuest,
  writeEntryDraft,
} from "./EntryStepFrame.ts";
import {
  ChoiceStep,
  ConfirmStep,
  EmailRef,
  FirstNameRef,
  LastNameRef,
  ListNumberStep,
  NumberStep,
  TermsCheckboxRef,
  YouStep,
} from "./EntrySteps.ts";
import { holdKeyboard, releaseKeyboard } from "./keyboard.ts";

class CheckReferenceFresh extends Command.Service<CheckReferenceFresh>()("live/CheckReferenceFresh", {
  args: { competitionId: Schema.String, reference: Schema.Number },
  success: Schema.Literals(["free", "added", "registered"]),
  error: ApiError,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const api = yield* ApiClient;

      return ({ competitionId, reference }) =>
        unwrapEffect(() =>
          api.client().GET("/portal/live/competitions/{id}/references/{reference}", {
            params: { path: { id: competitionId, reference: String(reference) } },
          }),
        ).pipe(Effect.map((result) => result.state));
    }),
  );
}

const PersistDraftCommand = Command.make(
  "PersistEntryDraft",
  { args: { competitionId: Schema.String, draft: EntryDraftSchema } },
  ({ competitionId, draft }) =>
    Effect.sync(() => {
      writeEntryDraft(competitionId, draft);

      return Component.noop;
    }),
);

const ClearDraftCommand = Command.make(
  "ClearEntryDraft",
  { args: { competitionId: Schema.String } },
  ({ competitionId }) =>
    Effect.sync(() => {
      forgetEntry(competitionId);

      return Component.noop;
    }),
);

const HoldActiveInputKeyboard = Command.make("HoldActiveInputKeyboard", {}, () =>
  Effect.sync(() => {
    if (document.activeElement instanceof HTMLInputElement) {
      holdKeyboard();
    }

    return Component.noop;
  }),
);

const SlideStepMount = Mount.make(
  "EntrySlideStep",
  { args: { step: Schema.String } },
  (element: HTMLElement, initialArgs, changes) => {
    let previousStep: string | null = null;
    const navigatedHere = true;

    const runStepEffects = (nextStep: string) => {
      releaseKeyboard();

      const from = previousStep;

      previousStep = nextStep;

      if (from === nextStep || (from === null && !navigatedHere)) {
        return;
      }

      const nextIdx = ENTRY_STEPS.findIndex((s) => s === nextStep);
      const fromIdx = from === null ? -1 : ENTRY_STEPS.findIndex((s) => s === from);
      const forward = from === null || nextIdx > fromIdx;
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      for (const running of element.getAnimations()) {
        running.cancel();
      }

      element.animate(
        reduced
          ? { opacity: [0, 1] }
          : { opacity: [0, 1], transform: [`translateX(${forward ? 20 : -20}px)`, "translateX(0)"] },
        { duration: 200, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
      );
    };

    runStepEffects(initialArgs.step);

    return Stream.runForEach(changes, ({ step }) =>
      Effect.sync(() => {
        if (step !== previousStep) {
          runStepEffects(step);
        }
      }),
    ).pipe(Effect.as(Component.noop));
  },
);

const VisualViewportMount = Mount.makeStream("EntryVisualViewport", {}, () =>
  Stream.callback<number | null>((queue) =>
    Effect.gen(function* () {
      const viewport = window.visualViewport;

      if (!viewport) {
        return;
      }

      const measure = () => {
        const covered = window.innerHeight - viewport.height;
        const up = viewport.scale === 1 && covered > 120;

        Queue.offerUnsafe(queue, up ? Math.round(viewport.height) : null);

        if (up) {
          window.scrollTo(0, 0);
        }
      };

      measure();
      viewport.addEventListener("resize", measure);

      yield* Effect.addFinalizer(() => Effect.sync(() => viewport.removeEventListener("resize", measure)));
    }),
  ),
);

const LoadBrowserDraftMount = Mount.make(
  "EntryLoadBrowserDraft",
  { args: { competitionId: Schema.String } },
  (_element: HTMLElement, { competitionId }) =>
    Effect.sync(() => ({
      draft: readEntryDraft(competitionId),
      remembered: readRememberedGuest(),
    })),
);

const EntryPageMessage = UiSchema.TaggedEnum({
  HydratedDraft: { draft: EntryDraftSchema, remembered: trustedJson<GuestDetails>() },
  ViewportHeightChanged: { height: Schema.NullOr(Schema.Number) },
  NumberTextChanged: { text: Schema.String },
  SubmittedNumber: {},
  CheckedReference: {
    reference: Schema.Number,
    outcome: Schema.Literals(["free", "added", "registered", "failed"]),
  },
  FirstNameChanged: { name: Schema.String },
  LastNameChanged: { name: Schema.String },
  EmailChanged: { email: Schema.String },
  FocusedField: { target: Schema.Literals(["lastName", "email"]) },
  SubmittedYou: {},
  ListNumberChanged: { listNumber: Schema.String },
  SubmittedListNumber: {},
  PickedClass: { classId: Schema.String },
  PickedDivision: { divisionId: Schema.String },
  SubmittedChoice: {},
  ToggledTerms: {},
  SubmittedConfirm: {},
  RegistrationSucceeded: {},
  RegistrationFailed: { tag: Schema.UndefinedOr(Schema.String) },
  ClickedBack: {},
  OpenedRecovery: { email: Schema.String, autoSend: Schema.Boolean },
  RecoveryOpenChanged: { open: Schema.Boolean },
  RecoverySignedIn: {},
  ParticipantSyncedAfterRecovery: { registered: Schema.Boolean },
  SyncedStepRedirect: {},
});

const entryEventOf = (competition: LiveCompetition, session: SessionUser | null) => ({
  typed: competition.reference_mode === "typed",
  guest: session === null,
  nameless: session !== null && !session.name,
  hasClasses: competition.classes.length > 0,
  hasDivisions: competition.divisions.length > 0,
});

const joinSearch = (number: number | undefined): { readonly number?: number } =>
  number !== undefined ? { number } : {};

const EntryPageInner = Html.component({
  name: "EntryPage",
  props: Schema.Struct({
    slug: Schema.String,
    step: Schema.String,
    number: Schema.optional(Schema.Number),
    session: trustedJson<SessionUser | null>(),
  }),
  model: Schema.Struct({
    ready: Schema.Boolean,
    draft: EntryDraftSchema,
    remembered: trustedJson<GuestDetails>(),
    numberText: Schema.String,
    numberChecked: Schema.NullOr(
      Schema.Struct({
        number: Schema.Number,
        result: Schema.Literals(["registered", "failed"]),
      }),
    ),
    emailMissed: Schema.Boolean,
    termsMissed: Schema.Boolean,
    refused: Schema.NullOr(trustedJson<ErrorTag | "failed">()),
    nudgeSeq: Schema.Number,
    visibleHeight: Schema.NullOr(Schema.Number),
    recoveryOpen: Schema.Boolean,
    recoveryEmail: Schema.String,
    recoveryOpenSeq: Schema.Number,
    recoveryAutoSend: Schema.Boolean,
    awaitingRecoveryParticipant: Schema.Boolean,
  }),
  message: EntryPageMessage,
  queries: {
    competition: {
      query: LiveCompetitionQuery,
      args: ({ props }) => ({ slug: props.slug }),
    },
    participant: {
      query: MyParticipantQuery,
      args: ({ queries, props }) =>
        AsyncResult.isSuccess(queries.competition)
          ? { competitionId: queries.competition.value.id, signedIn: props.session !== null }
          : undefined,
      onChange: (result) =>
        AsyncResult.isSuccess(result) && result.value !== null
          ? EntryPageMessage.ParticipantSyncedAfterRecovery({ registered: true })
          : undefined,
    },
    providers: {
      query: SignInProvidersQuery,
      args: ({ props }) => (props.session !== null ? {} : undefined),
    },
  },
}).make({
  init: ($) => ({
    ready: false,
    draft: initialEntryDraft,
    remembered: { first_name: "", last_name: "", email: "" },
    numberText: $.props.number !== undefined ? String($.props.number) : "",
    numberChecked: null,
    emailMissed: false,
    termsMissed: false,
    refused: null,
    nudgeSeq: 0,
    visibleHeight: null,
    recoveryOpen: false,
    recoveryEmail: "",
    recoveryOpenSeq: 0,
    recoveryAutoSend: false,
    awaitingRecoveryParticipant: false,
  }),
  head: ({ queries }) => [
    Head.title(
      AsyncResult.isSuccess(queries.competition)
        ? `${m.live_entry_title()} · ${queries.competition.value.name} · Blikka`
        : "Blikka",
    ),
  ],
  onPropsChange: (props, previous) => {
    if (props.step !== previous.step || props.session !== previous.session) {
      return EntryPageMessage.SyncedStepRedirect();
    }

    return undefined;
  },
  update: {
    HydratedDraft: ($, { draft, remembered }) => {
      const numberText =
        draft.number !== null ? String(draft.number) : $.props.number !== undefined ? String($.props.number) : "";

      const nextStep = $.evolve({
        ready: true,
        draft,
        remembered,
        numberText,
      });

      if (!AsyncResult.isSuccess($.queries.competition)) {
        return nextStep;
      }

      const competition = $.queries.competition.value;
      const answers = entryAnswersOf(draft, competition, $.props.session, remembered);
      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const target = stepToShow($.props.step, steps, answers);

      if (target !== $.props.step) {
        return nextStep.run(
          AppNavigation.EventJoin.replace({
            params: { slug: $.props.slug, step: target },
            search: joinSearch($.props.number),
          }).pipe(Command.asNoop),
        );
      }

      return nextStep;
    },
    SyncedStepRedirect: ($) => {
      if (!$.model.ready || !AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      const competition = $.queries.competition.value;
      const answers = entryAnswersOf($.model.draft, competition, $.props.session, $.model.remembered);
      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const target = stepToShow($.props.step, steps, answers);

      const next = $.evolve({
        emailMissed: false,
        numberText:
          $.props.step === "number"
            ? $.model.draft.number !== null
              ? String($.model.draft.number)
              : $.props.number !== undefined
                ? String($.props.number)
                : $.model.numberText
            : $.model.numberText,
      });

      if (target !== $.props.step) {
        return next.run(
          AppNavigation.EventJoin.replace({
            params: { slug: $.props.slug, step: target },
            search: joinSearch($.props.number),
          }).pipe(Command.asNoop),
        );
      }

      return next;
    },
    ViewportHeightChanged: ($, { height }) => $.evolve({ visibleHeight: height }),
    NumberTextChanged: ($, { text }) => $.evolve({ numberText: text }),
    SubmittedNumber: ($) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      const competition = $.queries.competition.value;
      const reference = parseReference(competition.reference_prefix, $.model.numberText);

      if (reference === null) {
        return $.evolve({ nudgeSeq: $.model.nudgeSeq + 1 });
      }

      return $.run(
        HoldActiveInputKeyboard.make({}),
        CheckReferenceFresh.make({ competitionId: competition.id, reference }).pipe(
          Command.match({
            onSuccess: (outcome) => EntryPageMessage.CheckedReference({ reference, outcome }),
            onFailure: () => EntryPageMessage.CheckedReference({ reference, outcome: "failed" }),
          }),
        ),
      );
    },
    CheckedReference: ($, { reference, outcome }) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      if (outcome === "registered" || outcome === "failed") {
        return $.evolve({
          numberChecked: { number: reference, result: outcome },
          nudgeSeq: $.model.nudgeSeq + 1,
        });
      }

      const competition = $.queries.competition.value;

      const draft: EntryDraft = {
        ...$.model.draft,
        number: reference,
        claim: outcome === "added",
        asked: initialEntryDraft.asked,
      };

      const answers = entryAnswersOf(draft, competition, $.props.session, $.model.remembered);
      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const nextStep = stepAfter("number", steps, answers);

      return $.evolve({
        draft,
        numberChecked: null,
        refused: null,
      }).run(
        PersistDraftCommand.make({ competitionId: competition.id, draft }),
        AppNavigation.EventJoin.push({
          params: { slug: $.props.slug, step: nextStep },
          search: {},
        }).pipe(Command.asNoop),
      );
    },
    FirstNameChanged: ($, { name }) => {
      const draft: EntryDraft = { ...$.model.draft, typedFirstName: name };
      const base = $.evolve({ draft, refused: null });

      return AsyncResult.isSuccess($.queries.competition)
        ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
        : base;
    },
    LastNameChanged: ($, { name }) => {
      const draft: EntryDraft = { ...$.model.draft, typedLastName: name };
      const base = $.evolve({ draft, refused: null });

      return AsyncResult.isSuccess($.queries.competition)
        ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
        : base;
    },
    EmailChanged: ($, { email }) => {
      const draft: EntryDraft = {
        ...$.model.draft,
        typedEmail: email,
        asked: $.model.draft.asked.listNumber ? initialEntryDraft.asked : $.model.draft.asked,
      };

      const base = $.evolve({ draft, emailMissed: false, refused: null });

      return AsyncResult.isSuccess($.queries.competition)
        ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
        : base;
    },
    FocusedField: ($, { target }) =>
      $.run(HtmlCommand.focus(target === "lastName" ? LastNameRef : EmailRef, () => Component.noop)),
    SubmittedYou: ($) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      const competition = $.queries.competition.value;
      const answers = entryAnswersOf($.model.draft, competition, $.props.session, $.model.remembered);
      const signedIn = $.props.session !== null;
      const claim = isClaiming(answers);
      const emailValid = signedIn || isValidEmail(answers.email);
      const ready = emailValid && (claim || hasName(answers));

      if (!ready) {
        if (!claim && answers.firstName.trim() === "") {
          return $.evolve({ nudgeSeq: $.model.nudgeSeq + 1 }).run(
            HtmlCommand.focus(FirstNameRef, () => Component.noop),
          );
        }

        if (!claim && answers.lastName.trim() === "") {
          return $.evolve({ nudgeSeq: $.model.nudgeSeq + 1 }).run(HtmlCommand.focus(LastNameRef, () => Component.noop));
        }

        return $.evolve({
          emailMissed: answers.email.trim() !== "" ? true : $.model.emailMissed,
          nudgeSeq: $.model.nudgeSeq + 1,
        }).run(HtmlCommand.focus(EmailRef, () => Component.noop));
      }

      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const nextStep = stepAfter("you", steps, answers);

      return $.run(
        HoldActiveInputKeyboard.make({}),
        AppNavigation.EventJoin.push({
          params: { slug: $.props.slug, step: nextStep },
          search: {},
        }).pipe(Command.asNoop),
      );
    },
    ListNumberChanged: ($, { listNumber }) => {
      const draft: EntryDraft = { ...$.model.draft, listNumber };
      const base = $.evolve({ draft, refused: null });

      return AsyncResult.isSuccess($.queries.competition)
        ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
        : base;
    },
    SubmittedListNumber: ($) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      const competition = $.queries.competition.value;
      const answers = entryAnswersOf($.model.draft, competition, $.props.session, $.model.remembered);

      if (answers.listNumber === null) {
        return $.evolve({ nudgeSeq: $.model.nudgeSeq + 1 });
      }

      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const nextStep = stepAfter("list-number", steps, answers);

      return $.run(
        HoldActiveInputKeyboard.make({}),
        AppNavigation.EventJoin.push({
          params: { slug: $.props.slug, step: nextStep },
          search: {},
        }).pipe(Command.asNoop),
      );
    },
    PickedClass: ($, { classId }) => {
      const draft: EntryDraft = { ...$.model.draft, classId };
      const base = $.evolve({ draft, refused: null });

      return AsyncResult.isSuccess($.queries.competition)
        ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
        : base;
    },
    PickedDivision: ($, { divisionId }) => {
      const draft: EntryDraft = { ...$.model.draft, divisionId };
      const base = $.evolve({ draft, refused: null });

      return AsyncResult.isSuccess($.queries.competition)
        ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
        : base;
    },
    SubmittedChoice: ($) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      const competition = $.queries.competition.value;
      const answers = entryAnswersOf($.model.draft, competition, $.props.session, $.model.remembered);
      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const currentStep = stepToShow($.props.step, steps, answers);
      const value = currentStep === "class" ? answers.classId : answers.divisionId;

      if (value === null) {
        return $.evolve({ nudgeSeq: $.model.nudgeSeq + 1 });
      }

      const nextStep = stepAfter(currentStep, steps, answers);

      return $.run(
        AppNavigation.EventJoin.push({
          params: { slug: $.props.slug, step: nextStep },
          search: {},
        }).pipe(Command.asNoop),
      );
    },
    ToggledTerms: ($) => {
      const draft: EntryDraft = { ...$.model.draft, termsAccepted: !$.model.draft.termsAccepted };
      const base = $.evolve({ draft });

      return AsyncResult.isSuccess($.queries.competition)
        ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
        : base;
    },
    SubmittedConfirm: ($) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      if (!$.model.draft.termsAccepted) {
        return $.evolve({
          termsMissed: true,
          nudgeSeq: $.model.nudgeSeq + 1,
        }).run(HtmlCommand.focus(TermsCheckboxRef, () => Component.noop));
      }

      const competition = $.queries.competition.value;
      const answers = entryAnswersOf($.model.draft, competition, $.props.session, $.model.remembered);
      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const signedInAs = $.props.session;
      const claiming = isClaiming(answers);

      const typedName =
        signedInAs && !signedInAs.name
          ? { first_name: answers.firstName.trim(), last_name: answers.lastName.trim() }
          : null;

      return $.run(
        RegisterParticipant.make({
          competitionId: competition.id,
          registration: {
            acceptTerms: true,
            name: typedName,
            guest: signedInAs
              ? null
              : {
                  first_name: claiming ? "" : answers.firstName.trim(),
                  last_name: claiming ? "" : answers.lastName.trim(),
                  email: answers.email.trim(),
                },
            classId: steps.includes("class") ? answers.classId : null,
            divisionId: steps.includes("division") ? answers.divisionId : null,
            reference: referenceToSend(answers),
          },
        }).pipe(
          Command.match({
            onSuccess: () => EntryPageMessage.RegistrationSucceeded(),
            onFailure: (error) => EntryPageMessage.RegistrationFailed({ tag: error.tag }),
          }),
        ),
      );
    },
    RegistrationSucceeded: ($) => {
      const competitionId = AsyncResult.isSuccess($.queries.competition) ? $.queries.competition.value.id : "";

      return $.run(
        ...(competitionId ? [ClearDraftCommand.make({ competitionId })] : []),
        AppNavigation.EventWelcome.replace({ params: { slug: $.props.slug }, search: {} }).pipe(Command.asNoop),
      );
    },
    RegistrationFailed: ($, { tag }) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.model;
      }

      // SAFETY: ApiError tags emitted by the server belong to ErrorTag.
      const errorTag = tag as ErrorTag | undefined;
      const competition = $.queries.competition.value;
      const nextAsked = askedAfter($.model.draft.asked, errorTag);
      const draft: EntryDraft = { ...$.model.draft, asked: nextAsked };
      const answers = entryAnswersOf(draft, competition, $.props.session, $.model.remembered);
      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const targetStep = refusalStep(errorTag, steps);

      return $.evolve({
        draft,
        refused: errorTag ?? "failed",
      }).run(
        PersistDraftCommand.make({ competitionId: competition.id, draft }),
        AppNavigation.EventJoin.push({
          params: { slug: $.props.slug, step: targetStep },
          search: {},
        }).pipe(Command.asNoop),
      );
    },
    ClickedBack: ($) => {
      if (!AsyncResult.isSuccess($.queries.competition)) {
        return $.run(Router.Back.make({}).pipe(Command.asNoop));
      }

      const competition = $.queries.competition.value;
      const answers = entryAnswersOf($.model.draft, competition, $.props.session, $.model.remembered);
      const steps = entrySteps(entryEventOf(competition, $.props.session), answers);
      const current = stepToShow($.props.step, steps, answers);
      const before = stepBefore(current, steps);

      if (before) {
        return $.run(
          AppNavigation.EventJoin.push({
            params: { slug: $.props.slug, step: before },
            search: {},
          }).pipe(Command.asNoop),
        );
      }

      return $.run(
        AppNavigation.EventWelcome.push({ params: { slug: $.props.slug }, search: {} }).pipe(Command.asNoop),
      );
    },
    OpenedRecovery: ($, { email, autoSend }) =>
      $.evolve({
        recoveryOpen: true,
        recoveryEmail: email,
        recoveryAutoSend: autoSend,
        recoveryOpenSeq: $.model.recoveryOpenSeq + 1,
      }),
    RecoveryOpenChanged: ($, { open }) => $.evolve({ recoveryOpen: open }),
    RecoverySignedIn: ($) =>
      $.evolve({
        recoveryOpen: false,
        refused: null,
        awaitingRecoveryParticipant: true,
      }),
    ParticipantSyncedAfterRecovery: ($, { registered }) => {
      if (!registered || !$.model.awaitingRecoveryParticipant) {
        return $.model;
      }

      const competitionId = AsyncResult.isSuccess($.queries.competition) ? $.queries.competition.value.id : "";

      return $.evolve({ awaitingRecoveryParticipant: false }).run(
        ...(competitionId ? [ClearDraftCommand.make({ competitionId })] : []),
        AppNavigation.EventLive.replace({ params: { slug: $.props.slug } }).pipe(Command.asNoop),
      );
    },
  },
  view: (h, model) =>
    AsyncResult.match(h.queries.competition, {
      onInitial: () => RoutePending(h),
      onFailure: ({ cause }) => {
        const failure = Option.getOrUndefined(Cause.findErrorOption(cause));

        return failure && failure.status === 404 ? RouteNotFound(h) : RouteError(h);
      },
      onSuccess: ({ value: competition }) => {
        if (!model.ready) {
          return h.div
            .class("flex min-h-svh flex-col bg-muted")
            .onMount(
              LoadBrowserDraftMount({ competitionId: competition.id }).pipe(
                Mount.map(({ draft, remembered }) => EntryPageMessage.HydratedDraft({ draft, remembered })),
              ),
            );
        }

        const answers = entryAnswersOf(model.draft, competition, h.props.session, model.remembered);
        const steps = entrySteps(entryEventOf(competition, h.props.session), answers);
        const step = stepToShow(h.props.step, steps, answers);

        if (step !== h.props.step) {
          return h.div.style({ display: "contents" });
        }

        const at = steps.indexOf(step);
        const providers = AsyncResult.isSuccess(h.queries.providers) ? h.queries.providers.value : undefined;
        const signedIn = h.props.session !== null;

        let container = h.div
          .class("flex min-h-svh flex-col bg-muted data-keyboard:scroll-pb-28 data-keyboard:overflow-y-auto")
          .onMount(
            VisualViewportMount().pipe(Mount.map((height) => EntryPageMessage.ViewportHeightChanged({ height }))),
          );

        if (model.visibleHeight !== null) {
          container = container.attr("data-keyboard", "").style({ height: `${model.visibleHeight}px`, minHeight: "0" });
        }

        const stepBody =
          step === "number"
            ? NumberStep(h, {
                competition,
                answers,
                steps,
                text: model.numberText,
                checked: model.numberChecked,
                refused: model.refused,
                signedIn,
                checking: h.isRunning(CheckReferenceFresh),
                nudgeSeq: model.nudgeSeq,
                onChangeText: (text) => EntryPageMessage.NumberTextChanged({ text }),
                onSubmit: EntryPageMessage.SubmittedNumber(),
                onRecover: EntryPageMessage.OpenedRecovery({ email: answers.email.trim(), autoSend: false }),
              })
            : step === "you"
              ? YouStep(h, {
                  competition,
                  answers,
                  steps,
                  refused: model.refused,
                  signedIn,
                  emailMissed: model.emailMissed,
                  nudgeSeq: model.nudgeSeq,
                  onFirstName: (name) => EntryPageMessage.FirstNameChanged({ name }),
                  onLastName: (name) => EntryPageMessage.LastNameChanged({ name }),
                  onEmail: (email) => EntryPageMessage.EmailChanged({ email }),
                  onFocusLastName: EntryPageMessage.FocusedField({ target: "lastName" }),
                  onFocusEmail: EntryPageMessage.FocusedField({ target: "email" }),
                  onSubmit: EntryPageMessage.SubmittedYou(),
                  onRecover: (email) => EntryPageMessage.OpenedRecovery({ email, autoSend: true }),
                })
              : step === "list-number"
                ? ListNumberStep(h, {
                    competition,
                    steps,
                    text: model.draft.listNumber,
                    refused: model.refused,
                    nudgeSeq: model.nudgeSeq,
                    onChange: (listNumber) => EntryPageMessage.ListNumberChanged({ listNumber }),
                    onSubmit: EntryPageMessage.SubmittedListNumber(),
                  })
                : step === "class" || step === "division"
                  ? ChoiceStep(h, {
                      competition,
                      answers,
                      steps,
                      kind: step,
                      refused: model.refused,
                      nudgeSeq: model.nudgeSeq,
                      onPick: (id) =>
                        step === "class"
                          ? EntryPageMessage.PickedClass({ classId: id })
                          : EntryPageMessage.PickedDivision({ divisionId: id }),
                      onSubmit: EntryPageMessage.SubmittedChoice(),
                    })
                  : ConfirmStep(h, {
                      competition,
                      answers,
                      steps,
                      numberParam: h.props.number,
                      signedInAs: h.props.session,
                      providers,
                      termsAccepted: model.draft.termsAccepted,
                      termsMissed: model.termsMissed,
                      refused: model.refused,
                      pending: h.isRunning(RegisterParticipant),
                      nudgeSeq: model.nudgeSeq,
                      onToggleTerms: EntryPageMessage.ToggledTerms(),
                      onSubmit: EntryPageMessage.SubmittedConfirm(),
                    });

        return container.children(
          h.header.class("mx-auto flex w-full max-w-md items-center gap-2 px-2 pt-2 sm:px-3").children(
            UiButton(h, {
              variant: "ghost",
              "aria-label": m.live_entry_back(),
              class: "size-11 shrink-0",
              onClick: EntryPageMessage.ClickedBack(),
              children: IconChevronLeft(h, { size: 24 }),
            }),
            h.div
              .attr("role", "progressbar")
              .attr("data-slot", "progress")
              .attr("aria-valuemin", "0")
              .attr("aria-valuemax", String(steps.length))
              .attr("aria-valuenow", String(at + 1))
              .attr("aria-label", m.live_entry_step_of({ at: at + 1, total: steps.length }))
              .class("flex flex-1 gap-1.5 pe-13")
              .children(
                ...steps.map((each, index) => {
                  let indicator = h.span.class(
                    "block size-full origin-left scale-x-0 rounded-full bg-foreground transition-transform duration-250 ease-(--ease-snappy) data-done:scale-x-100 rtl:origin-right motion-reduce:scale-x-100 motion-reduce:opacity-0 motion-reduce:transition-opacity motion-reduce:data-done:opacity-100",
                  );

                  if (index <= at) {
                    indicator = indicator.attr("data-done", "");
                  }

                  return h.span
                    .key(each)
                    .attr("aria-hidden", "true")
                    .class("h-1 flex-1 overflow-hidden rounded-full bg-foreground/10")
                    .children(indicator);
                }),
              ),
          ),
          h.main
            .class("mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-5 sm:px-5")
            .onMount(SlideStepMount({ step }))
            .children(
              h.p.class("mb-2 truncate text-center text-sm text-muted-foreground").children(competition.name),
              stepBody,
            ),
          EntryRecoverySheet(h, {
            key: "recovery-sheet",
            props: {
              open: model.recoveryOpen,
              initialEmail: model.recoveryEmail,
              openSeq: model.recoveryOpenSeq,
              autoSend: model.recoveryAutoSend,
            },
            onEmit: {
              OpenChanged: ({ open }) => EntryPageMessage.RecoveryOpenChanged({ open }),
              SignedIn: () => EntryPageMessage.RecoverySignedIn(),
            },
          }),
        );
      },
    }),
});

export const EntryPage = EntryPageInner.pipe(Component.provide(Layer.mergeAll(CheckReferenceFresh.layer)));
