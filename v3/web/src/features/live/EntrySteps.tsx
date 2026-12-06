import { IconCheck, IconChevronRight, IconId, IconMail } from "@tabler/icons-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@xstate/store-react";
import { type ReactNode, useId, useRef, useState } from "react";
import { clearStorage } from "@xstate/store/persist";
import { Button } from "@ui-sdk/react/button";
import { Checkbox, CheckboxIndicator } from "@ui-sdk/react/checkbox";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";
import { ApiError, type ErrorTag } from "@/api/client.ts";
import { BreakableEmail } from "@/components/BreakableEmail.tsx";
import { FormError } from "@/components/FormError.tsx";
import { referenceStateQuery, registerMutation } from "@/api/live.ts";
import { signInProvidersQuery } from "@/api/session.ts";
import { GoogleMark } from "@/components/GoogleMark.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { isValidEmail } from "@/lib/email.ts";
import { formatReference, parseReference } from "@/lib/reference.ts";
import { fullName } from "@/lib/names.ts";
import { type EntryStep, hasName, referenceToSend } from "./entry.logic.ts";
import {
  cellField,
  ContinueButton,
  group,
  nudge,
  refusalText,
  rowInput,
  rowLabel,
  type StepProps,
  StepScreen,
  useRefusal,
} from "./EntryStepFrame.tsx";
import { m } from "@/paraglide/messages.js";

export function NumberStep({
  competition,
  store,
  answers,
  steps,
  onDone,
  fromCard,
  signedIn,
  onRecover,
}: StepProps & { fromCard?: number; signedIn: boolean; onRecover: () => void }) {
  const queryClient = useQueryClient();
  const field = useRef<HTMLDivElement>(null);
  const refused = useRefusal(store, steps, "number");
  const [text, setText] = useState(() => String(answers.number ?? fromCard ?? ""));
  // What the lookup said about a number that can't be used, until another is typed.
  const [checked, setChecked] = useState<{ number: number; result: "registered" | "failed" } | null>(null);
  const reference = parseReference(competition.reference_prefix, text);
  const result = checked && checked.number === reference ? checked.result : null;

  const lookUp = async () => {
    if (reference === null) {
      return;
    }

    try {
      const { state } = await queryClient.query({
        ...referenceStateQuery(competition.id, reference),
        staleTime: 0,
      });

      if (state === "registered") {
        setChecked({ number: reference, result: "registered" });
        nudge(field.current);

        return;
      }

      store.trigger.numberChosen({ number: reference, claim: state === "added" });
      onDone();
    } catch {
      setChecked({ number: reference, result: "failed" });
      nudge(field.current);
    }
  };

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

  return (
    <StepScreen
      title={m.live_entry_number_question()}
      action={<ContinueButton disabled={reference === null} onClick={lookUp} />}
    >
      <Field invalid={error ? true : undefined} className="gap-2.5">
        <FieldLabel className="sr-only">{m.live_entry_number_label()}</FieldLabel>
        <div ref={field} data-entry-cell className={cellField}>
          <ReferenceInput
            autoFocus
            large
            prefix={competition.reference_prefix}
            placeholder={"0".repeat(competition.reference_digits ?? 0) || undefined}
            value={text}
            onChange={setText}
          />
        </div>
        {error && <FieldError className="font-medium">{error}</FieldError>}
        <FieldDescription className="flex gap-2 text-pretty">
          <IconId aria-hidden size={18} className="mt-px shrink-0" />
          {result === "registered" ? m.live_entry_number_taken_help() : m.live_entry_number_hint()}
        </FieldDescription>
      </Field>
      {!signedIn && result === "registered" && (
        <Button className="h-12 text-base [--button-bg:var(--ui-card)]" onClick={onRecover}>
          {m.live_entry_recover_with_email()}
        </Button>
      )}
    </StepScreen>
  );
}

