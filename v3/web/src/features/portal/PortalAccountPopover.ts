import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import { Popover } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { SignOutCommand } from "@/api/session.ts";
import { BreakableEmail } from "@/components/BreakableEmail.ts";
import { IconDeviceDesktop, IconLogout, IconMoon, IconSun } from "@/components/icons.ts";
import { LanguageSelect } from "@/components/LanguageSelect.ts";
import { UiSegmentedControl } from "@/components/ui/kit.ts";
import { ColorScheme, ColorSchemeShared, persistColorScheme } from "@/lib/colorScheme.ts";
import { m } from "@/paraglide/messages.js";
import { userInitials } from "./PortalPage.logic.ts";

export type PortalUser = {
  readonly email: string;
  readonly name: string;
};

const PortalUserSchema = Schema.Struct({
  email: Schema.String,
  name: Schema.String,
});

const COLOR_SCHEMES: ReadonlyArray<ColorScheme> = ["system", "light", "dark"];

const themeMeta = {
  system: { icon: IconDeviceDesktop, label: () => m.portal_theme_system() },
  light: { icon: IconSun, label: () => m.portal_theme_light() },
  dark: { icon: IconMoon, label: () => m.portal_theme_dark() },
} as const;

class PersistColorScheme extends Command.Service<PersistColorScheme>()("portal/PersistColorScheme", {
  args: { scheme: ColorScheme },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(({ scheme }) =>
    Effect.sync(() => {
      persistColorScheme(scheme);
    }),
  );
}

const PortalAccountMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  ChangedScheme: { scheme: ColorScheme },
  ClickedSignOut: {},
});

const PortalAccountPopoverInner = Html.component({
  name: "PortalAccountPopover",
  props: Schema.Struct({ user: PortalUserSchema }),
  model: Schema.Struct({ open: Schema.Boolean }),
  message: PortalAccountMessage,
  reads: { colorScheme: ColorSchemeShared },
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
    ChangedScheme: ($, { scheme }) =>
      $.run(ColorSchemeShared.set(scheme)).run(PersistColorScheme.make({ scheme }).pipe(Command.asNoop)),
    ClickedSignOut: ($) => $.evolve({ open: false }).run(SignOutCommand.make({}).pipe(Command.asNoop)),
  },
  view: (h, model) => {
    const { user } = h.props;
    const trimmedName = user.name.trim();
    const hasName = trimmedName.length > 0 && trimmedName !== user.email;
    const displayName = hasName ? trimmedName : user.email;
    const initials = userInitials(user);

    return Popover(h, {
      key: "portal-account-popover",
      props: {
        open: model.open,
        align: "end",
        sideOffset: 8,
      },
      onEmit: {
        RequestedOpen: () => PortalAccountMessage.SetOpen({ open: true }),
        RequestedClose: () => PortalAccountMessage.SetOpen({ open: false }),
        Settled: () => undefined,
      },
      view: (popover) =>
        h.div.style({ display: "contents" }).children(
          popover
            .trigger({
              element: h.button
                .attr("data-slot", "popover-trigger")
                .attr("aria-label", `${displayName}, ${m.portal_account()}`)
                // Matches the secondary button chrome in button.css (lifted to --ui-card on the muted canvas),
                // with a 44px invisible touch target around the 36px circle.
                .class(
                  "grid size-9 shrink-0 place-items-center p-0 text-xs font-semibold tracking-[0.02em] [--button-bg:var(--ui-card)] [--button-press-scale:0.95] before:absolute before:-inset-1 before:content-['']",
                ),
            })
            .children(h.span.attr("aria-hidden", "true").children(initials)),
          popover.portal(h.div)?.children(
            popover
              .positioner(
                h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
              )
              .children(
                popover
                  .popup(
                    h.div
                      .attr("data-slot", "popover-content")
                      .class("flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 p-4"),
                  )
                  .children(
                    h.div
                      .class("flex items-center gap-2.5")
                      .children(
                        h.span
                          .attr("aria-hidden", "true")
                          .class(
                            "grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold tracking-[0.02em] text-foreground",
                          )
                          .children(initials),
                        h.div
                          .class("flex min-w-0 flex-col gap-0.5")
                          .children(
                            popover
                              .title(
                                h.h2.attr("data-slot", "popover-title").class("truncate leading-tight font-semibold"),
                              )
                              .children(hasName ? trimmedName : BreakableEmail(h, user.email)),
                            hasName
                              ? h.span
                                  .class("text-xs text-muted-foreground wrap-anywhere")
                                  .children(BreakableEmail(h, user.email))
                              : null,
                          ),
                      ),
                    h.div.class("flex flex-col gap-2.5 border-t border-border pt-3").children(
                      h.div
                        .class("flex items-center justify-between gap-3")
                        .children(
                          h.span.class("text-sm font-medium").children(m.live_language()),
                          LanguageSelect(h, { key: "portal-language-select", props: {} }),
                        ),
                      h.div.class("flex items-center justify-between gap-3").children(
                        h.span.class("text-sm font-medium").children(m.portal_theme()),
                        UiSegmentedControl(h, {
                          "aria-label": m.portal_theme(),
                          value: h.reads.colorScheme,
                          onChange: (scheme) => PortalAccountMessage.ChangedScheme({ scheme }),
                          class: "h-9 rounded-full! border-border! bg-muted! p-0.5!",
                          // The 30px segment reaches 44px through an invisible ::before.
                          itemClass:
                            "h-full! min-w-9 rounded-full! px-2.5! before:absolute before:inset-x-0 before:-inset-y-[7px] before:content-['']",
                          options: COLOR_SCHEMES.map((value) => {
                            const { icon, label } = themeMeta[value];

                            return {
                              value,
                              "aria-label": label(),
                              label: icon(h, { size: 16 }),
                            };
                          }),
                        }),
                      ),
                    ),
                    h.div
                      .class("border-t border-border pt-2")
                      .children(
                        popover
                          .close(
                            h.button
                              .attr("data-slot", "popover-close")
                              .on("click", PortalAccountMessage.ClickedSignOut())
                              .class(
                                "flex h-9 w-full items-center gap-2 rounded-xl px-2.5 text-sm font-medium text-muted-foreground transition-[scale,background-color,color] duration-150 ease-(--ease-snappy) active:scale-[0.98] motion-reduce:transition-colors motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                              ),
                          )
                          .children(IconLogout(h, { size: 16 }), m.portal_sign_out()),
                      ),
                  ),
              ),
          ),
        ),
    });
  },
});

export const PortalAccountPopover = PortalAccountPopoverInner.pipe(Component.provide(PersistColorScheme.layer));
