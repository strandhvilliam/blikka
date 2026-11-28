import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@ui-sdk/react/select";
import type { ParticipantStatus } from "@/api/participants.ts";
import { Counter } from "@/components/Counter.tsx";

export const ALL = "all";
const NONE = "none";

export function StatusFilter({
  options,
  value,
  onValueChange,
}: {
  options: Array<{ value: ParticipantStatus | typeof ALL; label: string; count: number }>;
  value: ParticipantStatus | typeof ALL;
  onValueChange: (value: ParticipantStatus | undefined) => void;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => {
        const picked = options.find((option) => option.value === next)?.value;

        onValueChange(picked === ALL ? undefined : picked);
      }}
    >
      <SelectTrigger aria-label="Status" className="w-auto min-w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            <span className="flex w-full items-baseline justify-between gap-6">
              {option.label}
              <span className="ms-1 font-mono text-xs text-muted-foreground tabular-nums">
                <Counter value={option.count} />
              </span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function GroupFilter({
  label,
  all,
  none,
  items,
  value,
  onValueChange,
}: {
  label: string;
  all: string;
  none: string;
  items: ReadonlyArray<{ id: string; name: string }>;
  value: string;
  onValueChange: (value: string | undefined) => void;
}) {
  const options = [
    { value: ALL, label: all },
    ...items.map((item) => ({ value: item.id, label: item.name })),
    { value: NONE, label: none },
  ];

  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => onValueChange(next && next !== ALL ? next : undefined)}
    >
      <SelectTrigger aria-label={label} className="w-auto min-w-36">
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
  );
}
