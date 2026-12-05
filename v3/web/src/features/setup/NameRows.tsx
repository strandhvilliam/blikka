import { IconPlus, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { Input } from "@ui-sdk/react/input";
import { position } from "@/lib/format.ts";
import type { NameRow } from "./NameRows.logic.ts";

const newRow = (): NameRow => ({ key: crypto.randomUUID(), id: null, name: "" });

// The rows of a list of names being edited, starting from what's saved, or from one empty row.
export function useNameRows(existing: ReadonlyArray<{ id: string; name: string }>) {
  const [rows, setRows] = useState<Array<NameRow>>(() =>
    existing.length > 0 ? existing.map((entry) => ({ key: entry.id, id: entry.id, name: entry.name })) : [newRow()],
  );

  const [focused, setFocused] = useState(rows[0]?.key);

  return {
    rows,
    focused,
    kept: rows.filter((row) => row.name.trim()),
    rename: (key: string, name: string) => setRows(rows.map((row) => (row.key === key ? { ...row, name } : row))),
    addAfter: (index: number) => {
      const row = newRow();
      setRows([...rows.slice(0, index + 1), row, ...rows.slice(index + 1)]);
      setFocused(row.key);
    },
    // the last row clears instead, so the remove column never comes and goes
    remove: (key: string) => {
      const rest = rows.filter((other) => other.key !== key);

      if (rest.length > 0) {
        setRows(rest);

        return;
      }

      const row = newRow();
      setRows([row]);
      setFocused(row.key);
    },
    // A new row that has been saved, so saving again after a later failure doesn't create it twice.
    saved: (key: string, id: string) =>
      setRows((current) => current.map((row) => (row.key === key ? { ...row, id } : row))),
    replace: (names: ReadonlyArray<string>) => {
      const next = names.map((name) => ({ key: crypto.randomUUID(), id: null, name }));

      setRows(next.length > 0 ? next : [newRow()]);
      setFocused(next[0]?.key);
    },
  };
}

export function NameRows({
  editor,
  label,
  numbered = false,
  max = Infinity,
  placeholder,
  fixed,
}: {
  editor: ReturnType<typeof useNameRows>;
  // What one row is, capitalised: "Topic" names the fields Topic 1, Topic 2 and the button Add topic.
  label: string;
  numbered?: boolean;
  max?: number;
  // An example in the first row.
  placeholder?: string;
  // Why the list can't be changed any more, shown in place of the add button.
  fixed?: string | false;
}) {
  const { rows } = editor;
  const noun = label.toLowerCase();

  const add = (
    <Button
      data-variant="ghost"
      className={numbered ? "-ms-2" : "-ms-2 self-start"}
      disabled={rows.length >= max}
      onClick={() => editor.addAfter(rows.length - 1)}
    >
      <IconPlus aria-hidden />
      Add {noun}
    </Button>
  );

  return (
    <>
      <ol className="flex flex-col gap-2">
        {rows.map((row, index) => (
          <li key={row.key} className="flex items-center gap-2">
            {numbered && (
              <span aria-hidden className="w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums">
                {position(index + 1)}
              </span>
            )}
            <Input
              aria-label={`${label} ${index + 1}`}
              autoFocus={row.key === editor.focused}
              autoComplete="off"
              placeholder={index === 0 ? placeholder : undefined}
              maxLength={100}
              disabled={!!fixed}
              className="min-w-0 flex-1"
              value={row.name}
              onValueChange={(name) => editor.rename(row.key, name)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && row.name.trim() && rows.length < max) {
                  e.preventDefault();
                  editor.addAfter(index);
                }
              }}
            />
            {!fixed && (
              <Button
                data-variant="ghost"
                aria-label={`Remove ${noun} ${index + 1}`}
                onClick={() => editor.remove(row.key)}
              >
                <IconX aria-hidden />
              </Button>
            )}
          </li>
        ))}
      </ol>
      {fixed ? (
        <p className="text-sm text-muted-foreground">{fixed}</p>
      ) : numbered ? (
        <div className="flex gap-2">
          <span aria-hidden className="w-6 shrink-0" />
          {add}
        </div>
      ) : (
        add
      )}
    </>
  );
}
