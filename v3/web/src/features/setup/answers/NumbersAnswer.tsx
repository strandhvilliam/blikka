import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Field, FieldDescription, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { SegmentedControl, SegmentedControlIndicator, SegmentedControlItem } from "@ui-sdk/react/segmented-control";
import { errorText } from "@/api/client.ts";
import { updateCompetitionMutation } from "@/api/competitions.ts";
import { ChoiceCards } from "@/components/ChoiceCards.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { type ReferenceMode, formatReference, referenceModeQuestion, referenceModes } from "@/lib/reference.ts";
import { SetupFrame } from "../SetupFrame.tsx";
import type { StepProps } from "./stepProps.ts";

const digitCounts = [3, 4, 5] as const;

export function NumbersAnswer({ competition, frame, next }: StepProps) {
  const update = useMutation(updateCompetitionMutation(competition.id));
  const [mode, setMode] = useState<ReferenceMode>(competition.reference_mode);
  const [prefix, setPrefix] = useState(competition.reference_prefix ?? "");

  const [digits, setDigits] = useState<(typeof digitCounts)[number] | null>(
    digitCounts.find((count) => count === competition.reference_digits) ?? null,
  );

  const digitsLabel = useId();
  const opened = hasOpened(competition);
  const normalizedPrefix = prefix.trim().toUpperCase();
  const validPrefix = normalizedPrefix === "" || /^[A-Z]{1,5}$/.test(normalizedPrefix);
  const previewPrefix = validPrefix ? normalizedPrefix || null : null;

  return (
    <SetupFrame
      {...frame}
      question={referenceModeQuestion}
      hint="Everyone gets a participant number. You can change the format later in Configuration."
      complete={validPrefix}
      submit={async () => {
        const prefixValue = normalizedPrefix || null;

        const body = {
          ...(mode !== competition.reference_mode && { reference_mode: mode }),
          ...(prefixValue !== competition.reference_prefix && { reference_prefix: prefixValue }),
          ...(mode === "assigned" && digits !== competition.reference_digits && { reference_digits: digits }),
        };

        if (Object.keys(body).length > 0) {
          try {
            await update.mutateAsync(body);
          } catch (error) {
            return errorText(
              error,
              { CompetitionOpen: "Submissions have opened, so this is fixed." },
              "Couldn't save how numbers are given. Try again.",
            );
          }
        }

        await next();
      }}
    >
      {(labelId) => (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-3">
            <ChoiceCards
              labelledBy={labelId}
              value={mode}
              onChange={setMode}
              options={referenceModes}
              disabled={opened}
            />
            {opened && <p className="text-sm text-muted-foreground">Submissions have opened, so this is fixed.</p>}
          </div>

          <div key={mode} data-slot="setup-reveal" className="flex flex-col gap-5">
            <Field invalid={validPrefix ? undefined : true}>
              <FieldLabel>Prefix (optional)</FieldLabel>
              <Input
                autoComplete="off"
                placeholder="e.g. SW"
                maxLength={5}
                className="w-28 font-mono uppercase"
                value={prefix}
                onValueChange={setPrefix}
              />
              {validPrefix ? (
                <FieldDescription>
                  {mode === "assigned"
                    ? "Letters added before each number, like SW-1."
                    : "Printed on your cards or bibs? Shown before the field so participants only type the number."}
                </FieldDescription>
              ) : (
                <FieldError>Use 1 to 5 letters, like SW.</FieldError>
              )}
            </Field>

            {mode === "assigned" && (
              <Field>
                <FieldLabel id={digitsLabel}>Digits</FieldLabel>
                <SegmentedControl
                  aria-labelledby={digitsLabel}
                  value={String(digits ?? "any")}
                  onValueChange={(value) => {
                    if (value) {
                      setDigits(digitCounts.find((count) => String(count) === value) ?? null);
                    }
                  }}
                  className="w-fit"
                >
                  <SegmentedControlIndicator />
                  <SegmentedControlItem value="any">As is</SegmentedControlItem>
                  {digitCounts.map((count) => (
                    <SegmentedControlItem key={count} value={String(count)} className="font-mono text-xs">
                      {count}
                    </SegmentedControlItem>
                  ))}
                </SegmentedControl>
                <FieldDescription>
                  Shorter numbers start with zeros. Numbers show as{" "}
                  <span className="font-mono">
                    {formatReference({ reference_prefix: previewPrefix, reference_digits: digits }, 42)}
                  </span>
                  .
                </FieldDescription>
              </Field>
            )}
          </div>
        </div>
      )}
    </SetupFrame>
  );
}
