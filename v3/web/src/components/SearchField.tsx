import { IconSearch } from "@tabler/icons-react";
import { useRef } from "react";
import { Input, InputGroup } from "@ui-sdk/react/input";
import { useShortcut } from "@ui-sdk/react/shortcuts";

export function SearchField({
  label,
  value,
  onChange,
  shortcut,
  className = "",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  shortcut?: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  useShortcut(shortcut ?? null, () => input.current?.focus(), { description: label });

  return (
    <InputGroup className={`relative min-w-0 ${className}`}>
      <IconSearch
        aria-hidden
        className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        ref={input}
        className="peer ps-8"
        type="search"
        aria-label={label}
        aria-keyshortcuts={shortcut}
        placeholder={label}
        value={value}
        onValueChange={onChange}
      />
      {shortcut && (
        <kbd
          aria-hidden
          className="pointer-events-none absolute end-2 top-1/2 -translate-y-1/2 rounded-[5px] border border-border px-1.5 font-mono text-[0.6875rem] leading-4 text-muted-foreground peer-focus:hidden peer-[:not(:placeholder-shown)]:hidden max-sm:hidden"
        >
          {shortcut}
        </kbd>
      )}
    </InputGroup>
  );
}
