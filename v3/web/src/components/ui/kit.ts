import { toChildren, type UiChild } from "./types.ts";
import type * as Html from "effect/ui/html/Html";
import type * as Renderer from "effect/ui/Renderer";
import { Checkbox, RadioGroup, Separator, Switch } from "effect/ui/kit";
import { IconCheck } from "@/components/icons.ts";

export type ButtonVariant = "solid" | "raised" | "outline" | "ghost" | "destructive";

export type ButtonTone = "success";

export type UiButtonOptions<M> = {
  readonly variant?: ButtonVariant | undefined;
  readonly tone?: ButtonTone | undefined;
  readonly type?: "button" | "submit" | "reset" | undefined;
  readonly class?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly pending?: boolean | undefined;
  readonly busy?: boolean | undefined;
  readonly pressed?: boolean | undefined;
  readonly title?: string | undefined;
  readonly id?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-expanded"?: boolean | undefined;
  readonly "aria-controls"?: string | undefined;
  readonly "data-entry-next"?: boolean | undefined;
  readonly "data-sheet-close"?: boolean | undefined;
  readonly "data-agent-confirm"?: string | undefined;
  readonly onClick?: M | undefined;
  readonly children: UiChild<M>;
};

export const UiButton = <M>(h: Html.H<M>, opts: UiButtonOptions<M>) => {
  const isDisabled = Boolean(opts.disabled || opts.pending || opts.busy);
  let el = h.button.attr("data-slot", "button").attr("type", opts.type ?? "button");

  if (opts.variant) {
    el = el.attr("data-variant", opts.variant);
  }

  if (opts.tone) {
    el = el.attr("data-tone", opts.tone);
  }

  if (isDisabled) {
    el = el.disabled(true).attr("data-disabled", "");
  }

  if (opts.pending) {
    el = el.attr("data-pending", "").attr("aria-busy", "true");
  }

  if (opts.busy) {
    el = el.attr("data-busy", "").attr("aria-busy", "true");
  }

  if (opts.pressed !== undefined) {
    el = el.attr("aria-pressed", opts.pressed ? "true" : "false");
  }

  if (opts.id) {
    el = el.attr("id", opts.id);
  }

  if (opts.title) {
    el = el.attr("title", opts.title);
  }

  if (opts["aria-label"]) {
    el = el.attr("aria-label", opts["aria-label"]);
  }

  if (opts["aria-expanded"] !== undefined) {
    el = el.attr("aria-expanded", opts["aria-expanded"] ? "true" : "false");
  }

  if (opts["aria-controls"]) {
    el = el.attr("aria-controls", opts["aria-controls"]);
  }

  if (opts["data-entry-next"]) {
    el = el.attr("data-entry-next", "");
  }

  if (opts["data-sheet-close"]) {
    el = el.attr("data-sheet-close", "");
  }

  if (opts["data-agent-confirm"]) {
    el = el.attr("data-agent-confirm", opts["data-agent-confirm"]);
  }

  if (opts.class) {
    el = el.class(opts.class);
  }

  if (opts.onClick !== undefined && !isDisabled) {
    el = el.on("click", opts.onClick);
  }

  return el.children(...toChildren(opts.children));
};

export type UiLinkButtonOptions<M> = {
  readonly href: string;
  readonly variant?: ButtonVariant | undefined;
  readonly class?: string | undefined;
  readonly target?: string | undefined;
  readonly rel?: string | undefined;
  readonly title?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly children: UiChild<M>;
};

export const UiLinkButton = <M>(h: Html.H<M>, opts: UiLinkButtonOptions<M>) => {
  let el = h.a.attr("data-slot", "button").attr("href", opts.href);

  if (opts.variant) {
    el = el.attr("data-variant", opts.variant);
  }

  if (opts.target) {
    el = el.attr("target", opts.target);
  }

  if (opts.rel) {
    el = el.attr("rel", opts.rel);
  }

  if (opts.title) {
    el = el.attr("title", opts.title);
  }

  if (opts["aria-label"]) {
    el = el.attr("aria-label", opts["aria-label"]);
  }

  if (opts.class) {
    el = el.class(opts.class);
  }

  return el.children(...toChildren(opts.children));
};

