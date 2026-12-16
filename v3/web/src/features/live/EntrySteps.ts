import * as Html from "effect/ui/html/Html";
import type { ErrorTag } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { type DivisionIcon, DivisionIconView } from "@/components/divisionIcons.ts";
import { FormError } from "@/components/FormError.ts";
import { GoogleMark } from "@/components/GoogleMark.ts";
import { IconCheck, IconChevronRight, IconId, IconMail } from "@/components/icons.ts";
import { ReferenceInput } from "@/components/ReferenceInput.ts";
import { UiButton, UiCheckbox, UiInput } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { isValidEmail } from "@/lib/email.ts";
import { fullName } from "@/lib/names.ts";
import { formatReference, parseReference } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";
import { type EntryAnswers, type EntryStep, isClaiming, referenceToSend } from "./entry.logic.ts";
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
} from "./EntryStepFrame.ts";

export const FirstNameRef = Html.ref("EntryFirstName", "input");
export const LastNameRef = Html.ref("EntryLastName", "input");
export const EmailRef = Html.ref("EntryEmail", "input");
export const TermsCheckboxRef = Html.ref("EntryTermsCheckbox", "button");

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

export const ChoiceStep = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly answers: EntryAnswers;
    readonly steps: ReadonlyArray<EntryStep>;
    readonly kind: "class" | "division";
    readonly refused: ErrorTag | "failed" | null;
    readonly nudgeSeq: number;
    readonly onPick: (id: string) => M;
    readonly onSubmit: M;
  },
) => {
  const { competition, answers, steps, kind, nudgeSeq } = opts;
  const refused = refusalForStep(opts.refused, steps, kind);
  const value = kind === "class" ? answers.classId : answers.divisionId;

  const options: ReadonlyArray<{
    readonly value: string;
    readonly label: string;
    readonly description?: string | null;
    readonly icon?: DivisionIcon | undefined;
  }> =
    kind === "class"
      ? competition.classes.map((c) => ({ value: c.id, label: c.name, description: c.description }))
      : competition.divisions.map((d) => ({ value: d.id, label: d.name, icon: d.icon }));

  return StepScreen(h, {
    titleId: `entry-${kind}`,
    title: kind === "class" ? m.live_entry_class_question() : m.live_entry_division_question(),
    error: refused ? refusalText(refused) : undefined,
    onSubmit: opts.onSubmit,
    action: ContinueButton(h),
    children: h.div
      .attr("role", "radiogroup")
      .attr("aria-labelledby", `entry-${kind}`)
      .class("flex flex-col gap-3")
      .onMount(NudgeElement({ seq: nudgeSeq }))
      .children(
        ...options.map((option) => {
          const checked = value === option.value;
          const labelId = `entry-${kind}-${option.value}`;
          const descId = `${labelId}-description`;

          let radio = h.button
            .attr("type", "button")
            .attr("role", "radio")
            .attr("aria-checked", checked ? "true" : "false")
            .attr("aria-labelledby", labelId)
            .attr("data-slot", "radio")
            .attr("data-entry-control", "")
            .class(
              "relative size-6 border-[1.5px] bg-transparent focus-visible:outline-none data-checked:border-transparent",
            )
            .on("click", opts.onPick(option.value));

          if (option.description) {
            radio = radio.attr("aria-describedby", descId);
          }

          if (checked) {
            radio = radio.attr("data-checked", "");
          } else {
            radio = radio.attr("data-unchecked", "");
          }

          return h.label
            .key(option.value)
            .class(
              "relative flex min-h-18 cursor-pointer items-center gap-4 rounded-2xl border border-foreground/10 bg-card px-5 py-4 text-base shadow-[0_1px_2px_rgb(0_0_0/0.04)] inset-ring-1 inset-ring-transparent [transition:border-color_150ms_ease,box-shadow_150ms_ease,scale_150ms_var(--ease-snappy)] select-none not-has-data-checked:pointer-fine:hover:border-foreground/25 has-data-checked:border-foreground has-data-checked:inset-ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ui-ring-border) motion-safe:active:scale-[0.99]",
            )
            .on("click", opts.onPick(option.value))
            .children(
              option.icon
                ? h.span
                    .attr("aria-hidden", "true")
                    .class(
                      checked
                        ? "flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground transition-colors"
                        : "flex size-10 shrink-0 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground transition-colors",
                    )
                    .children(DivisionIconView(h, option.icon, { class: "size-5", stroke: 1.75 }))
                : null,
              h.span
                .class("flex min-w-0 flex-1 flex-col gap-1")
                .children(
                  h.span
                    .attr("id", labelId)
                    .class("leading-snug font-medium text-pretty wrap-anywhere")
                    .children(option.label),
                  option.description
                    ? h.span
                        .attr("id", descId)
                        .class("text-sm leading-snug text-pretty text-muted-foreground")
                        .children(option.description)
                    : null,
                ),
              radio.children(
                checked
                  ? h.span
                      .attr("data-slot", "radio-indicator")
                      .class(
                        "absolute -inset-[1.5px] flex size-auto items-center justify-center rounded-full bg-foreground text-background transition-[opacity,scale] duration-120 ease-(--ease-snappy) data-starting-style:opacity-0 motion-safe:data-starting-style:scale-90",
                      )
                      .children(IconCheck(h, { stroke: 2.75, class: "size-3.5" }))
                  : null,
              ),
            );
        }),
      ),
  });
};

