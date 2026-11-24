import { useState } from "react";

export function Counter({ value, format = String }: { value: number; format?: (value: number) => string }) {
  const [previous, setPrevious] = useState(value);
  const [changed, setChanged] = useState(false);

  if (previous !== value) {
    setPrevious(value);
    setChanged(true);
  }

  return (
    <span data-slot="counter" data-changed={changed || undefined}>
      <span key={value}>{format(value)}</span>
    </span>
  );
}
