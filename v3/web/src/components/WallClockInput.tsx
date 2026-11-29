import { IconCalendar, IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useState } from "react";
import {
  CalendarGrid,
  CalendarHeading,
  CalendarNext,
  CalendarPrevious,
  DatePicker,
  DatePickerContent,
  DatePickerInput,
  DatePickerTrigger,
} from "@ui-sdk/react/date-picker";
import { FieldLegend, FieldSet } from "@ui-sdk/react/field";
import { TimeInput } from "@ui-sdk/react/time-input";

const splitValue = (value: string) => ({
  date: value.slice(0, 10) || null,
  time: value.slice(11) || null,
});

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
  const [syncedValue, setSyncedValue] = useState(value);
  const [parts, setParts] = useState(() => splitValue(value));

  if (value !== syncedValue) {
    setSyncedValue(value);
    setParts(splitValue(value));
  }

  const name = of ? `${of} ${label.toLowerCase()}` : label;

  const update = (date: string | null, time: string | null) => {
    const next = date && time ? `${date}T${time}` : "";

    setParts({ date, time });
    setSyncedValue(next);
    onChange(next);
  };

  return (
    <FieldSet>
      <FieldLegend>{label}</FieldLegend>
      <div className="flex gap-2">
        <DatePicker
          locale="en-GB"
          value={parts.date}
          onValueChange={(next) => {
            const day = Array.isArray(next) ? null : next;

            update(day, parts.time);
          }}
          className="min-w-0 flex-1"
        >
          <div className="flex gap-1">
            <DatePickerInput aria-label={`${name}, date`} />
            <DatePickerTrigger aria-label={`Choose the ${name.toLowerCase()} date`}>
              <IconCalendar aria-hidden stroke={1.5} />
            </DatePickerTrigger>
          </div>
          {/* the default content wraps the arrows in a div web.css's grid doesn't expect, and draws each chevron twice */}
          <DatePickerContent>
            <CalendarPrevious>
              <IconChevronLeft aria-hidden className="rtl:rotate-180" />
            </CalendarPrevious>
            <CalendarHeading />
            <CalendarNext>
              <IconChevronRight aria-hidden className="rtl:rotate-180" />
            </CalendarNext>
            <CalendarGrid />
          </DatePickerContent>
        </DatePicker>
        <TimeInput
          locale="en-GB"
          hourCycle={24}
          aria-label={`${name}, time`}
          required={parts.date !== null}
          value={parts.time}
          onValueChange={(next) => update(parts.date, next)}
          className="shrink-0"
        />
      </div>
    </FieldSet>
  );
}
