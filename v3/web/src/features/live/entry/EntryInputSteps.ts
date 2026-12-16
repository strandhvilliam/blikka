import * as Html from "effect/ui/html/Html";
import type { ErrorTag } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { FormError } from "@/components/FormError.ts";
import { IconId } from "@/components/icons.ts";
import { ReferenceInput } from "@/components/ReferenceInput.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { isValidEmail } from "@/lib/email.ts";
import { formatReference, parseReference } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";
import { type EntryAnswers, type EntryStep, isClaiming, referenceToSend } from "../entry.logic.ts";
import {
  cellField,
  ContinueButton,
  group,
  NudgeElement,
  refusalForStep,
  refusalText,
  rowInput,
  rowLabel,
  StepScreen,
} from "../EntryStepFrame.ts";

export const FirstNameRef = Html.ref("EntryFirstName", "input");
export const LastNameRef = Html.ref("EntryLastName", "input");
export const EmailRef = Html.ref("EntryEmail", "input");

export const NumberStep = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly answers: EntryAnswers;
    readonly steps: ReadonlyArray<EntryStep>;
    readonly text: string;
    readonly checked: { readonly number: number; readonly result: "registered" | "failed" } | null;
    readonly refused: ErrorTag | "failed" | null;
    readonly signedIn: boolean;
    readonly checking: boolean;
    readonly nudgeSeq: number;
    readonly onChangeText: (text: string) => M;
    readonly onSubmit: M;
    readonly onRecover: M;
  },
) => {
  const { competition, answers, steps, text, checked, signedIn, checking, nudgeSeq } = opts;
  const refused = refusalForStep(opts.refused, steps, "number");
  const reference = parseReference(competition.reference_prefix, text);
  const result = checked && checked.number === reference ? checked.result : null;

  const error =
    result === "registered"
      ? m.live_entry_number_taken({ number: formatReference(competition, reference ?? 0) })
      : result === "failed"
        ? m.live_entry_number_check_failed()
        : refused && reference === answers.number
          ? refusalText("ReferenceTaken")
          : text !== "" && reference === null
            ? m.live_entry_number_min()
            : null;

  let fieldRoot = h.div.attr("data-slot", "field").class("gap-2.5");

  if (error) {
    fieldRoot = fieldRoot.attr("data-invalid", "");
  }

  return StepScreen(h, {
    title: m.live_entry_number_question(),
    onSubmit: opts.onSubmit,
    action: ContinueButton(h, { pending: checking }),
    children: [
      fieldRoot.children(
        h.label.attr("data-slot", "field-label").class("sr-only").children(m.live_entry_number_label()),
        h.div
          .attr("data-entry-cell", "")
          .class(cellField)
          .onMount(NudgeElement({ seq: nudgeSeq }))
          .children(
            ReferenceInput(h, {
              autoFocus: true,
              large: true,
              prefix: competition.reference_prefix,
              placeholder: "0".repeat(competition.reference_digits ?? 0) || undefined,
              value: text,
              onChange: opts.onChangeText,
            }),
          ),
        error ? h.p.attr("data-slot", "field-error").attr("role", "alert").class("font-medium").children(error) : null,
        h.p
          .attr("data-slot", "field-description")
          .class("flex gap-2 text-pretty")
          .children(
            IconId(h, { size: 18, class: "mt-px shrink-0" }),
            result === "registered" ? m.live_entry_number_taken_help() : m.live_entry_number_hint(),
          ),
      ),
      !signedIn && result === "registered"
        ? UiButton(h, {
            class: "h-12 text-base [--button-bg:var(--ui-card)]",
            onClick: opts.onRecover,
            children: m.live_entry_recover_with_email(),
          })
        : null,
    ],
  });
};

