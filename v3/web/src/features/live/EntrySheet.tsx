import { IconLock } from "@tabler/icons-react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@ui-sdk/react/button";
import { DrawerClose } from "@ui-sdk/react/drawer";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { type ReactNode, useId, useRef, useState } from "react";
import { errorText } from "@/api/client.ts";
import { type EntryChanges, type LiveCompetition, type LiveParticipant, updateEntryMutation } from "@/api/live.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { FormError } from "@/components/FormError.tsx";
import { Sheet } from "@/components/Sheet.tsx";
import { isValidEmail } from "@/lib/email.ts";
import { formatReference } from "@/lib/reference.ts";
import { m } from "@/paraglide/messages.js";

// The participant's own registration, to fix on the day: the name, a guest's email, the class until the first upload
// and the division. The number is the crew's to change.
export function EntrySheet({
  competition,
  participant,
  uploaded,
  open,
  onOpenChange,
}: {
  competition: LiveCompetition;
  participant: LiveParticipant;
  uploaded: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={m.live_entry_yours()}>
      {/* The content unmounts when the sheet closes, so each opening starts from the registration as saved. */}
      <EntryForm
        competition={competition}
        participant={participant}
        uploaded={uploaded}
        onSaved={() => onOpenChange(false)}
      />
    </Sheet>
  );
}