export const ConfirmStep = <M>(
  h: Html.H<M>,
  opts: {
    readonly competition: LiveCompetition;
    readonly answers: EntryAnswers;
    readonly steps: ReadonlyArray<EntryStep>;
    readonly numberParam: number | undefined;
    readonly signedInAs: { readonly name: string; readonly email: string } | null;
    readonly providers: ReadonlyArray<string> | undefined;
    readonly termsAccepted: boolean;
    readonly termsMissed: boolean;
    readonly refused: ErrorTag | "failed" | null;
    readonly pending: boolean;
    readonly nudgeSeq: number;
    readonly onToggleTerms: M;
    readonly onSubmit: M;
  },
) => {
  const { competition, answers, steps, signedInAs, providers, termsAccepted, termsMissed, pending, nudgeSeq } = opts;
  const refused = refusalForStep(opts.refused, steps, "confirm");
  const missed = termsMissed && !termsAccepted;
  const claiming = isClaiming(answers);

  const typedName =
    signedInAs && !signedInAs.name
      ? { first_name: answers.firstName.trim(), last_name: answers.lastName.trim() }
      : null;

  const className = competition.classes.find((c) => c.id === answers.classId)?.name;
  const division = competition.divisions.find((d) => d.id === answers.divisionId);
  const formatNum = (reference: number) => h.span.class("font-mono").children(formatReference(competition, reference));

  const rows: Array<{
    readonly step: EntryStep | null;
    readonly label: string;
    readonly badge?: UiChild<M> | undefined;
    readonly value: UiChild<M>;
  }> = [];

  if (answers.number !== null && steps.includes("number")) {
    rows.push({ step: "number", label: m.live_entry_number_label(), value: formatNum(answers.number) });
  }

  if (signedInAs) {
    rows.push({
      step: typedName ? "you" : null,
      label: m.live_signed_in_as(),
      badge: providers ? SignInBadge(h, providers) : undefined,
      value: SignedInAs(h, typedName ? fullName(typedName) : signedInAs.name, signedInAs.email),
    });
  } else {
    if (!claiming) {
      rows.push({
        step: "you",
        label: m.live_entry_name(),
        value: fullName({ first_name: answers.firstName, last_name: answers.lastName }),
      });
    }

    rows.push({
      step: "you",
      label: m.live_entry_email(),
      value: BreakableEmail(h, answers.email.trim()),
    });
  }

  if (answers.listNumber !== null && steps.includes("list-number")) {
    rows.push({ step: "list-number", label: m.live_entry_number_label(), value: formatNum(answers.listNumber) });
  }

  if (steps.includes("class")) {
    rows.push({ step: "class", label: m.live_entry_class(), value: className ?? "" });
  }

  if (steps.includes("division")) {
    rows.push({
      step: "division",
      label: m.live_entry_division(),
      value: division
        ? h.span
            .class("inline-flex items-center gap-1.5")
            .children(
              DivisionIconView(h, division.icon, { class: "size-4 shrink-0 text-muted-foreground", stroke: 1.75 }),
              division.name,
            )
        : "",
    });
  }

  const error = refused
    ? refused === "AlreadyRegistered"
      ? m.live_entry_refused_signed_in_taken()
      : (refusalText(refused) ?? m.live_entry_refused_failed())
    : null;

  const search = opts.numberParam !== undefined ? { number: opts.numberParam } : {};

  let checkbox = UiCheckbox(h, {
    checked: termsAccepted,
    "data-entry-control": true,
    class: "size-6 rounded-md data-checked:border-foreground data-checked:bg-foreground data-checked:text-background",
    onToggle: opts.onToggleTerms,
  }).ref(TermsCheckboxRef);

  if (missed) {
    checkbox = checkbox.attr("aria-invalid", "true");
  }

  return StepScreen(h, {
    title: m.live_entry_confirm_question(),
    error,
    onSubmit: opts.onSubmit,
    action: [
      h.div.class("flex flex-col gap-2").children(
        h.label
          .class(
            "flex min-h-13 cursor-pointer items-center gap-3 rounded-xl bg-card px-3.5 py-3 text-left font-medium has-aria-invalid:text-destructive sm:min-h-14 sm:px-4",
          )
          .onMount(NudgeElement({ seq: nudgeSeq }))
          .children(checkbox, m.live_terms()),
        FormError(h, missed && m.live_terms_missing(), "px-1"),
      ),
      UiButton(h, {
        type: "submit",
        variant: "solid",
        pending: pending,
        class: "h-12 text-base",
        children: pending ? m.live_entry_entering() : m.live_entry_enter(),
      }),
    ],
    children: h.dl.class(group).children(
      ...rows.map((row) => {
        const content = h.div
          .class("flex min-w-0 flex-1 flex-col gap-0.5")
          .children(
            h.dt
              .class("flex items-center justify-between gap-2 text-sm text-muted-foreground")
              .children(h.span(row.label), row.badge ?? null),
            h.dd.class("font-medium text-pretty wrap-break-word").children(row.value),
          );

        return row.step
          ? h.div
              .key(row.label)
              .class("flex")
              .children(
                h.a
                  .attr("href", AppRoute.EventJoin.href({ params: { slug: competition.slug, step: row.step }, search }))
                  .attr("aria-label", m.live_entry_edit_what({ what: row.label.toLowerCase() }))
                  .class(
                    "flex min-h-16 flex-1 items-center gap-3 py-2.5 ps-4 pe-3 no-underline transition-colors duration-150 ease-out active:bg-muted",
                  )
                  .children(content, IconChevronRight(h, { size: 18, class: "shrink-0 text-muted-foreground" })),
              )
          : h.div.key(row.label).class("flex min-h-16 items-center gap-3 py-2.5 ps-4 pe-3").children(content);
      }),
    ),
  });
};

const SignedInAs = <M>(h: Html.H<M>, name: string, email: string) =>
  h.span
    .class("flex flex-col gap-0.5")
    .children(
      h.span(name),
      h.span.class("text-sm font-normal text-muted-foreground").children(BreakableEmail(h, email)),
    );

const SignInBadge = <M>(h: Html.H<M>, providers: ReadonlyArray<string>) => {
  const google = providers.includes("google");

  return h.span
    .class(
      "inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground",
    )
    .children(
      google ? GoogleMark(h, "size-3.5 shrink-0") : IconMail(h, { size: 14, class: "shrink-0" }),
      google ? m.live_entry_google_account() : m.live_entry_email_code_account(),
    );
};
