import * as Effect from "effect/Effect";
import * as Match from "effect/Match";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import { Menu } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { localeNames } from "@/lib/locale.ts";
import { m } from "@/paraglide/messages.js";
import { getLocale, isLocale, locales, setLocale } from "@/paraglide/runtime.js";
import { IconCheck, IconWorld } from "./icons.ts";

class ChangeLocale extends Command.Service<ChangeLocale>()("ui/ChangeLocale", {
  args: { locale: Schema.String },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(({ locale }) =>
    Effect.sync(() => {
      if (isLocale(locale) && locale !== getLocale()) {
        void setLocale(locale);
      }
    }),
  );
}

const LanguageSelectMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  PickedLocale: { locale: Schema.String },
});

const LanguageSelectInner = Html.component({
  name: "LanguageSelect",
  props: Schema.Struct({
    tone: Schema.optional(Schema.Literals(["default", "dark"])),
  }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: LanguageSelectMessage,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    PickedLocale: ($, { locale }) => $.evolve({ open: false }).run(ChangeLocale.make({ locale }).pipe(Command.asNoop)),
  },
  view: (h, model) => {
    const current = getLocale();
    const dark = h.props.tone === "dark";

    const items = locales.map((known) => ({
      value: known,
      label: localeNames[known],
      checked: known === current,
    }));

    return Menu(h, {
      key: "language-menu",
      props: {
        open: model.open,
        items,
        align: "end",
        sideOffset: 6,
      },
      onEmit: (event) =>
        Match.value(event).pipe(
          Match.tags({
            RequestedOpen: () => LanguageSelectMessage.SetOpen({ open: true }),
            RequestedClose: () => LanguageSelectMessage.SetOpen({ open: false }),
            Picked: ({ value }) => LanguageSelectMessage.PickedLocale({ locale: value }),
          }),
          Match.orElse(() => undefined),
        ),
      view: (menu) =>
        h.div.style({ display: "contents" }).children(
          menu
            .trigger({
              element: h.button
                .attr("data-slot", "menu-trigger")
                .attr("aria-label", `${m.live_language()}: ${localeNames[current]}`)
                .class(
                  dark
                    ? "h-8 gap-1.5 px-2.5 text-xs font-semibold tracking-wide [--button-bg:rgb(255_255_255/0.06)] [--button-bg-active:rgb(255_255_255/0.16)] [--button-bg-hover:rgb(255_255_255/0.12)] [--button-border:rgb(255_255_255/0.12)] [--button-border-hover:rgb(255_255_255/0.2)] [--button-fg:rgb(255_255_255/0.8)] [--button-fg-hover:#ffffff] [--button-shadow:none]"
                    : "h-9 gap-1.5 px-3 text-xs font-semibold tracking-wide [--button-bg:var(--ui-card)] before:absolute before:-inset-1 before:content-['']",
                ),
            })
            .children(
              IconWorld(h, { size: dark ? 14 : 15, class: dark ? "text-white/65" : "text-muted-foreground" }),
              h.span(current.toUpperCase()),
            ),
          menu
            .positioner(
              h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
            )
            ?.children(
              menu.popup(h.div.attr("data-slot", "menu-content").style(dark ? { colorScheme: "dark" } : {})).children(
                menu.radioGroup(h.div).children(
                  ...locales.map((known) =>
                    menu
                      .radioItem({
                        element: h.div.attr("data-slot", "menu-radio-item").attr("lang", known),
                        value: known,
                      })
                      .children(
                        menu
                          .radioItemIndicator({
                            element: h.span.attr("data-slot", "menu-item-indicator"),
                            value: known,
                          })
                          ?.children(IconCheck(h, { size: 14 })),
                        localeNames[known],
                      ),
                  ),
                ),
              ),
            ),
        ),
    });
  },
});

export const LanguageSelect = LanguageSelectInner.pipe(Component.provide(ChangeLocale.layer));
