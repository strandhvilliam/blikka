import * as Cause from "effect/Cause";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Component from "effect/ui/Component";
import * as Head from "effect/ui/Head";
import * as Mount from "effect/ui/Mount";
import { RegisterParticipant } from "@/api/live.ts";
import { IconChevronLeft } from "@/components/icons.ts";
import { RouteError, RouteNotFound, RoutePending } from "@/components/RouteStates.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { m } from "@/paraglide/messages.js";
import { entrySteps, stepToShow } from "./entry.logic.ts";
import {
  CheckReferenceFresh,
  EntryPageDef,
  EntryPageMessage,
  entryEventOf,
  LoadBrowserDraftMount,
  VisualViewportMount,
} from "./entry/EntryPage.def.ts";
import { entryPageUpdate } from "./entry/EntryPage.update.ts";
import { EntryRecoverySheet } from "./EntryRecoverySheet.ts";
import { entryAnswersOf, initialEntryDraft } from "./EntryStepFrame.ts";
import { ChoiceStep, ConfirmStep, ListNumberStep, NumberStep, YouStep } from "./EntrySteps.ts";
import { EntryTermsSheet } from "./EntryTermsSheet.ts";

const EntryPageInner = EntryPageDef.make({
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
    termsSheetOpen: false,
    termsSheetTab: "organizer",
    termsSheetLanguage: null,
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
  update: entryPageUpdate,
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
                      onOpenTerms: (tab) => EntryPageMessage.OpenedTermsSheet({ tab }),
                      onSubmit: EntryPageMessage.SubmittedConfirm(),
                    });

        return container.children(
          h.header
            .class(
              "mx-auto flex w-full max-w-md items-center gap-2 px-2 pt-[calc(0.5rem+env(safe-area-inset-top,0px))] sm:px-3",
            )
            .children(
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
          EntryTermsSheet(h, {
            open: model.termsSheetOpen,
            tab: model.termsSheetTab,
            languageOverride: model.termsSheetLanguage,
            competition,
            onOpenChange: (open) => EntryPageMessage.TermsSheetOpenChanged({ open }),
            onPickTab: (tab) => EntryPageMessage.TermsSheetTabChanged({ tab }),
            onPickLanguage: (language) => EntryPageMessage.TermsSheetLanguageChanged({ language }),
          }),
        );
      },
    }),
});

export const EntryPage = EntryPageInner.pipe(Component.provide(Layer.mergeAll(CheckReferenceFresh.layer)));