function EntryForm({
  competition,
  participant,
  uploaded,
  onSaved,
}: {
  competition: LiveCompetition;
  participant: LiveParticipant;
  uploaded: boolean;
  onSaved: () => void;
}) {
  const update = useMutation(updateEntryMutation(competition.id, participant.id));
  const [firstName, setFirstName] = useState(participant.first_name);
  const [lastName, setLastName] = useState(participant.last_name);
  const [email, setEmail] = useState(participant.email);
  const [emailMissed, setEmailMissed] = useState(false);
  const [classId, setClassId] = useState(participant.class_id);
  const [divisionId, setDivisionId] = useState(participant.division_id);
  const ids = useId();
  const emailInput = useRef<HTMLInputElement>(null);

  const byOrganizer = participant.added_in_advance;
  const emailOpen = !participant.signed_in && !byOrganizer;
  const emailInvalid = emailOpen && emailMissed && !isValidEmail(email);
  const classOpen = !uploaded && !byOrganizer;

  const changes: EntryChanges = {};

  if (firstName.trim() !== participant.first_name) {
    changes.first_name = firstName.trim();
  }

  if (lastName.trim() !== participant.last_name) {
    changes.last_name = lastName.trim();
  }

  if (emailOpen && email.trim().toLowerCase() !== participant.email) {
    changes.email = email.trim();
  }

  if (classOpen && classId && classId !== participant.class_id) {
    changes.class_id = classId;
  }

  if (!byOrganizer && divisionId && divisionId !== participant.division_id) {
    changes.division_id = divisionId;
  }

  const changed = Object.keys(changes).length > 0;

  const save = async () => {
    if (emailOpen && !isValidEmail(email)) {
      setEmailMissed(true);
      emailInput.current?.focus();

      return;
    }

    try {
      await update.mutateAsync(changes);
    } catch {
      return;
    }

    onSaved();
  };

  const inClass = competition.classes.find((c) => c.id === participant.class_id);
  const division = competition.divisions.find((d) => d.id === participant.division_id);

  // What the participant can't change sits together under what they can, so the fields come first.
  const locked: ReadonlyArray<{ label: string; value: ReactNode; note: string }> = [
    {
      label: m.live_your_number(),
      value: <span className="font-mono">{formatReference(competition, participant.reference)}</span>,
      note: m.live_entry_number_fixed(),
    },
    ...(emailOpen
      ? []
      : [
          {
            label: m.live_entry_email(),
            value: participant.email,
            note: participant.signed_in ? m.live_entry_email_from_account() : m.live_entry_set_by_organizer(),
          },
        ]),
    ...(inClass && !classOpen
      ? [
          {
            label: m.live_entry_class(),
            value: inClass.name,
            note: byOrganizer ? m.live_entry_set_by_organizer() : m.live_entry_class_fixed(),
          },
        ]
      : []),
    ...(division && byOrganizer
      ? [{ label: m.live_entry_division(), value: division.name, note: m.live_entry_set_by_organizer() }]
      : []),
  ];

  return (
    <form noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => e.preventDefault()}>
      {/* Only the fields scroll, as the drawer expects: a downward drag scrolls them first, then moves the sheet. The
          side padding sits inside, so focus rings aren't clipped at the edges. */}
      <div className="-mx-5 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pb-6">
        <Field>
          <FieldLabel>{m.live_entry_first_name()}</FieldLabel>
          <Input
            autoComplete="given-name"
            autoCapitalize="words"
            autoCorrect="off"
            required
            maxLength={100}
            className="h-12 text-base"
            value={firstName}
            onValueChange={setFirstName}
          />
        </Field>
        <Field>
          <FieldLabel>{m.live_entry_last_name()}</FieldLabel>
          <Input
            autoComplete="family-name"
            autoCapitalize="words"
            autoCorrect="off"
            required
            maxLength={100}
            className="h-12 text-base"
            value={lastName}
            onValueChange={setLastName}
          />
        </Field>
        {emailOpen && (
          <Field invalid={emailInvalid ? true : undefined}>
            <FieldLabel>{m.live_entry_email()}</FieldLabel>
            <Input
              ref={emailInput}
              type="email"
              spellCheck={false}
              autoComplete="email"
              required
              maxLength={254}
              className="h-12 text-base"
              value={email}
              onValueChange={(next) => {
                setEmailMissed(false);
                setEmail(next);
              }}
            />
            {emailInvalid && <FieldError match>{m.live_entry_email_invalid()}</FieldError>}
          </Field>
        )}
        {inClass && classOpen && (
          <Group id={`${ids}-class`} label={m.live_entry_class()} hint={m.live_entry_class_until_upload()}>
            <ChoiceCards
              labelledBy={`${ids}-class`}
              value={classId}
              onChange={setClassId}
              options={competition.classes.map((c) => ({ value: c.id, label: c.name, description: c.description }))}
            />
          </Group>
        )}
        {division && !byOrganizer && (
          <Group id={`${ids}-division`} label={m.live_entry_division()}>
            <ChoiceCards
              labelledBy={`${ids}-division`}
              value={divisionId}
              onChange={setDivisionId}
              options={competition.divisions.map((d) => ({ value: d.id, label: d.name }))}
            />
          </Group>
        )}
        <dl className="flex flex-col divide-y divide-border rounded-2xl bg-muted">
          {locked.map((row) => (
            <div key={row.label} className="flex items-start gap-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <dt className="text-sm text-muted-foreground">{row.label}</dt>
                <dd className="font-medium wrap-anywhere">{row.value}</dd>
                <dd className="text-sm text-pretty text-muted-foreground">{row.note}</dd>
              </div>
              <IconLock aria-hidden size={15} className="mt-0.5 shrink-0 text-muted-foreground" />
            </div>
          ))}
        </dl>
      </div>
      {/* Outside the scrolling area, so it never scrolls away. The fields fade out under it rather than meet a hard edge. */}
      <div className="relative flex flex-col gap-2 bg-background pt-2 before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-linear-to-t before:from-background">
        <FormError>
          {update.error &&
            errorText(
              update.error,
              {
                EntryLocked: m.live_entry_refused_locked(),
                AlreadyRegistered: m.live_entry_refused_email_in_use(),
                RegistrationClosed: m.live_entry_refused_closed(),
                ClassNotFound: m.live_entry_refused_class_gone(),
                DivisionNotFound: m.live_entry_refused_division_gone(),
              },
              m.live_entry_save_failed(),
            )}
        </FormError>
        {/* Side by side, with Save on the right where the primary action sits and the thumb reaches. */}
        <div className="grid grid-cols-2 gap-3">
          <DrawerClose className="h-12 rounded-full bg-transparent text-base">{m.live_cancel()}</DrawerClose>
          {/* Waits in grey until something changed, as the join flow's button waits for an answer. */}
          <Button
            type="submit"
            data-variant="solid"
            data-entry-next
            className="h-12 rounded-full text-base"
            disabled={
              !changed || firstName.trim() === "" || lastName.trim() === "" || (emailOpen && email.trim() === "")
            }
            pendingAnnouncement={m.live_entry_saving()}
            onClick={save}
          >
            {m.live_entry_save()}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Group({ id, label, hint, children }: { id: string; label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-sm font-medium">
        {label}
      </span>
      {hint && <span className="-mt-1.5 text-sm text-muted-foreground">{hint}</span>}
      <div className="@container">{children}</div>
    </div>
  );
}
