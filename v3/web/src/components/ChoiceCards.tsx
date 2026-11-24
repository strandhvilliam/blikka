import { type ReactNode, useId } from "react";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";

export function ChoiceCards<T extends string>({
  labelledBy,
  value,
  onChange,
  options,
  disabled,
}: {
  labelledBy: string;
  disabled?: boolean;
  value: T | null;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string; description?: string; art?: ReactNode }>;
}) {
  const id = useId();

  // cards with art stack, the art beside the text
  const columns = options.some((option) => option.art)
    ? ""
    : options.length === 3
      ? "@lg:grid-cols-3"
      : "@md:grid-cols-2";

  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      disabled={disabled}
      value={value}
      onValueChange={(next) => next && onChange(next)}
      className={`grid gap-3 ${columns}`}
    >
      {options.map((option) => (
        <label key={option.value} data-slot="choice-card">
          {option.art && (
            <span aria-hidden data-slot="choice-card-art">
              {option.art}
            </span>
          )}
          <span className="flex flex-col gap-1 pe-6">
            <span id={`${id}-${option.value}`} className="font-medium">
              {option.label}
            </span>
            {option.description && (
              <span id={`${id}-${option.value}-description`} className="text-sm text-muted-foreground">
                {option.description}
              </span>
            )}
          </span>
          <Radio
            value={option.value}
            aria-labelledby={`${id}-${option.value}`}
            aria-describedby={option.description ? `${id}-${option.value}-description` : undefined}
          >
            <RadioIndicator />
          </Radio>
        </label>
      ))}
    </RadioGroup>
  );
}