export function YouStep({
  competition,
  store,
  answers,
  steps,
  onDone,
  signedIn,
  onRecover,
}: StepProps & { signedIn: boolean; onRecover: (email: string) => void }) {
  const refused = useRefusal(store, steps, "you");
  const firstName = useRef<HTMLInputElement>(null);
  const lastName = useRef<HTMLInputElement>(null);
  const email = useRef<HTMLInputElement>(null);
  const fields = useRef<HTMLDivElement>(null);
  const [emailMissed, setEmailMissed] = useState(false);
  const { claim, number } = answers;
  const emailValid = signedIn || isValidEmail(answers.email);
  const ready = emailValid && (claim || hasName(answers));
  const emailInvalid = !signedIn && emailMissed && answers.email.trim() !== "" && !emailValid;

  const block = () => {
    if (!claim && answers.firstName.trim() === "") {
      firstName.current?.focus();
    } else if (!claim && answers.lastName.trim() === "") {
      lastName.current?.focus();
    } else if (!emailValid) {
      if (answers.email.trim() !== "") {
        setEmailMissed(true);
      }

      email.current?.focus();
    }

    nudge(fields.current);
  };

  const error = emailInvalid
    ? m.live_entry_email_invalid()
    : refused
      ? (refusalText(refused) ?? m.live_entry_refused_check_email())
      : null;

  // The keyboard's Next goes on to the field below, as it says; the last one signed in is Done.
  const nextOnEnter = (e: React.KeyboardEvent, next: React.RefObject<HTMLInputElement | null> | null) => {
    if (next && e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      next.current?.focus();
    }
  };

  const nameInput = {
    autoCapitalize: "words",
    autoCorrect: "off",
    required: true,
    maxLength: 100,
    className: rowInput,
  } as const;

  return (
    <StepScreen
      title={
        signedIn ? m.live_entry_name_question() : claim ? m.live_entry_email_question() : m.live_entry_you_question()
      }
      description={
        signedIn
          ? m.live_entry_name_hint()
          : claim && number !== null && m.live_entry_on_the_list({ number: formatReference(competition, number) })
      }
      action={<ContinueButton disabled={!ready} onBlocked={block} onClick={onDone} />}
    >
      <div ref={fields} data-entry-cell className={group}>
        {!claim && (
          <>
            <Field className="flex-row items-center gap-3 px-4">
              <FieldLabel className={rowLabel}>{m.live_entry_first_name()}</FieldLabel>
              <Input
                {...nameInput}
                ref={firstName}
                autoFocus={!refused}
                autoComplete="given-name"
                enterKeyHint="next"
                value={answers.firstName}
                onValueChange={(name) => store.trigger.firstNameChanged({ name })}
                onKeyDown={(e) => nextOnEnter(e, lastName)}
              />
            </Field>
            <Field className="flex-row items-center gap-3 px-4">
              <FieldLabel className={rowLabel}>{m.live_entry_last_name()}</FieldLabel>
              <Input
                {...nameInput}
                ref={lastName}
                autoComplete="family-name"
                enterKeyHint={signedIn ? "done" : "next"}
                value={answers.lastName}
                onValueChange={(name) => store.trigger.lastNameChanged({ name })}
                onKeyDown={(e) => nextOnEnter(e, signedIn ? null : email)}
              />
            </Field>
          </>
        )}
        {!signedIn && (
          <Field invalid={emailInvalid || refused ? true : undefined} className="flex-row items-center gap-3 px-4">
            <FieldLabel className={rowLabel}>{m.live_entry_email()}</FieldLabel>
            <Input
              ref={email}
              autoFocus={claim || !!refused}
              type="email"
              spellCheck={false}
              autoComplete="email"
              enterKeyHint="next"
              required
              maxLength={254}
              className={rowInput}
              value={answers.email}
              onValueChange={(next) => {
                setEmailMissed(false);
                store.trigger.emailChanged({ email: next });
              }}
            />
          </Field>
        )}
      </div>
      {error && <FormError className="px-1">{error}</FormError>}
      {!signedIn && refused === "AlreadyRegistered" && answers.email.trim() !== "" && (
        <Button className="h-12 text-base [--button-bg:var(--ui-card)]" onClick={() => onRecover(answers.email.trim())}>
          {m.live_entry_recover_send_code()}
        </Button>
      )}
    </StepScreen>
  );
}

export function ListNumberStep({ competition, store, answers, steps, onDone }: StepProps) {
  const refused = useRefusal(store, steps, "list-number");
  const text = useSelector(store, (snapshot) => snapshot.context.listNumber);
  const error = refused === "ReferenceTaken" ? m.live_entry_list_number_taken() : null;

  return (
    <StepScreen
      title={m.live_entry_number_question()}
      description={m.live_entry_list_number_hint()}
      action={<ContinueButton disabled={answers.listNumber === null} onClick={onDone} />}
    >
      <Field invalid={error ? true : undefined}>
        <FieldLabel className="sr-only">{m.live_entry_number_label()}</FieldLabel>
        <div data-entry-cell className={cellField}>
          <ReferenceInput
            autoFocus
            large
            prefix={competition.reference_prefix}
            placeholder={"0".repeat(competition.reference_digits ?? 0) || undefined}
            value={text}
            onChange={(listNumber) => store.trigger.listNumberChanged({ listNumber })}
          />
        </div>
        {error && <FieldError>{error}</FieldError>}
      </Field>
    </StepScreen>
  );
}

