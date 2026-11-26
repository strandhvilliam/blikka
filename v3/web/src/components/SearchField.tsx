import { IconSearch } from "@tabler/icons-react";
import { useEffect, useRef } from "react";
import { Input, InputGroup } from "@ui-sdk/react/input";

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
  // A key that focuses the field from anywhere on the page, unless someone is typing elsewhere.
  shortcut?: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!shortcut) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target instanceof HTMLElement ? event.target : null;

      if (
        event.key !== shortcut ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target?.closest("input, textarea, select, [contenteditable]")
      ) {
        return;
      }

      event.preventDefault();
      input.current?.focus();
    };

    document.addEventListener("keydown", onKeyDown);

    return () => document.removeEventListener("keydown", onKeyDown);
  }, [shortcut]);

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