export type UiInputOptions<M> = {
  readonly id?: string | undefined;
  readonly ref?: Renderer.Ref<HTMLInputElement> | undefined;
  readonly name?: string | undefined;
  readonly type?: string | undefined;
  readonly value: string;
  readonly placeholder?: string | undefined;
  readonly autocomplete?: string | undefined;
  readonly inputmode?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly autofocus?: boolean | undefined;
  readonly maxLength?: number | undefined;
  readonly min?: string | number | undefined;
  readonly max?: string | number | undefined;
  readonly step?: string | number | undefined;
  readonly class?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
  readonly "aria-describedby"?: string | undefined;
  readonly "data-event-name-input"?: boolean | undefined;
  readonly onInput?: ((value: string) => M) | undefined;
  readonly onBlur?: M | undefined;
  readonly onFocus?: M | undefined;
};

export const UiInput = <M>(h: Html.H<M>, opts: UiInputOptions<M>) => {
  let el = h.input
    .attr("data-slot", "input")
    .attr("type", opts.type ?? "text")
    .value(opts.value);

  if (opts.id) {
    el = el.attr("id", opts.id);
  }

  if (opts.ref) {
    el = el.ref(opts.ref);
  }

  if (opts.name) {
    el = el.attr("name", opts.name);
  }

  if (opts.placeholder !== undefined) {
    el = el.attr("placeholder", opts.placeholder);
  }

  if (opts.autocomplete) {
    el = el.attr("autocomplete", opts.autocomplete);
  }

  if (opts.inputmode) {
    el = el.attr("inputmode", opts.inputmode);
  }

  if (opts.disabled) {
    el = el.disabled(true).attr("data-disabled", "");
  }

  if (opts.readOnly) {
    el = el.attr("readonly", "");
  }

  if (opts.required) {
    el = el.attr("required", "");
  }

  if (opts.invalid) {
    el = el.attr("aria-invalid", "true").attr("data-invalid", "");
  }

  if (opts.autofocus) {
    el = el.attr("autofocus", "");
  }

  if (opts.maxLength !== undefined) {
    el = el.attr("maxlength", String(opts.maxLength));
  }

  if (opts.min !== undefined) {
    el = el.attr("min", String(opts.min));
  }

  if (opts.max !== undefined) {
    el = el.attr("max", String(opts.max));
  }

  if (opts.step !== undefined) {
    el = el.attr("step", String(opts.step));
  }

  if (opts["aria-label"]) {
    el = el.attr("aria-label", opts["aria-label"]);
  }

  if (opts["aria-labelledby"]) {
    el = el.attr("aria-labelledby", opts["aria-labelledby"]);
  }

  if (opts["aria-describedby"]) {
    el = el.attr("aria-describedby", opts["aria-describedby"]);
  }

  if (opts["data-event-name-input"]) {
    el = el.attr("data-event-name-input", "");
  }

  if (opts.class) {
    el = el.class(opts.class);
  }

  if (opts.onInput) {
    const onInput = opts.onInput;
    el = el.on("input", ({ value }) => onInput(value));
  }

  if (opts.onBlur !== undefined) {
    el = el.on("blur", opts.onBlur);
  }

  if (opts.onFocus !== undefined) {
    el = el.on("focus", opts.onFocus);
  }

  return el;
};

export type UiTextareaOptions<M> = {
  readonly id?: string | undefined;
  readonly name?: string | undefined;
  readonly value: string;
  readonly placeholder?: string | undefined;
  readonly rows?: number | undefined;
  readonly disabled?: boolean | undefined;
  readonly readOnly?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly maxLength?: number | undefined;
  readonly class?: string | undefined;
  readonly "aria-label"?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
  readonly onInput?: ((value: string) => M) | undefined;
  readonly onBlur?: M | undefined;
};

