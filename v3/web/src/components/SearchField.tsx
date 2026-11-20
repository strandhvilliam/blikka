import { IconSearch } from "@tabler/icons-react";
import { Input, InputGroup } from "@ui-sdk/react/input";

export function SearchField({
  label,
  value,
  onChange,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  return (
    <InputGroup className={`relative min-w-0 ${className}`}>
      <IconSearch
        aria-hidden
        className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        className="ps-8"
        type="search"
        aria-label={label}
        placeholder={label}
        value={value}
        onValueChange={onChange}
      />
    </InputGroup>
  );
}