export function ChoiceStep({
  competition,
  store,
  answers,
  steps,
  onDone,
  kind,
}: StepProps & { kind: "class" | "division" }) {
  const refused = useRefusal(store, steps, kind);
  const id = useId();
  const value = kind === "class" ? answers.classId : answers.divisionId;

  const options: ReadonlyArray<{ value: string; label: string; description?: string | null }> =
    kind === "class"
      ? competition.classes.map((c) => ({ value: c.id, label: c.name, description: c.description }))
      : competition.divisions.map((d) => ({ value: d.id, label: d.name }));

  const pick = (id: string) => {
    if (kind === "class") {
      store.trigger.classPicked({ classId: id });
    } else {
      store.trigger.divisionPicked({ divisionId: id });
    }
  };

  return (
    <StepScreen
      titleId={`entry-${kind}`}
      title={kind === "class" ? m.live_entry_class_question() : m.live_entry_division_question()}
      error={refused && refusalText(refused)}
      action={<ContinueButton disabled={value === null} onClick={onDone} />}
    >
      <RadioGroup
        aria-labelledby={`entry-${kind}`}
        value={value}
        onValueChange={(next) => next && pick(next)}
        className="flex flex-col gap-3"
      >
        {options.map((option) => (
          <label
            key={option.value}
            className="relative flex min-h-18 cursor-pointer items-center gap-4 rounded-2xl border border-foreground/10 bg-card px-5 py-4 text-base shadow-[0_1px_2px_rgb(0_0_0/0.04)] inset-ring-1 inset-ring-transparent [transition:border-color_150ms_ease,box-shadow_150ms_ease,scale_150ms_var(--ease-snappy)] select-none not-has-data-checked:pointer-fine:hover:border-foreground/25 has-data-checked:border-foreground has-data-checked:inset-ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--ui-ring-border) motion-safe:active:scale-[0.99]"
          >
            <span className="flex min-w-0 flex-1 flex-col gap-1">
              <span id={`${id}-${option.value}`} className="leading-snug font-medium text-pretty wrap-anywhere">
                {option.label}
              </span>
              {option.description && (
                <span
                  id={`${id}-${option.value}-description`}
                  className="text-sm leading-snug text-pretty text-muted-foreground"
                >
                  {option.description}
                </span>
              )}
            </span>
            <Radio
              data-entry-control
              value={option.value}
              aria-labelledby={`${id}-${option.value}`}
              aria-describedby={option.description ? `${id}-${option.value}-description` : undefined}
              className="relative size-6 border-[1.5px] bg-transparent focus-visible:outline-none data-checked:border-transparent"
            >
              <RadioIndicator className="absolute -inset-[1.5px] flex size-auto items-center justify-center rounded-full bg-foreground text-background transition-[opacity,scale] duration-120 ease-(--ease-snappy) data-starting-style:opacity-0 motion-safe:data-starting-style:scale-90">
                <IconCheck aria-hidden stroke={2.75} className="size-3.5" />
              </RadioIndicator>
            </Radio>
          </label>
        ))}
      </RadioGroup>
    </StepScreen>
  );
}

