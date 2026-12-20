import * as Html from "effect/ui/html/Html";
import type { ErrorTag } from "@/api/client.ts";
import type { LiveCompetition } from "@/api/live.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { type DivisionIcon, DivisionIconView } from "@/components/divisionIcons.ts";
import { FormError } from "@/components/FormError.ts";
import { GoogleMark } from "@/components/GoogleMark.ts";
import { IconCheck, IconChevronRight, IconMail } from "@/components/icons.ts";
import { UiButton, UiCheckbox } from "@/components/ui/kit.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { fullName } from "@/lib/names.ts";
import { formatReference } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";
import { AppRoute } from "@/routes/routes.ts";
import { type EntryAnswers, type EntryStep, isClaiming } from "../entry.logic.ts";
import { ContinueButton, group, NudgeElement, refusalForStep, refusalText, StepScreen } from "../EntryStepFrame.ts";
import type { TermsSheetTab } from "../EntryTermsSheet.ts";

export const TermsCheckboxRef = Html.ref("EntryTermsCheckbox", "button");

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
    step: kind === "class" ? "class" : "division",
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
              "relative flex min-h-18 cursor-pointer items-center gap-4 rounded-2xl border border-foreground/10 bg-card px-5 py-4 text-base shadow-[0_1px_2px_rgb(0_0_0/0.04)] inset-ring-1 inset-ring-transparent [transition:border-color_150ms_ease,box-shadow_150ms_ease,scale_150ms_var(--ease-snappy)] select-none has-data-checked:border-foreground has-data-checked:inset-ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ui-ring-border) motion-safe:active:scale-[0.99] [@media(hover:hover)_and_(pointer:fine)]:not-has-data-checked:hover:border-foreground/25",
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
    readonly onOpenTerms: (tab: TermsSheetTab) => M;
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

  const checkbox = UiCheckbox(h, {
    id: "entry-terms-checkbox",
    ref: TermsCheckboxRef,
    checked: termsAccepted,
    invalid: missed,
    "aria-labelledby": "entry-terms-label",
    "data-entry-control": true,
    class:
      "mt-0.5 size-6 shrink-0 rounded-md data-checked:border-foreground data-checked:bg-foreground data-checked:text-background",
    onToggle: opts.onToggleTerms,
  });

  const termsLinkClass =
    "inline cursor-pointer border-0 bg-transparent p-0 font-medium text-foreground underline decoration-foreground/40 underline-offset-3 transition-colors hover:decoration-foreground focus-visible:rounded-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

  const hasOrgTerms = competition.terms !== null;

  const termsText = h.span
    .attr("id", "entry-terms-label")
    .class("text-sm leading-snug text-pretty")
    .children(
      h.label.attr("for", "entry-terms-checkbox").class("cursor-pointer").children(`${m.live_terms_accept_prefix()} `),
      ...(hasOrgTerms
        ? [
            h.button
              .attr("type", "button")
              .class(termsLinkClass)
              .on("click", opts.onOpenTerms("organizer"))
              .children(m.live_terms_org_link({ org: competition.organization.name })),
            h.label.attr("for", "entry-terms-checkbox").class("cursor-pointer").children(", "),
          ]
        : []),
      h.button
        .attr("type", "button")
        .class(termsLinkClass)
        .on("click", opts.onOpenTerms("blikka"))
        .children(m.live_terms_blikka_link()),
      h.label.attr("for", "entry-terms-checkbox").class("cursor-pointer").children(` ${m.live_terms_and()} `),
      h.button
        .attr("type", "button")
        .class(termsLinkClass)
        .on("click", opts.onOpenTerms("privacy"))
        .children(m.legal_privacy_link()),
      h.label.attr("for", "entry-terms-checkbox").class("cursor-pointer").children("."),
    );

  return StepScreen(h, {
    step: "confirm",
    title: m.live_entry_confirm_question(),
    error,
    onSubmit: opts.onSubmit,
    action: [
      h.div.class("flex flex-col gap-2").children(
        h.div
          .class(
            "flex min-h-13 items-start gap-3 rounded-xl bg-card px-3.5 py-3 text-left font-medium has-aria-invalid:text-destructive sm:min-h-14 sm:px-4",
          )
          .onMount(NudgeElement({ seq: nudgeSeq }))
          .children(checkbox, termsText),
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
                    "flex min-h-16 flex-1 items-center gap-3 py-2.5 ps-4 pe-3 no-underline transition-colors duration-150 ease active:bg-muted",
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
