import { useState } from "react";
import { DatePicker, DatePickerContent, DatePickerInput, DatePickerTrigger } from "@ui-sdk/react/date-picker";
import { FieldLegend, FieldSet } from "@ui-sdk/react/field";
import { TimeInput } from "@ui-sdk/react/time-input";

export function WallClockInput({
  label,
  of,
  value,
  onChange,
}: {
  label: string;
  of?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [date, setDate] = useState(value.slice(0, 10) || null);
  const [time, setTime] = useState(value.slice(11) || null);
  const name = of ? `${of} ${label.toLowerCase()}` : label;
  const emit = (date: string | null, time: string | null) => onChange(date && time ? `${date}T${time}` : "");

  return (
    <FieldSet>
      <FieldLegend>{label}</FieldLegend>
      <div className="flex flex-wrap gap-2">
        <DatePicker
          locale="en-GB"
          value={date}
          onValueChange={(next) => {
            const day = Array.isArray(next) ? null : next;
            setDate(day);
            emit(day, time);
          }}
        >
          <div className="flex gap-1">
            <DatePickerInput aria-label={`${name}, date`} />
            <DatePickerTrigger aria-label={`Choose the ${name.toLowerCase()} date`} />
          </div>
          <DatePickerContent />
        </DatePicker>
        <TimeInput
          locale="en-GB"
          hourCycle={24}
          aria-label={`${name}, time`}
          required={date !== null}
          value={time}
          onValueChange={(next) => {
            setTime(next);
            emit(date, next);
          }}
        />
      </div>
    </FieldSet>
  );
}
