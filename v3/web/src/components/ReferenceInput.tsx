import { Input, InputGroup } from "@ui-sdk/react/input";
import { MAX_REFERENCE } from "@/lib/reference.ts";

// A participant number field: the event's prefix stays fixed inside it, and it keeps only digits, so a prefix someone
// types or pastes (sw-142) is dropped as they go. Put it in a Field for its label and errors.
export function ReferenceInput({
  prefix,
  value,
  onChange,
  autoFocus,
  required = true,
}: {
  prefix: string | null;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  required?: boolean;
}) {
  return (
    <InputGroup className="relative font-mono">
      {prefix && (
        <span className="pointer-events-none absolute start-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
          {prefix}-
        </span>
      )}
      <Input
        autoFocus={autoFocus}
        autoComplete="off"
        inputMode="numeric"
        required={required}
        maxLength={String(MAX_REFERENCE).length}
        // The prefix sits over the input's start, one ch per character in this monospace font.
        style={prefix ? { paddingInlineStart: `calc(${prefix.length + 1}ch + 0.875rem)` } : undefined}
        value={value}
        onValueChange={(next) => onChange(next.replace(/\D/g, "").slice(0, String(MAX_REFERENCE).length))}
      />
    </InputGroup>
  );
}
