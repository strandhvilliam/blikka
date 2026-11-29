import { Input, InputGroup } from "@ui-sdk/react/input";
import { MAX_REFERENCE } from "@/lib/reference.ts";

// A participant number field: the event's prefix stays fixed inside it, and it keeps only digits, so a prefix someone
// types or pastes (sw-142) is dropped as they go. Put it in a Field for its label and errors. large is the number as
// the whole question, read at arm's length.
export function ReferenceInput({
  prefix,
  value,
  onChange,
  autoFocus,
  required = true,
  large = false,
  placeholder,
}: {
  prefix: string | null;
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  required?: boolean;
  large?: boolean;
  placeholder?: string;
}) {
  return (
    <InputGroup className={`relative font-mono ${large ? "text-2xl" : ""}`}>
      {prefix && (
        <span
          className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-muted-foreground ${large ? "start-4" : "start-2.5"}`}
        >
          {prefix}-
        </span>
      )}
      <Input
        autoFocus={autoFocus}
        className={large ? "h-16 rounded-xl px-4 text-2xl tracking-tight placeholder:text-muted-foreground/40" : ""}
        autoComplete="off"
        inputMode="numeric"
        enterKeyHint={large ? "next" : undefined}
        required={required}
        placeholder={placeholder}
        maxLength={String(MAX_REFERENCE).length}
        // The prefix sits over the input's start, one ch per character in this monospace font.
        style={
          prefix
            ? { paddingInlineStart: `calc(${prefix.length + 1}ch + ${large ? "1.25rem" : "0.875rem"})` }
            : undefined
        }
        value={value}
        onValueChange={(next) => onChange(next.replace(/\D/g, "").slice(0, String(MAX_REFERENCE).length))}
      />
    </InputGroup>
  );
}