export function ConfirmStep({
  competition,
  store,
  answers,
  steps,
  signedInAs,
  onRefused,
  onEntered,
}: StepProps & {
  signedInAs: { name: string; email: string } | null;
  onRefused: (tag: ErrorTag | undefined) => void;
  onEntered: () => void;
}) {
  const refused = useRefusal(store, steps, "confirm");
  const { termsAccepted, termsMissed } = useSelector(store, (snapshot) => snapshot.context);
  const register = useMutation(registerMutation(competition.id));
  const checkbox = useRef<HTMLButtonElement>(null);
  const termsRow = useRef<HTMLLabelElement>(null);
  const missed = termsMissed && !termsAccepted;
  const providers = useQuery({ ...signInProvidersQuery, enabled: !!signedInAs }).data;

  // An account without a name takes the one typed in the you step.
  const typedName =
    signedInAs && !signedInAs.name
      ? { first_name: answers.firstName.trim(), last_name: answers.lastName.trim() }
      : null;

  const pointAtTerms = () => {
    store.trigger.termsMissed();
    checkbox.current?.focus();

    nudge(termsRow.current);
  };

  const enter = async () => {
    if (!termsAccepted) {
      pointAtTerms();

      return;
    }

    try {
      await register.mutateAsync({
        acceptTerms: true,
        name: typedName,
        guest: signedInAs
          ? null
          : {
              first_name: answers.claim ? "" : answers.firstName.trim(),
              last_name: answers.claim ? "" : answers.lastName.trim(),
              email: answers.email.trim(),
            },
        classId: steps.includes("class") ? answers.classId : null,
        divisionId: steps.includes("division") ? answers.divisionId : null,
        reference: referenceToSend(answers),
      });
      void clearStorage(store);
      onEntered();
    } catch (failure) {
      onRefused(failure instanceof ApiError ? failure.tag : undefined);
    }
  };

  const className = competition.classes.find((c) => c.id === answers.classId)?.name;
  const division = competition.divisions.find((d) => d.id === answers.divisionId)?.name;

  const number = (reference: number) => <span className="font-mono">{formatReference(competition, reference)}</span>;

  const rows: ReadonlyArray<{ step: EntryStep | null; label: string; badge?: ReactNode; value: ReactNode }> = [
    ...(answers.number !== null && steps.includes("number")
      ? [{ step: "number" as const, label: m.live_entry_number_label(), value: number(answers.number) }]
      : []),
    ...(signedInAs
      ? [
          {
            step: typedName ? ("you" as const) : null,
            label: m.live_signed_in_as(),
            badge: providers ? <SignInBadge providers={providers} /> : undefined,
            value: <SignedInAs name={typedName ? fullName(typedName) : signedInAs.name} email={signedInAs.email} />,
          },
        ]
      : [
          ...(answers.claim
            ? []
            : [
                {
                  step: "you" as const,
                  label: m.live_entry_name(),
                  value: fullName({ first_name: answers.firstName, last_name: answers.lastName }),
                },
              ]),
          { step: "you" as const, label: m.live_entry_email(), value: <BreakableEmail email={answers.email.trim()} /> },
        ]),
    ...(answers.listNumber !== null && steps.includes("list-number")
      ? [{ step: "list-number" as const, label: m.live_entry_number_label(), value: number(answers.listNumber) }]
      : []),
    ...(steps.includes("class") ? [{ step: "class" as const, label: m.live_entry_class(), value: className }] : []),
    ...(steps.includes("division")
      ? [{ step: "division" as const, label: m.live_entry_division(), value: division }]
      : []),
  ];

  const error =
    refused &&
    (refused === "AlreadyRegistered"
      ? m.live_entry_refused_signed_in_taken()
      : (refusalText(refused) ?? m.live_entry_refused_failed()));

  return (
    <StepScreen
      title={m.live_entry_confirm_question()}
      error={error}
      action={
        <>
          <div className="flex flex-col gap-2">
            <label
              ref={termsRow}
              className="flex min-h-13 cursor-pointer items-center gap-3 rounded-xl bg-card px-3.5 py-3 text-left font-medium sm:min-h-14 sm:px-4 has-aria-invalid:text-destructive"
            >
              <Checkbox
                ref={checkbox}
                data-entry-control
                className="size-6 rounded-md data-checked:border-foreground data-checked:bg-foreground data-checked:text-background"
                checked={termsAccepted}
                aria-invalid={missed ? true : undefined}
                onCheckedChange={(next) => store.trigger.termsChanged({ accepted: next === true })}
              >
                <CheckboxIndicator>
                  <IconCheck aria-hidden />
                </CheckboxIndicator>
              </Checkbox>
              {m.live_terms()}
            </label>
            <FormError className="px-1">{missed && m.live_terms_missing()}</FormError>
          </div>
          <Button
            type="submit"
            data-variant="solid"
            className="h-12 text-base"
            pendingAnnouncement={m.live_entry_entering()}
            onClick={enter}
          >
            {m.live_entry_enter()}
          </Button>
        </>
      }
    >
      <dl className={group}>
        {rows.map((row) => {
          const content = (
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <dt className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span>{row.label}</span>
                {row.badge}
              </dt>
              <dd className="font-medium text-pretty wrap-break-word">{row.value}</dd>
            </div>
          );

          // A row is the way back to its step, as in an iOS list, with the chevron that says so.
          return row.step ? (
            <div key={row.label} className="flex">
              <Link
                to="/e/$slug/join/$step"
                params={{ slug: competition.slug, step: row.step }}
                search
                aria-label={m.live_entry_edit_what({ what: row.label.toLowerCase() })}
                className="flex min-h-16 flex-1 items-center gap-3 py-2.5 ps-4 pe-3 no-underline transition-colors duration-150 ease-out active:bg-muted"
              >
                {content}
                <IconChevronRight aria-hidden size={18} className="shrink-0 text-muted-foreground" />
              </Link>
            </div>
          ) : (
            <div key={row.label} className="flex min-h-16 items-center gap-3 py-2.5 ps-4 pe-3">
              {content}
            </div>
          );
        })}
      </dl>
    </StepScreen>
  );
}

// The account's name as the crew will see it, with the email as a quiet fact under it.
function SignedInAs({ name, email }: { name: string; email: string }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span>{name}</span>
      <span className="text-sm font-normal text-muted-foreground">
        <BreakableEmail email={email} />
      </span>
    </span>
  );
}

function SignInBadge({ providers }: { providers: string[] }) {
  const google = providers.includes("google");

  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
      {google ? <GoogleMark className="size-3.5 shrink-0" /> : <IconMail aria-hidden size={14} className="shrink-0" />}
      {google ? m.live_entry_google_account() : m.live_entry_email_code_account()}
    </span>
  );
}
