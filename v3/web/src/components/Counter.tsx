import { useState } from "react";

export function Counter({ value }: { value: number }) {
  const [previous, setPrevious] = useState(value);
  const [changed, setChanged] = useState(false);

  if (previous !== value) {
    setPrevious(value);
    setChanged(true);
  }

  return (
    <span data-slot="counter" data-changed={changed || undefined}>
      <span key={value}>{value}</span>
    </span>
  );
}
