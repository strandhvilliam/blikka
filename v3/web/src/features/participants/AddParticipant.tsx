import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import { errorText } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { createParticipantMutation } from "@/api/participants.ts";
import { FormDialog } from "@/components/FormDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { parseReference } from "@/lib/reference.ts";

type Group = { id: string; name: string };

type Props = { competition: Competition; classes: ReadonlyArray<Group>; divisions: ReadonlyArray<Group> };

export function AddParticipant(props: Props) {
  const [open, setOpen] = useState(false);

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={<DialogTrigger>Add participant</DialogTrigger>}
      title="Add participant"
      description="For people who have a ticket or card before the event. They show as Not registered until they register with this email and number."
    >
      <AddParticipantForm {...props} onDone={() => setOpen(false)} />
    </FormDialog>
  );
}

const LATER = "later";

// Class or division for someone added in advance. Left open, they pick it when they register.
function GroupSelect({
  label,
  items,
  value,
  onValueChange,
}: {
  label: string;
  items: ReadonlyArray<Group>;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const options = [
    { value: LATER, label: "They pick when they register" },
    ...items.map((item) => ({ value: item.id, label: item.name })),
  ];

  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Select items={options} value={value} onValueChange={(next) => onValueChange(next ?? LATER)}>
        <SelectTrigger>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

function AddParticipantForm({ competition, classes, divisions, onDone }: Props & { onDone: () => void }) {
  const create = useMutation(createParticipantMutation(competition.id));
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [number, setNumber] = useState("");
  const [classId, setClassId] = useState(LATER);
  const [divisionId, setDivisionId] = useState(LATER);
  const typed = competition.reference_mode === "typed";
  const reference = parseReference(competition.reference_prefix, number);
  const badNumber = number !== "" && reference === null;

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate(
          {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            email: email.trim(),
            ...(reference !== null && { reference }),
            class_id: classId === LATER ? null : classId,
            division_id: divisionId === LATER ? null : divisionId,
          },
          { onSuccess: onDone },
        );
      }}
      onChange={() => create.isError && create.reset()}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel>First name</FieldLabel>
          <Input autoFocus autoComplete="off" required maxLength={100} value={firstName} onValueChange={setFirstName} />
        </Field>
        <Field>
          <FieldLabel>Last name</FieldLabel>
          <Input autoComplete="off" required maxLength={100} value={lastName} onValueChange={setLastName} />
        </Field>
      </div>
      <Field>
        <FieldLabel>Email</FieldLabel>
        <Input type="email" autoComplete="off" required maxLength={254} value={email} onValueChange={setEmail} />
      </Field>
      <Field invalid={badNumber ? true : undefined}>
        <FieldLabel>Participant number{typed ? "" : " (optional)"}</FieldLabel>
        <ReferenceInput prefix={competition.reference_prefix} value={number} onChange={setNumber} required={typed} />
        {badNumber ? (
          <FieldError>Numbers start at 1.</FieldError>
        ) : (
          <FieldDescription>
            {typed ? "The number on the card or ticket you give them." : "Leave it empty to give them the next one."}
          </FieldDescription>
        )}
      </Field>
      {classes.length > 0 && <GroupSelect label="Class" items={classes} value={classId} onValueChange={setClassId} />}
      {divisions.length > 0 && (
        <GroupSelect label="Division" items={divisions} value={divisionId} onValueChange={setDivisionId} />
      )}
      <FormError>
        {create.isError &&
          errorText(
            create.error,
            {
              AlreadyRegistered: "Someone in this event already has that email.",
              ReferenceTaken: "Someone in this event already has that number.",
              ReferenceRequired: "Give them the number on their card.",
            },
            "Couldn't add them. Try again.",
          )}
      </FormError>
      <Button
        type="submit"
        data-variant="solid"
        className="self-end"
        disabled={
          create.isPending ||
          !firstName.trim() ||
          !lastName.trim() ||
          !email.trim() ||
          (typed ? reference === null : badNumber)
        }
      >
        Add participant
      </Button>
    </form>
  );
}