export const UiTextarea = <M>(h: Html.H<M>, opts: UiTextareaOptions<M>) => {
  let el = h.textarea.attr("data-slot", "textarea").value(opts.value);

  if (opts.id) {
    el = el.attr("id", opts.id);
  }

  if (opts.name) {
    el = el.attr("name", opts.name);
  }

  if (opts.placeholder !== undefined) {
    el = el.attr("placeholder", opts.placeholder);
  }

  if (opts.rows !== undefined) {
    el = el.attr("rows", String(opts.rows));
  }

  if (opts.disabled) {
    el = el.disabled(true).attr("data-disabled", "");
  }

  if (opts.readOnly) {
    el = el.attr("readonly", "");
  }

  if (opts.required) {
    el = el.attr("required", "");
  }

  if (opts.invalid) {
    el = el.attr("aria-invalid", "true").attr("data-invalid", "");
  }

  if (opts.maxLength !== undefined) {
    el = el.attr("maxlength", String(opts.maxLength));
  }

  if (opts["aria-label"]) {
    el = el.attr("aria-label", opts["aria-label"]);
  }

  if (opts["aria-labelledby"]) {
    el = el.attr("aria-labelledby", opts["aria-labelledby"]);
  }

  if (opts.class) {
    el = el.class(opts.class);
  }

  if (opts.onInput) {
    const onInput = opts.onInput;
    el = el.on("input", ({ value }) => onInput(value));
  }

  if (opts.onBlur !== undefined) {
    el = el.on("blur", opts.onBlur);
  }

  return el;
};

export const UiField = <M, C extends UiChild<M, any> = never>(
  h: Html.H<M>,
  opts: {
    readonly id?: string | undefined;
    readonly label?: UiChild<M> | undefined;
    readonly description?: UiChild<M> | undefined;
    readonly error?: string | null | undefined;
    readonly class?: string | undefined;
    readonly children: C;
  },
) => {
  let root = h.div.attr("data-slot", "field");

  if (opts.error) {
    root = root.attr("data-invalid", "");
  }

  if (opts.class) {
    root = root.class(opts.class);
  }

  const labelEl = opts.label
    ? (opts.id ? h.label.attr("for", opts.id) : h.label).attr("data-slot", "field-label").children(opts.label)
    : null;

  const descEl = opts.description ? h.p.attr("data-slot", "field-description").children(opts.description) : null;

  const errEl = opts.error ? h.p.attr("data-slot", "field-error").attr("role", "alert").children(opts.error) : null;

  return root.children(labelEl, opts.children, descEl, errEl);
};

export const UiSwitch = <M>(
  h: Html.H<M>,
  opts: {
    readonly id?: string | undefined;
    readonly checked: boolean;
    readonly disabled?: boolean | undefined;
    readonly "aria-label"?: string | undefined;
    readonly "aria-labelledby"?: string | undefined;
    readonly onToggle: (checked: boolean) => M;
  },
) =>
  Switch(h, {
    props: opts.disabled ? { checked: opts.checked, disabled: true } : { checked: opts.checked },
    onToggle: ({ checked }) => opts.onToggle(checked),
    view: (parts) => {
      let btn = h.button.attr("data-slot", "switch");

      if (opts.id) {
        btn = btn.attr("id", opts.id);
      }

      if (opts["aria-label"]) {
        btn = btn.attr("aria-label", opts["aria-label"]);
      }

      if (opts["aria-labelledby"]) {
        btn = btn.attr("aria-labelledby", opts["aria-labelledby"]);
      }

      if (opts["aria-labelledby"]) {
        btn = btn.attr("aria-labelledby", opts["aria-labelledby"]);
      }

      return parts.root(btn).children(parts.thumb(h.span.attr("data-slot", "switch-thumb")));
    },
  });

