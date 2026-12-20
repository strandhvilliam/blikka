import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as Router from "effect/ui/Router";
import type { ErrorTag } from "@/api/client.ts";
import { RegisterParticipant } from "@/api/live.ts";
import { isValidEmail } from "@/lib/email.ts";
import { parseReference } from "@/lib/reference.ts";
import { AppNavigation } from "@/routes/routes.ts";
import {
  askedAfter,
  entrySteps,
  hasName,
  isClaiming,
  referenceToSend,
  refusalStep,
  stepAfter,
  stepBefore,
  stepToShow,
} from "../entry.logic.ts";
import { type EntryDraft, entryAnswersOf, initialEntryDraft } from "../EntryStepFrame.ts";
import { EmailRef, FirstNameRef, LastNameRef, TermsCheckboxRef } from "../EntrySteps.ts";
import {
  CheckReferenceFresh,
  ClearDraftCommand,
  EntryPageDef,
  EntryPageMessage,
  entryEventOf,
  HoldActiveInputKeyboard,
  joinSearch,
  PersistDraftCommand,
} from "./EntryPage.def.ts";

export const entryPageUpdate = {
  HydratedDraft: EntryPageDef.update("HydratedDraft", ($, { draft, remembered }) => {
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
  }),

  SyncedStepRedirect: EntryPageDef.update("SyncedStepRedirect", ($) => {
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
  }),

  ViewportHeightChanged: EntryPageDef.update("ViewportHeightChanged", ($, { height }) =>
    $.evolve({ visibleHeight: height }),
  ),

  NumberTextChanged: EntryPageDef.update("NumberTextChanged", ($, { text }) => $.evolve({ numberText: text })),

  SubmittedNumber: EntryPageDef.update("SubmittedNumber", ($) => {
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
  }),

  CheckedReference: EntryPageDef.update("CheckedReference", ($, { reference, outcome }) => {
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
  }),

  FirstNameChanged: EntryPageDef.update("FirstNameChanged", ($, { name }) => {
    const draft: EntryDraft = { ...$.model.draft, typedFirstName: name };
    const base = $.evolve({ draft, refused: null });

    return AsyncResult.isSuccess($.queries.competition)
      ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
      : base;
  }),

  LastNameChanged: EntryPageDef.update("LastNameChanged", ($, { name }) => {
    const draft: EntryDraft = { ...$.model.draft, typedLastName: name };
    const base = $.evolve({ draft, refused: null });

    return AsyncResult.isSuccess($.queries.competition)
      ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
      : base;
  }),

  EmailChanged: EntryPageDef.update("EmailChanged", ($, { email }) => {
    const draft: EntryDraft = {
      ...$.model.draft,
      typedEmail: email,
      asked: $.model.draft.asked.listNumber ? initialEntryDraft.asked : $.model.draft.asked,
    };

    const base = $.evolve({ draft, emailMissed: false, refused: null });

    return AsyncResult.isSuccess($.queries.competition)
      ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
      : base;
  }),

  FocusedField: EntryPageDef.update("FocusedField", ($, { target }) =>
    $.run(HtmlCommand.focus(target === "lastName" ? LastNameRef : EmailRef, () => Component.noop)),
  ),

  SubmittedYou: EntryPageDef.update("SubmittedYou", ($) => {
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
        return $.evolve({ nudgeSeq: $.model.nudgeSeq + 1 }).run(HtmlCommand.focus(FirstNameRef, () => Component.noop));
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
  }),

  ListNumberChanged: EntryPageDef.update("ListNumberChanged", ($, { listNumber }) => {
    const draft: EntryDraft = { ...$.model.draft, listNumber };
    const base = $.evolve({ draft, refused: null });

    return AsyncResult.isSuccess($.queries.competition)
      ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
      : base;
  }),

  SubmittedListNumber: EntryPageDef.update("SubmittedListNumber", ($) => {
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
  }),

  PickedClass: EntryPageDef.update("PickedClass", ($, { classId }) => {
    const draft: EntryDraft = { ...$.model.draft, classId };
    const base = $.evolve({ draft, refused: null });

    return AsyncResult.isSuccess($.queries.competition)
      ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
      : base;
  }),

  PickedDivision: EntryPageDef.update("PickedDivision", ($, { divisionId }) => {
    const draft: EntryDraft = { ...$.model.draft, divisionId };
    const base = $.evolve({ draft, refused: null });

    return AsyncResult.isSuccess($.queries.competition)
      ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
      : base;
  }),

  SubmittedChoice: EntryPageDef.update("SubmittedChoice", ($) => {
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
  }),

  ToggledTerms: EntryPageDef.update("ToggledTerms", ($) => {
    const draft: EntryDraft = { ...$.model.draft, termsAccepted: !$.model.draft.termsAccepted };
    const base = $.evolve({ draft });

    return AsyncResult.isSuccess($.queries.competition)
      ? base.run(PersistDraftCommand.make({ competitionId: $.queries.competition.value.id, draft }))
      : base;
  }),

  OpenedTermsSheet: EntryPageDef.update("OpenedTermsSheet", ($, { tab }) =>
    $.evolve({ termsSheetOpen: true, termsSheetTab: tab }),
  ),

  TermsSheetOpenChanged: EntryPageDef.update("TermsSheetOpenChanged", ($, { open }) =>
    $.evolve({ termsSheetOpen: open }),
  ),

  TermsSheetTabChanged: EntryPageDef.update("TermsSheetTabChanged", ($, { tab }) => $.evolve({ termsSheetTab: tab })),

  TermsSheetLanguageChanged: EntryPageDef.update("TermsSheetLanguageChanged", ($, { language }) =>
    $.evolve({ termsSheetLanguage: language }),
  ),

  SubmittedConfirm: EntryPageDef.update("SubmittedConfirm", ($) => {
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
  }),

  RegistrationSucceeded: EntryPageDef.update("RegistrationSucceeded", ($) => {
    const competitionId = AsyncResult.isSuccess($.queries.competition) ? $.queries.competition.value.id : "";

    return $.run(
      ...(competitionId ? [ClearDraftCommand.make({ competitionId })] : []),
      AppNavigation.EventWelcome.replace({ params: { slug: $.props.slug }, search: {} }).pipe(Command.asNoop),
    );
  }),

  RegistrationFailed: EntryPageDef.update("RegistrationFailed", ($, { tag }) => {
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
  }),

  ClickedBack: EntryPageDef.update("ClickedBack", ($) => {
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

    return $.run(AppNavigation.EventWelcome.push({ params: { slug: $.props.slug }, search: {} }).pipe(Command.asNoop));
  }),

  OpenedRecovery: EntryPageDef.update("OpenedRecovery", ($, { email, autoSend }) =>
    $.evolve({
      recoveryOpen: true,
      recoveryEmail: email,
      recoveryAutoSend: autoSend,
      recoveryOpenSeq: $.model.recoveryOpenSeq + 1,
    }),
  ),

  RecoveryOpenChanged: EntryPageDef.update("RecoveryOpenChanged", ($, { open }) => $.evolve({ recoveryOpen: open })),

  RecoverySignedIn: EntryPageDef.update("RecoverySignedIn", ($) =>
    $.evolve({
      recoveryOpen: false,
      refused: null,
      awaitingRecoveryParticipant: true,
    }),
  ),

  ParticipantSyncedAfterRecovery: EntryPageDef.update("ParticipantSyncedAfterRecovery", ($, { registered }) => {
    if (!registered || !$.model.awaitingRecoveryParticipant) {
      return $.model;
    }

    const competitionId = AsyncResult.isSuccess($.queries.competition) ? $.queries.competition.value.id : "";

    return $.evolve({ awaitingRecoveryParticipant: false }).run(
      ...(competitionId ? [ClearDraftCommand.make({ competitionId })] : []),
      AppNavigation.EventLive.replace({ params: { slug: $.props.slug } }).pipe(Command.asNoop),
    );
  }),
};
