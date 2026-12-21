import type * as Html from "effect/ui/html/Html";
import { Menu } from "effect/ui/kit";
import { type ReceivedInvitations, invitedBy } from "@/api/invitations.ts";
import type { SessionUser } from "@/api/session.ts";
import {
  IconBooks,
  IconCalendarEvent,
  IconCheck,
  IconLogout,
  IconPlus,
  type IconRenderer,
  IconSettings,
  IconUserShield,
} from "@/components/icons.ts";
import { OrgAvatar } from "@/components/OrgAvatar.ts";
import type { UiChild } from "@/components/ui/types.ts";
import type { ColorScheme } from "@/lib/colorScheme.ts";
import { AppRoute } from "@/routes/routes.ts";

export type OrgPage = {
  readonly section: string;
  readonly matches: ReadonlyArray<string>;
  readonly label: string;
  readonly icon: IconRenderer;
  readonly href: (orgSlug: string) => string;
};

export const orgPages: ReadonlyArray<OrgPage> = [
  {
    section: "events",
    matches: ["events", "OrgEvents"],
    label: "All events",
    icon: IconCalendarEvent,
    href: (orgSlug) => AppRoute.OrgEvents.href({ params: { orgSlug } }),
  },
  {
    section: "members",
    matches: ["members", "OrgMembers"],
    label: "Members",
    icon: IconUserShield,
    href: (orgSlug) => AppRoute.OrgMembers.href({ params: { orgSlug } }),
  },
  {
    section: "library",
    matches: ["library", "OrgLibrary"],
    label: "Library",
    icon: IconBooks,
    href: (orgSlug) => AppRoute.OrgLibrary.href({ params: { orgSlug } }),
  },
  {
    section: "settings",
    matches: ["settings", "OrgSettings"],
    label: "Settings",
    icon: IconSettings,
    href: (orgSlug) => AppRoute.OrgSettings.href({ params: { orgSlug } }),
  },
];

const colorSchemeOptions: ReadonlyArray<{ readonly value: ColorScheme; readonly label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

export const parseThemeMenuItem = (value: string): ColorScheme | undefined => {
  switch (value) {
    case "theme:system":
      return "system";
    case "theme:light":
      return "light";
    case "theme:dark":
      return "dark";
    default:
      return undefined;
  }
};

export type OrgOption = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly avatar_url: string | null;
};

export const renderOrgMenu = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly side?: "top" | "bottom" | undefined;
    readonly organizationId: string;
    readonly organizations: ReadonlyArray<OrgOption>;
    readonly invitations: ReceivedInvitations;
    readonly acceptingInvitation: boolean;
    readonly onOpenChange: (open: boolean) => M;
    readonly onPick: (value: string) => M;
    readonly trigger: ReturnType<typeof h.button.attr>;
    readonly triggerChildren: ReadonlyArray<UiChild<M>>;
  },
) => {
  const items = [
    ...opts.organizations.map((o) => ({ value: `org:${o.id}`, label: o.name })),
    ...opts.invitations.map((invitation) => ({
      value: `invite:${invitation.id}`,
      label: invitation.organization.name,
      disabled: opts.acceptingInvitation,
    })),
    { value: "new-organization", label: "New organization" },
  ];

  return Menu(h, {
    key: opts.key,
    props: {
      open: opts.open,
      align: "start",
      side: opts.side,
      sideOffset: 8,
      items,
    },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Picked: ({ value }) => opts.onPick(value),
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) =>
      h.div.style({ display: "contents" }).children(
        menu.trigger({ element: opts.trigger }).children(...opts.triggerChildren),
        menu
          .positioner(
            h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
          )
          ?.children(
            menu.popup(h.div.attr("data-slot", "menu-content")).children(
              menu.group({ element: h.div, group: "organizations" }).children(
                menu
                  .groupLabel({ element: h.div.attr("data-slot", "menu-group-label"), group: "organizations" })
                  .children("Organizations"),
                ...opts.organizations.map((o) =>
                  menu
                    .linkItem({
                      element: h.a
                        .attr("data-slot", "menu-item")
                        .attr("href", AppRoute.OrgEvents.href({ params: { orgSlug: o.slug } }))
                        .class("no-underline"),
                      value: `org:${o.id}`,
                      closeOnClick: true,
                    })
                    .children(
                      OrgAvatar(h, { name: o.name, avatarUrl: o.avatar_url, class: "size-5 rounded-md text-[11px]" }),
                      h.span.class("truncate").children(o.name),
                      o.id === opts.organizationId ? IconCheck(h, { class: "ms-auto" }) : null,
                    ),
                ),
              ),
              menu.separator(h.div.attr("data-slot", "menu-separator")),
              opts.invitations.length > 0
                ? menu.group({ element: h.div, group: "invitations" }).children(
                    menu
                      .groupLabel({ element: h.div.attr("data-slot", "menu-group-label"), group: "invitations" })
                      .children("Invitations"),
                    ...opts.invitations.map((invitation) =>
                      menu
                        .item({
                          element: h.div.attr("data-slot", "menu-item"),
                          value: `invite:${invitation.id}`,
                        })
                        .children(
                          OrgAvatar(h, {
                            name: invitation.organization.name,
                            avatarUrl: invitation.organization.avatar_url,
                            class: "size-6 rounded-md text-[11px]",
                          }),
                          h.span
                            .class("flex min-w-0 flex-col")
                            .children(
                              h.span.class("truncate").children(invitation.organization.name),
                              h.span
                                .class("text-xs wrap-anywhere text-muted-foreground")
                                .children(invitedBy(invitation)),
                            ),
                          h.span.class("ms-auto font-medium").children("Join"),
                        ),
                    ),
                  )
                : null,
              opts.invitations.length > 0 ? menu.separator(h.div.attr("data-slot", "menu-separator")) : null,
              menu
                .linkItem({
                  element: h.a
                    .attr("data-slot", "menu-item")
                    .attr("href", AppRoute.Onboarding.href())
                    .class("no-underline"),
                  value: "new-organization",
                  closeOnClick: true,
                })
                .children(
                  h.span.attr("data-slot", "menu-item-icon").children(IconPlus(h, { size: 15 })),
                  "New organization",
                ),
            ),
          ),
      ),
  });
};

