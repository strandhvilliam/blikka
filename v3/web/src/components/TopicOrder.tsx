import { NumberInput, NumberInputControl, NumberInputGroup } from "@ui-sdk/react/number-input";
import { Radio, RadioGroup, RadioIndicator } from "@ui-sdk/react/radio";

export type TopicOrder = "all" | "sequence" | "separately";

const orders = [
  { value: "all", label: "All at once, in any order" },
  { value: "sequence", label: "One at a time, the next after the previous is done" },
  { value: "separately", label: "One at a time, on a schedule" },
] as const;

export const topicOrder = (
  competition: { topics_in_sequence: boolean },
  topics: ReadonlyArray<{ opens_at: string | null }>,
): TopicOrder => {
  if (competition.topics_in_sequence) {
    return "sequence";
  }

  if (topics.some((topic) => topic.opens_at !== null)) {
    return "separately";
  }

  return "all";
};

export function TopicOrderRadio({
  labelledBy,
  value,
  onChange,
  disabled,
}: {
  labelledBy: string;
  value: TopicOrder;
  onChange: (order: TopicOrder) => void;
  disabled?: boolean;
}) {
  return (
    <RadioGroup
      aria-labelledby={labelledBy}
      value={value}
      onValueChange={(next) => next && onChange(next)}
      disabled={disabled}
      className="flex flex-col gap-3"
    >
      {orders.map((order) => (
        <label key={order.value} data-slot="label" className="flex items-center gap-2">
          <Radio value={order.value}>
            <RadioIndicator />
          </Radio>
          {order.label}
        </label>
      ))}
    </RadioGroup>
  );
}

export function MinutesInput({
  labelledBy,
  value,
  onChange,
  disabled,
  placeholder = "No limit",
  autoFocus,
}: {
  labelledBy: string;
  value: number | null;
  onChange: (minutes: number | null) => void;
  disabled?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  return (
    <NumberInput value={value} onValueChange={onChange} min={1} max={1440} step={1} disabled={disabled}>
      <NumberInputGroup className="w-32">
        <NumberInputControl
          aria-labelledby={labelledBy}
          placeholder={placeholder}
          autoFocus={autoFocus}
          className="w-full"
        />
      </NumberInputGroup>
    </NumberInput>
  );
}
