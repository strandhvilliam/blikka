import * as Schema from "effect/Schema";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import { IconPlus, IconX } from "@/components/icons.ts";
import { UiButton, UiInput } from "@/components/ui/kit.ts";
import { position } from "@/lib/format.ts";
import type { NameRow } from "./NameRows.logic.ts";

export const NameRowSchema = Schema.Struct({
  key: Schema.String,
  id: Schema.NullOr(Schema.String),
  name: Schema.String,
});

export const NameRowInputRef = Html.ref("NameRowInput", "input");

export const newNameRow = (): NameRow => ({
  key: crypto.randomUUID(),
  id: null,
  name: "",
});

export const initNameRows = (existing: ReadonlyArray<{ readonly id: string; readonly name: string }>) => {
  const rows: ReadonlyArray<NameRow> =
    existing.length > 0 ? existing.map((entry) => ({ key: entry.id, id: entry.id, name: entry.name })) : [newNameRow()];

  return {
    rows,
    focused: rows[0]?.key ?? null,
  };
};

export const keptNameRows = (rows: ReadonlyArray<NameRow>): ReadonlyArray<NameRow> =>
  rows.filter((row) => row.name.trim());

export const renameNameRow = (rows: ReadonlyArray<NameRow>, key: string, name: string): ReadonlyArray<NameRow> =>
  rows.map((row) => (row.key === key ? { ...row, name } : row));

export const addNameRowAfter = (rows: ReadonlyArray<NameRow>, index: number) => {
  const row = newNameRow();

  return {
    rows: [...rows.slice(0, index + 1), row, ...rows.slice(index + 1)],
    focused: row.key,
  };
};

export const removeNameRow = (rows: ReadonlyArray<NameRow>, key: string) => {
  const rest = rows.filter((other) => other.key !== key);

  if (rest.length > 0) {
    return { rows: rest, focused: null };
  }

  const row = newNameRow();

  return { rows: [row], focused: row.key };
};

export const markNameRowSaved = (rows: ReadonlyArray<NameRow>, key: string, id: string): ReadonlyArray<NameRow> =>
  rows.map((row) => (row.key === key ? { ...row, id } : row));

export const replaceNameRows = (names: ReadonlyArray<string>) => {
  const next: ReadonlyArray<NameRow> = names.map((name) => ({
    key: crypto.randomUUID(),
    id: null,
    name,
  }));

  const rows = next.length > 0 ? next : [newNameRow()];

  return {
    rows,
    focused: rows[0]?.key ?? null,
  };
};

export const focusNameRow = (key: string | null) =>
  key !== null ? [HtmlCommand.focus(NameRowInputRef.at(key), () => Component.noop)] : [];

export const NameRows = <M>(
  h: Html.H<M>,
  opts: {
    readonly rows: ReadonlyArray<NameRow>;
    readonly focused: string | null;
    readonly label: string;
    readonly numbered?: boolean | undefined;
    readonly max?: number | undefined;
    readonly placeholder?: string | undefined;
    readonly fixed?: string | false | undefined;
    readonly onRename: (key: string, name: string) => M;
    readonly onAddAfter: (index: number) => M;
    readonly onRemove: (key: string) => M;
  },
) => {
  const numbered = Boolean(opts.numbered);
  const max = opts.max ?? Infinity;
  const noun = opts.label.toLowerCase();

  const add = UiButton(h, {
    variant: "ghost",
    class: numbered ? "-ms-2" : "-ms-2 self-start",
    disabled: opts.rows.length >= max,
    onClick: opts.onAddAfter(opts.rows.length - 1),
    children: [IconPlus(h, { "aria-hidden": true }), `Add ${noun}`],
  });

  const list = h.ol.class("flex flex-col gap-2").children(
    ...opts.rows.map((row, index) =>
      h.li
        .key(row.key)
        .class("flex items-center gap-2")
        .children(
          numbered
            ? h.span
                .attr("aria-hidden", "true")
                .class("w-6 shrink-0 font-mono text-xs text-muted-foreground tabular-nums")
                .children(position(index + 1))
            : null,
          UiInput(h, {
            "aria-label": `${opts.label} ${index + 1}`,
            autofocus: row.key === opts.focused,
            autocomplete: "off",
            placeholder: index === 0 ? opts.placeholder : undefined,
            maxLength: 100,
            disabled: Boolean(opts.fixed),
            class: "min-w-0 flex-1",
            value: row.name,
            onInput: (name) => opts.onRename(row.key, name),
          })
            .ref(NameRowInputRef.at(row.key))
            .on(
              "keydown",
              ({ key, composing }) =>
                key === "Enter" && !composing && row.name.trim() && opts.rows.length < max
                  ? opts.onAddAfter(index)
                  : undefined,
              { preventDefault: true },
            ),
          !opts.fixed
            ? UiButton(h, {
                variant: "ghost",
                "aria-label": `Remove ${noun} ${index + 1}`,
                onClick: opts.onRemove(row.key),
                children: IconX(h, { "aria-hidden": true }),
              })
            : null,
        ),
    ),
  );

  const footer = opts.fixed
    ? h.p.class("text-sm text-muted-foreground").children(opts.fixed)
    : numbered
      ? h.div.class("flex gap-2").children(h.span.attr("aria-hidden", "true").class("w-6 shrink-0"), add)
      : add;

  return [list, footer] as const;
};
