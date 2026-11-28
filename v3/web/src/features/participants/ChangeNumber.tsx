import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { errorText } from "@/api/client.ts";
import { type Participant, updateParticipantMutation } from "@/api/participants.ts";
import { ReferenceInput } from "@/components/ReferenceInput.tsx";
import { formatReference, parseReference, type ReferenceFormat } from "@/lib/reference.ts";

export function ChangeNumberForm({
  participant,
  format,
  onDone,
}: {
  participant: Participant;
  format: ReferenceFormat;
  onDone: () => void;
}) {
  const prefix = format.reference_prefix;
  const update = useMutation(updateParticipantMutation(participant.competition_id, participant.id));
  const [text, setText] = useState(String(participant.reference));
  const reference = parseReference(prefix, text);
  const tried = update.variables?.reference ?? participant.reference;
  const badNumber = text !== "" && reference === null;

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();

        if (reference !== null) {
          update.mutate({ reference }, { onSuccess: onDone });
        }
      }}
    >
      <Field invalid={update.isError || badNumber ? true : undefined}>
        <FieldLabel>Participant number</FieldLabel>
        <ReferenceInput
          autoFocus
          prefix={prefix}
          value={text}
          onChange={(value) => {
            setText(value);

            if (update.isError) {
              update.reset();
            }
          }}
        />
        {update.isError ? (
          <FieldError>
            {errorText(
              update.error,
              { ReferenceTaken: `Another participant has ${formatReference(format, tried)}.` },
              "Couldn't change the number. Try again.",
            )}
          </FieldError>
        ) : badNumber ? (
          <FieldError>Numbers start at 1.</FieldError>
        ) : null}
      </Field>
      <Button
        type="submit"
        data-variant="solid"
        className="self-end"
        disabled={update.isPending || reference === null || reference === participant.reference}
      >
        Save
      </Button>
    </form>
  );
}