export const renderAccountMenu = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly open: boolean;
    readonly session: SessionUser;
    readonly scheme: ColorScheme;
    readonly onOpenChange: (open: boolean) => M;
    readonly onPick: (value: string) => M;
  },
) => {
  const name = opts.session.name || opts.session.email;

  const items = [
    ...colorSchemeOptions.map((option) => ({
      value: `theme:${option.value}`,
      label: option.label,
      checked: option.value === opts.scheme,
    })),
    { value: "sign-out", label: "Sign out" },
  ];

  let trigger = h.button
    .attr("data-slot", "menu-trigger")
    .attr("data-variant", "ghost")
    .class("h-9 w-full justify-start gap-2.5 rounded-lg px-2 font-normal hover:bg-foreground/[0.05]");

  if (opts.open) {
    trigger = trigger.attr("data-open", "");
  }

  return Menu(h, {
    key: opts.key,
    props: {
      open: opts.open,
      align: "start",
      side: "top",
      sideOffset: 8,
      items,
    },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Picked: ({ value }) => opts.onPick(value),
      Highlighted: () => undefined,
      RequestedQuery: () => undefined,
      Settled: () => undefined,
    },
    view: (menu) =>
      h.div.style({ display: "contents" }).children(
        menu
          .trigger({ element: trigger })
          .children(
            h.span
              .attr("aria-hidden", "true")
              .class(
                "grid size-6 shrink-0 place-items-center rounded-full bg-card text-xs font-medium ring-1 ring-foreground/[0.08]",
              )
              .children(name.charAt(0).toUpperCase()),
            h.span.class("truncate").children(name),
          ),
        menu
          .positioner(
            h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
          )
          ?.children(
            menu.popup(h.div.attr("data-slot", "menu-content")).children(
              menu.group({ element: h.div, group: "account" }).children(
                menu
                  .groupLabel({
                    element: h.div.attr("data-slot", "menu-group-label").class("wrap-anywhere"),
                    group: "account",
                  })
                  .children(opts.session.email),
              ),
              menu.separator(h.div.attr("data-slot", "menu-separator")),
              menu.group({ element: h.div, group: "theme" }).children(
                menu
                  .groupLabel({ element: h.div.attr("data-slot", "menu-group-label"), group: "theme" })
                  .children("Theme"),
                menu.radioGroup(h.div).children(
                  ...colorSchemeOptions.map((option) =>
                    menu
                      .radioItem({
                        element: h.div.attr("data-slot", "menu-radio-item"),
                        value: `theme:${option.value}`,
                      })
                      .children(
                        menu
                          .radioItemIndicator({
                            element: h.span.attr("data-slot", "menu-item-indicator"),
                            value: `theme:${option.value}`,
                          })
                          ?.children(IconCheck(h, { size: 14 })),
                        option.label,
                      ),
                  ),
                ),
              ),
              menu.separator(h.div.attr("data-slot", "menu-separator")),
              menu
                .item({ element: h.div.attr("data-slot", "menu-item"), value: "sign-out" })
                .children(h.span.attr("data-slot", "menu-item-icon").children(IconLogout(h, { size: 15 })), "Sign out"),
            ),
          ),
      ),
  });
};