export const YouStep = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly answers: EntryAnswers;
    readonly steps: ReadonlyArray<EntryStep>;
    readonly refused: ErrorTag | "failed" | null;
    readonly signedIn: boolean;
    readonly emailMissed: boolean;
    readonly nudgeSeq: number;
    readonly onFirstName: (name: string) => M;
    readonly onLastName: (name: string) => M;
    readonly onEmail: (email: string) => M;
    readonly onFocusLastName: M;
    readonly onFocusEmail: M;
    readonly onSubmit: M;
    readonly onRecover: (email: string) => M;
  },
) => {
  const { competition, answers, steps, signedIn, emailMissed, nudgeSeq } = opts;
  const refused = refusalForStep(opts.refused, steps, "you");
  const claim = isClaiming(answers);
  const reference = referenceToSend(answers);
  const emailValid = signedIn || isValidEmail(answers.email);
  const emailInvalid = !signedIn && emailMissed && answers.email.trim() !== "" && !emailValid;

  const error = emailInvalid
    ? m.live_entry_email_invalid()
    : refused
      ? (refusalText(refused) ?? m.live_entry_refused_check_email())
      : null;

  let emailField = h.div.attr("data-slot", "field").class("flex-row items-center gap-3 px-4");

  if (emailInvalid || refused) {
    emailField = emailField.attr("data-invalid", "");
  }

  return StepScreen(h, {
    title: signedIn
      ? m.live_entry_name_question()
      : claim
        ? m.live_entry_email_question()
        : m.live_entry_you_question(),
    description: signedIn
      ? m.live_entry_name_hint()
      : claim && reference !== null
        ? m.live_entry_on_the_list({ number: formatReference(competition, reference) })
        : undefined,
    onSubmit: opts.onSubmit,
    action: ContinueButton(h),
    children: [
      h.div
        .attr("data-entry-cell", "")
        .class(group)
        .onMount(NudgeElement({ seq: nudgeSeq }))
        .children(
          ...(!claim
            ? [
                h.div
                  .attr("data-slot", "field")
                  .class("flex-row items-center gap-3 px-4")
                  .children(
                    h.label.attr("data-slot", "field-label").class(rowLabel).children(m.live_entry_first_name()),
                    UiInput(h, {
                      autofocus: !refused,
                      autocomplete: "given-name",
                      required: true,
                      maxLength: 100,
                      class: rowInput,
                      value: answers.firstName,
                      onInput: opts.onFirstName,
                    })
                      .ref(FirstNameRef)
                      .attrs({ autocapitalize: "words", autocorrect: "off", enterkeyhint: "next" })
                      .on(
                        "keydown",
                        ({ key, composing }) => (key === "Enter" && !composing ? opts.onFocusLastName : undefined),
                        { preventDefault: true },
                      ),
                  ),
                h.div
                  .attr("data-slot", "field")
                  .class("flex-row items-center gap-3 px-4")
                  .children(
                    h.label.attr("data-slot", "field-label").class(rowLabel).children(m.live_entry_last_name()),
                    UiInput(h, {
                      autocomplete: "family-name",
                      required: true,
                      maxLength: 100,
                      class: rowInput,
                      value: answers.lastName,
                      onInput: opts.onLastName,
                    })
                      .ref(LastNameRef)
                      .attrs({
                        autocapitalize: "words",
                        autocorrect: "off",
                        enterkeyhint: signedIn ? "done" : "next",
                      })
                      .on(
                        "keydown",
                        ({ key, composing }) =>
                          !signedIn && key === "Enter" && !composing ? opts.onFocusEmail : undefined,
                        { preventDefault: true },
                      ),
                  ),
              ]
            : []),
          !signedIn
            ? emailField.children(
                h.label.attr("data-slot", "field-label").class(rowLabel).children(m.live_entry_email()),
                UiInput(h, {
                  autofocus: claim || Boolean(refused),
                  type: "email",
                  autocomplete: "email",
                  required: true,
                  invalid: emailInvalid || Boolean(refused),
                  maxLength: 254,
                  class: rowInput,
                  value: answers.email,
                  onInput: opts.onEmail,
                })
                  .ref(EmailRef)
                  .attrs({ spellcheck: "false", enterkeyhint: "next" }),
              )
            : null,
        ),
      error ? FormError(h, error, "px-1") : null,
      !signedIn && refused === "AlreadyRegistered" && answers.email.trim() !== ""
        ? UiButton(h, {
            class: "h-12 text-base [--button-bg:var(--ui-card)]",
            onClick: opts.onRecover(answers.email.trim()),
            children: m.live_entry_recover_send_code(),
          })
        : null,
    ],
  });
};

export const ListNumberStep = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly steps: ReadonlyArray<EntryStep>;
    readonly text: string;
    readonly refused: ErrorTag | "failed" | null;
    readonly nudgeSeq: number;
    readonly onChange: (listNumber: string) => M;
    readonly onSubmit: M;
  },
) => {
  const { competition, steps, text, nudgeSeq } = opts;
  const refused = refusalForStep(opts.refused, steps, "list-number");

  const error =
    refused === "ReferenceTaken" ? m.live_entry_list_number_taken() : refused ? (refusalText(refused) ?? null) : null;

  let fieldRoot = h.div.attr("data-slot", "field");

  if (error) {
    fieldRoot = fieldRoot.attr("data-invalid", "");
  }

  return StepScreen(h, {
    title: m.live_entry_number_question(),
    description: m.live_entry_list_number_hint(),
    onSubmit: opts.onSubmit,
    action: ContinueButton(h),
    children: fieldRoot.children(
      h.label.attr("data-slot", "field-label").class("sr-only").children(m.live_entry_number_label()),
      h.div
        .attr("data-entry-cell", "")
        .class(cellField)
        .onMount(NudgeElement({ seq: nudgeSeq }))
        .children(
          ReferenceInput(h, {
            autoFocus: true,
            large: true,
            prefix: competition.reference_prefix,
            placeholder: "0".repeat(competition.reference_digits ?? 0) || undefined,
            value: text,
            onChange: opts.onChange,
          }),
        ),
      error ? h.p.attr("data-slot", "field-error").attr("role", "alert").children(error) : null,
    ),
  });
};