export const UiCheckbox = <M>(
  h: Html.H<M>,
  opts: {
    readonly key?: string | undefined;
    readonly id?: string | undefined;
    readonly ref?: Renderer.Ref<HTMLButtonElement> | undefined;
    readonly checked: boolean;
    readonly disabled?: boolean | undefined;
    readonly invalid?: boolean | undefined;
    readonly "aria-label"?: string | undefined;
    readonly "aria-labelledby"?: string | undefined;
    readonly "data-entry-control"?: boolean | undefined;
    readonly class?: string | undefined;
    readonly onToggle: M;
  },
) => {
  const props = {
    checked: opts.checked,
    id: opts.id,
    disabled: opts.disabled ? true : undefined,
  };

  const options = {
    props,
    onEmit: {
      Toggled: () => opts.onToggle,
    },
    view: (checkbox: Parameters<Parameters<typeof Checkbox>[1]["view"]>[0]) => {
      let btn = h.button.attr("data-slot", "checkbox");

      if (opts["aria-label"]) {
        btn = btn.attr("aria-label", opts["aria-label"]);
      }

      if (opts["aria-labelledby"]) {
        btn = btn.attr("aria-labelledby", opts["aria-labelledby"]);
      }

      if (opts["data-entry-control"]) {
        btn = btn.attr("data-entry-control", "");
      }

      if (opts.invalid) {
        btn = btn.attr("aria-invalid", "true");
      }

      if (opts.class) {
        btn = btn.class(opts.class);
      }

      if (opts.ref) {
        btn = btn.ref(opts.ref);
      }

      return checkbox
        .root(btn)
        .children(
          checkbox.checked
            ? checkbox
                .indicator(h.span.attr("data-slot", "checkbox-indicator"))
                .children(IconCheck(h, { size: 12, stroke: 3 }))
            : null,
        );
    },
  };

  return opts.key !== undefined ? Checkbox(h, { key: opts.key, ...options }) : Checkbox(h, options);
};

export const UiSeparator = <M>(
  h: Html.H<M>,
  opts?: { readonly orientation?: "horizontal" | "vertical" | undefined; readonly class?: string | undefined },
) => {
  let el = Separator(h, {
    props: opts?.orientation ? { orientation: opts.orientation } : {},
  }).attr("data-slot", "separator");

  if (opts?.class) {
    el = el.class(opts.class);
  }

  return el;
};

export const UiSegmentedControl = <M, T extends string>(
  h: Html.H<M>,
  opts: {
    readonly key?: string | undefined;
    readonly value: T;
    readonly disabled?: boolean | undefined;
    readonly options: ReadonlyArray<{
      readonly value: T;
      readonly label: UiChild<M>;
      readonly "aria-label"?: string | undefined;
    }>;
    readonly "aria-label"?: string | undefined;
    readonly "aria-labelledby"?: string | undefined;
    readonly class?: string | undefined;
    readonly itemClass?: string | undefined;
    readonly onChange: (value: T) => M;
  },
) => {
  const options = {
    props: {
      value: opts.value,
      disabled: Boolean(opts.disabled),
      items: opts.options.map((option) => ({ value: option.value })),
    },
    onEmit: {
      Picked: ({ value }: { readonly value: string }) => {
        if (opts.disabled) {
          return undefined;
        }

        const matched = opts.options.find((option) => option.value === value);

        return matched ? opts.onChange(matched.value) : undefined;
      },
    },
    view: (group: Parameters<Parameters<typeof RadioGroup>[1]["view"]>[0]) => {
      let rootEl = h.div.attr("data-slot", "segmented-control");

      if (opts.disabled) {
        rootEl = rootEl.attr("data-disabled", "");
      }

      if (opts["aria-label"]) {
        rootEl = rootEl.attr("aria-label", opts["aria-label"]);
      }

      if (opts["aria-labelledby"]) {
        rootEl = rootEl.attr("aria-labelledby", opts["aria-labelledby"]);
      }

      if (opts.class) {
        rootEl = rootEl.class(opts.class);
      }

      return group.root(rootEl).children(
        ...opts.options.map((option) => {
          const selected = option.value === opts.value;
          let btn = h.button.key(option.value).attr("data-slot", "segmented-control-item");

          if (selected) {
            btn = btn.class(
              `bg-card text-foreground shadow-[0_1px_2px_light-dark(rgb(0_0_0/0.06),rgb(0_0_0/0.35))] ring-1 ring-black/7 dark:ring-white/10 ${opts.itemClass ?? ""}`,
            );
          } else if (opts.itemClass) {
            btn = btn.class(opts.itemClass);
          }

          if (option["aria-label"]) {
            btn = btn.attr("aria-label", option["aria-label"]);
          }

          return group.radio({ element: btn, value: option.value }).children(option.label);
        }),
      );
    },
  };

  return opts.key !== undefined ? RadioGroup(h, { key: opts.key, ...options }) : RadioGroup(h, options);
};
