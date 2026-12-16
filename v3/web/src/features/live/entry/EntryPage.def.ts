import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as Mount from "effect/ui/Mount";
import * as UiSchema from "effect/ui/UiSchema";
import { ApiClient, ApiError, type ErrorTag, trustedJson, unwrapEffect } from "@/api/client.ts";
import { type GuestDetails, type LiveCompetition, LiveCompetitionQuery, MyParticipantQuery } from "@/api/live.ts";
import { type SessionUser, SignInProvidersQuery } from "@/api/session.ts";
import { ENTRY_STEPS } from "../entry.logic.ts";
import {
  EntryDraftSchema,
  forgetEntry,
  readEntryDraft,
  readRememberedGuest,
  writeEntryDraft,
} from "../EntryStepFrame.ts";
import { holdKeyboard, releaseKeyboard } from "../keyboard.ts";

export class CheckReferenceFresh extends Command.Service<CheckReferenceFresh>()("live/CheckReferenceFresh", {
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

export const PersistDraftCommand = Command.make(
  "PersistEntryDraft",
  { args: { competitionId: Schema.String, draft: EntryDraftSchema } },
  ({ competitionId, draft }) =>
    Effect.sync(() => {
      writeEntryDraft(competitionId, draft);

      return Component.noop;
    }),
);

export const ClearDraftCommand = Command.make(
  "ClearEntryDraft",
  { args: { competitionId: Schema.String } },
  ({ competitionId }) =>
    Effect.sync(() => {
      forgetEntry(competitionId);

      return Component.noop;
    }),
);

export const HoldActiveInputKeyboard = Command.make("HoldActiveInputKeyboard", {}, () =>
  Effect.sync(() => {
    if (document.activeElement instanceof HTMLInputElement) {
      holdKeyboard();
    }

    return Component.noop;
  }),
);

export const SlideStepMount = Mount.make(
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

export const VisualViewportMount = Mount.makeStream("EntryVisualViewport", {}, () =>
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

export const LoadBrowserDraftMount = Mount.make(
  "EntryLoadBrowserDraft",
  { args: { competitionId: Schema.String } },
  (_element: HTMLElement, { competitionId }) =>
    Effect.sync(() => ({
      draft: readEntryDraft(competitionId),
      remembered: readRememberedGuest(),
    })),
);

export const EntryPageMessage = UiSchema.TaggedEnum({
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

export const entryEventOf = (competition: LiveCompetition, session: SessionUser | null) => ({
  typed: competition.reference_mode === "typed",
  guest: session === null,
  nameless: session !== null && !session.name,
  hasClasses: competition.classes.length > 0,
  hasDivisions: competition.divisions.length > 0,
});

export const joinSearch = (number: number | undefined): { readonly number?: number } =>
  number !== undefined ? { number } : {};

export const EntryPageDef = Html.component({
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
});
