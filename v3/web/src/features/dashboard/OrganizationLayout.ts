import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import { Drawer, Menu, NavigationLinks } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { type Competition, CompetitionQuery, CompetitionsQuery } from "@/api/competitions.ts";
import { AcceptInvitation, type ReceivedInvitations, ReceivedInvitationsQuery, invitedBy } from "@/api/invitations.ts";
import { OrganizationQuery, OrganizationsQuery } from "@/api/organizations.ts";
import { type SessionUser, SignOutCommand } from "@/api/session.ts";
import {
  IconArrowRight,
  IconCalendarEvent,
  IconCheck,
  IconChevronDown,
  IconMenu2,
  IconPlus,
  type IconRenderer,
  IconSelector,
  IconSettings,
  IconUserShield,
} from "@/components/icons.ts";
import { toastError } from "@/components/ui/toast.ts";
import type { UiChild } from "@/components/ui/types.ts";
import { BlikkaMark } from "@/components/Wordmark.ts";
import { ColorScheme, ColorSchemeShared, persistColorScheme, readColorScheme } from "@/lib/colorScheme.ts";
import { store, stored } from "@/lib/storage.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { EventLinks } from "./EventLinks.ts";
import { EventJumpPicker, EventNav, EventPicker, breadcrumbTrigger } from "./EventNav.ts";

type OrgPage = {
  readonly section: string;
  readonly matches: ReadonlyArray<string>;
  readonly label: string;
  readonly icon: IconRenderer;
  readonly href: (organizationId: string) => string;
};

const orgPages: ReadonlyArray<OrgPage> = [
  {
    section: "events",
    matches: ["events", "OrgEvents"],
    label: "All events",
    icon: IconCalendarEvent,
    href: (organizationId) => AppRoute.OrgEvents.href({ params: { organizationId } }),
  },
  {
    section: "members",
    matches: ["members", "OrgMembers"],
    label: "Members",
    icon: IconUserShield,
    href: (organizationId) => AppRoute.OrgMembers.href({ params: { organizationId } }),
  },
  {
    section: "settings",
    matches: ["settings", "OrgSettings"],
    label: "Settings",
    icon: IconSettings,
    href: (organizationId) => AppRoute.OrgSettings.href({ params: { organizationId } }),
  },
];

const colorSchemeOptions: ReadonlyArray<{ readonly value: ColorScheme; readonly label: string }> = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

const parseThemeMenuItem = (value: string): ColorScheme | undefined => {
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

const lastEventKey = (organizationId: string) => `blikka:last-event:${organizationId}`;

const OrgLayoutMessage = UiSchema.TaggedEnum({
  SetMenuOpen: { open: Schema.Boolean },
  SetOrgMenuOpen: { target: Schema.Literals(["aside", "drawer", "breadcrumb"]), open: Schema.Boolean },
  SetAccountMenuOpen: { target: Schema.Literals(["aside", "drawer"]), open: Schema.Boolean },
  PickedOrgMenuItem: { value: Schema.String },
  PickedAccountMenuItem: { value: Schema.String },
  AcceptedInvitation: { organizationId: Schema.String },
  FailedAcceptInvitation: {},
  SignedOut: {},
  SyncedClientState: {
    lastEventId: Schema.NullOr(Schema.String),
    scheme: ColorScheme,
  },
  SyncedLastEvent: { lastEventId: Schema.NullOr(Schema.String) },
  ChangedProps: {
    organizationId: Schema.String,
    competitionId: Schema.optional(Schema.String),
  },
});

const SyncClientStateCommand = Command.make(
  "dashboard/SyncClientState",
  {
    args: {
      organizationId: Schema.String,
      competitionId: Schema.optional(Schema.String),
    },
  },
  ({ organizationId, competitionId }) =>
    Effect.sync(() => {
      if (competitionId) {
        store("session", lastEventKey(organizationId), competitionId);
      }

      const lastEventId = competitionId ?? stored("session", lastEventKey(organizationId));

      return OrgLayoutMessage.SyncedClientState({
        lastEventId,
        scheme: readColorScheme(),
      });
    }),
);

const SyncLastEventCommand = Command.make(
  "dashboard/SyncLastEvent",
  {
    args: {
      organizationId: Schema.String,
      competitionId: Schema.optional(Schema.String),
    },
  },
  ({ organizationId, competitionId }) =>
    Effect.sync(() => {
      if (competitionId) {
        store("session", lastEventKey(organizationId), competitionId);
      }

      const lastEventId = competitionId ?? stored("session", lastEventKey(organizationId));

      return OrgLayoutMessage.SyncedLastEvent({ lastEventId });
    }),
);

const PersistColorSchemeCommand = Command.make(
  "dashboard/PersistColorScheme",
  { args: { scheme: ColorScheme } },
  ({ scheme }) =>
    Effect.sync(() => {
      persistColorScheme(scheme);

      return Component.noop;
    }),
);

const Monogram = <M>(h: Html.H<M>, name: string, className = "size-6 text-xs") =>
  h.span
    .attr("aria-hidden", "true")
    .class(
      `grid shrink-0 place-items-center rounded-md bg-foreground/[0.08] font-semibold text-foreground ${className}`,
    )
    .children(name.trim().charAt(0).toUpperCase());

type OrgOption = {
  readonly id: string;
  readonly name: string;
};

const renderOrgMenu = <M>(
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
                        .attr("href", AppRoute.OrgEvents.href({ params: { organizationId: o.id } }))
                        .class("no-underline"),
                      value: `org:${o.id}`,
                      closeOnClick: true,
                    })
                    .children(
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
                .children(IconPlus(h), "New organization"),
            ),
          ),
      ),
  });
};

const renderAccountMenu = <M>(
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
              menu.item({ element: h.div.attr("data-slot", "menu-item"), value: "sign-out" }).children("Sign out"),
            ),
          ),
      ),
  });
};

export const OrganizationLayout = Html.component({
  name: "OrganizationLayout",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.optional(Schema.String),
    activeSection: Schema.String,
    session: trustedJson<SessionUser>(),
  }),
  slots: ["content"],
  reads: {
    colorScheme: ColorSchemeShared,
  },
  queries: {
    organizations: {
      query: OrganizationsQuery,
      args: () => ({}),
    },
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competitions: {
      query: CompetitionsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => (props.competitionId ? { id: props.competitionId } : undefined),
    },
    invitations: {
      query: ReceivedInvitationsQuery,
      args: () => ({}),
    },
  },
  model: Schema.Struct({
    menuOpen: Schema.Boolean,
    asideOrgMenuOpen: Schema.Boolean,
    drawerOrgMenuOpen: Schema.Boolean,
    breadcrumbOrgMenuOpen: Schema.Boolean,
    asideAccountMenuOpen: Schema.Boolean,
    drawerAccountMenuOpen: Schema.Boolean,
    acceptingInvitation: Schema.Boolean,
    lastEventId: Schema.NullOr(Schema.String),
  }),
  message: OrgLayoutMessage,
}).make({
  init: ($) =>
    $.set({
      menuOpen: false,
      asideOrgMenuOpen: false,
      drawerOrgMenuOpen: false,
      breadcrumbOrgMenuOpen: false,
      asideAccountMenuOpen: false,
      drawerAccountMenuOpen: false,
      acceptingInvitation: false,
      lastEventId: $.props.competitionId ?? null,
    }).run(
      SyncClientStateCommand.make({
        organizationId: $.props.organizationId,
        competitionId: $.props.competitionId,
      }),
    ),
  onPropsChange: (props, previous) => {
    if (
      props.organizationId !== previous.organizationId ||
      props.competitionId !== previous.competitionId ||
      props.activeSection !== previous.activeSection
    ) {
      return OrgLayoutMessage.ChangedProps({
        organizationId: props.organizationId,
        competitionId: props.competitionId,
      });
    }

    return undefined;
  },
  update: {
    SetMenuOpen: ($, { open }) => $.evolve({ menuOpen: open }),
    SetOrgMenuOpen: ($, { target, open }) => {
      if (target === "aside") {
        return $.evolve({ asideOrgMenuOpen: open });
      }

      if (target === "drawer") {
        return $.evolve({ drawerOrgMenuOpen: open });
      }

      return $.evolve({ breadcrumbOrgMenuOpen: open });
    },
    SetAccountMenuOpen: ($, { target, open }) =>
      target === "aside" ? $.evolve({ asideAccountMenuOpen: open }) : $.evolve({ drawerAccountMenuOpen: open }),
    PickedOrgMenuItem: ($, { value }) => {
      const closed = $.evolve({
        asideOrgMenuOpen: false,
        drawerOrgMenuOpen: false,
        breadcrumbOrgMenuOpen: false,
      });

      if (value.startsWith("invite:")) {
        const id = value.slice("invite:".length);

        return closed.evolve({ acceptingInvitation: true }).run(
          AcceptInvitation.make({ id }).pipe(
            Command.match({
              onSuccess: (result) => OrgLayoutMessage.AcceptedInvitation({ organizationId: result.organization_id }),
              onFailure: () => OrgLayoutMessage.FailedAcceptInvitation(),
            }),
          ),
        );
      }

      return closed.evolve({ menuOpen: false });
    },
    PickedAccountMenuItem: ($, { value }) => {
      const scheme = parseThemeMenuItem(value);

      if (scheme !== undefined) {
        return $.run(ColorSchemeShared.set(scheme), PersistColorSchemeCommand.make({ scheme }));
      }

      if (value === "sign-out") {
        return $.evolve({
          asideAccountMenuOpen: false,
          drawerAccountMenuOpen: false,
          menuOpen: false,
        }).run(SignOutCommand.make({}).pipe(Command.map(() => OrgLayoutMessage.SignedOut())));
      }

      return $.model;
    },
    AcceptedInvitation: ($, { organizationId }) =>
      $.evolve({ acceptingInvitation: false, menuOpen: false }).run(
        AppNavigation.OrgEvents.push({ params: { organizationId } }).pipe(Command.asNoop),
      ),
    FailedAcceptInvitation: ($) =>
      $.evolve({ acceptingInvitation: false }).run(toastError("That invitation is no longer open.")),
    SignedOut: ($) => $.run(AppNavigation.Login.replace().pipe(Command.asNoop)),
    SyncedClientState: ($, { lastEventId, scheme }) => $.evolve({ lastEventId }).run(ColorSchemeShared.set(scheme)),
    SyncedLastEvent: ($, { lastEventId }) => $.evolve({ lastEventId }),
    ChangedProps: ($, { organizationId, competitionId }) =>
      $.evolve({
        menuOpen: false,
        asideOrgMenuOpen: false,
        drawerOrgMenuOpen: false,
        breadcrumbOrgMenuOpen: false,
        asideAccountMenuOpen: false,
        drawerAccountMenuOpen: false,
        lastEventId: competitionId ?? $.model.lastEventId,
      }).run(SyncLastEventCommand.make({ organizationId, competitionId })),
  },
  view: (h, model) => {
    const { organizationId, competitionId, activeSection, session } = h.props;
    const organizations = AsyncResult.isSuccess(h.queries.organizations) ? h.queries.organizations.value : [];
    const organization = AsyncResult.isSuccess(h.queries.organization) ? h.queries.organization.value : undefined;
    const competitions = AsyncResult.isSuccess(h.queries.competitions) ? h.queries.competitions.value : [];

    const competition: Competition | undefined =
      competitionId && AsyncResult.isSuccess(h.queries.competition) ? h.queries.competition.value : undefined;

    const invitations = AsyncResult.isSuccess(h.queries.invitations) ? h.queries.invitations.value : [];

    const orgName = organization?.name ?? organizations.find((o) => o.id === organizationId)?.name ?? "";

    const inEvent = Boolean(competitionId);

    const canWrite = organization !== undefined && organization.permissions.includes("competitions:write");
    const lastEvent = model.lastEventId ? competitions.find((c) => c.id === model.lastEventId) : undefined;
    const scheme = h.reads.colorScheme;

    const renderOrgNav = (scope: "aside" | "drawer") => {
      const closeDrawer = scope === "drawer" ? OrgLayoutMessage.SetMenuOpen({ open: false }) : undefined;

      return NavigationLinks(h, {
        key: `${scope}-org-nav`,
        props: { orientation: "vertical" },
        view: (nav) =>
          nav.root(h.nav.attr("aria-label", "Organization")).children(
            nav.list(h.ul.class("flex flex-col gap-0.5")).children(
              ...orgPages.map((page) => {
                const current = !inEvent && page.matches.includes(activeSection);

                let linkEl = h.a
                  .class(
                    "flex h-7 w-full items-center gap-2 rounded-lg px-2.5 text-xs font-normal text-muted-foreground no-underline transition-all [&_svg]:size-3.5 [&_svg]:shrink-0 hover:bg-foreground/[0.05] hover:text-foreground data-current:bg-card data-current:font-medium data-current:text-foreground data-current:shadow-[0_1px_2px_rgb(0_0_0/0.06)] data-current:ring-1 data-current:ring-foreground/[0.07] data-current:ring-inset",
                  )
                  .attr("href", page.href(organizationId));

                if (closeDrawer !== undefined) {
                  linkEl = linkEl.on("click", closeDrawer);
                }

                let bound = nav.link({ element: linkEl, active: current });

                if (current) {
                  bound = bound.attr("data-current", "");
                }

                return nav.item(h.li.key(page.section)).children(bound.children(page.icon(h), page.label));
              }),
            ),
          ),
      });
    };

    const renderSidebar = (scope: "aside" | "drawer") => {
      const closeDrawer = scope === "drawer" ? OrgLayoutMessage.SetMenuOpen({ open: false }) : undefined;
      const orgMenuOpen = scope === "aside" ? model.asideOrgMenuOpen : model.drawerOrgMenuOpen;
      const accountMenuOpen = scope === "aside" ? model.asideAccountMenuOpen : model.drawerAccountMenuOpen;

      let brandLink = h.a
        .attr("href", AppRoute.OrgEvents.href({ params: { organizationId } }))
        .attr("aria-label", "Blikka")
        .class("text-foreground no-underline");

      if (closeDrawer !== undefined) {
        brandLink = brandLink.on("click", closeDrawer);
      }

      let orgTrigger = h.button
        .attr("data-slot", "menu-trigger")
        .attr("data-variant", "ghost")
        .attr("aria-label", `${orgName}, switch organization${invitations.length ? ", you have invitations" : ""}`)
        .class(
          "relative h-8 w-full justify-start gap-2 rounded-lg px-2 text-xs font-medium text-foreground hover:bg-foreground/[0.06] data-open:bg-foreground/[0.06]",
        );

      if (orgMenuOpen) {
        orgTrigger = orgTrigger.attr("data-open", "");
      }

      const renderNoEventHint = () => {
        let actionLink = null;

        if (lastEvent) {
          let link = h.a
            .attr("href", AppRoute.EventOverview.href({ params: { organizationId, competitionId: lastEvent.id } }))
            .class(
              "group inline-flex w-fit max-w-full items-center gap-1.5 text-xs font-medium text-foreground no-underline hover:underline",
            );

          if (closeDrawer !== undefined) {
            link = link.on("click", closeDrawer);
          }

          actionLink = link.children(
            h.span.class("truncate").children(`Continue ${lastEvent.name}`),
            IconArrowRight(h, {
              size: 13,
              class: "shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5",
            }),
          );
        } else if (canWrite) {
          let link = h.a
            .attr("href", AppRoute.EventNew.href({ params: { organizationId } }))
            .class(
              "inline-flex w-fit items-center gap-1.5 text-xs font-medium text-foreground no-underline hover:underline",
            );

          if (closeDrawer !== undefined) {
            link = link.on("click", closeDrawer);
          }

          actionLink = link.children(IconPlus(h, { size: 13, class: "shrink-0 text-muted-foreground" }), "New event");
        }

        return h.div
          .class("flex flex-col gap-2.5 px-2 pt-0.5")
          .children(
            h.p
              .class("text-xs leading-relaxed text-muted-foreground")
              .children("Pick an event to manage its participants, topics and judging."),
            actionLink,
          );
      };

      return [
        h.div
          .class("flex h-7 items-center justify-between gap-2 px-1.5")
          .children(
            brandLink.children(BlikkaMark(h, { class: "h-4 shrink-0", label: "Blikka" })),
            competition ? EventLinks(h, { key: `${scope}-event-links`, props: { competition } }) : null,
          ),
        competition
          ? EventPicker(h, {
              key: `${scope}-event-picker`,
              props: { competition, activeSection, variant: "well" },
              onEmit: {
                Picked: () => closeDrawer,
              },
            })
          : EventJumpPicker(h, {
              key: `${scope}-event-jump-picker`,
              props: { organizationId },
              onEmit: {
                Picked: () => closeDrawer,
              },
            }),
        competition
          ? h.div
              .class("-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 py-0.5")
              .children(EventNav(h, { key: `${scope}-event-nav`, competition, activeSection, onNavigate: closeDrawer }))
          : renderNoEventHint(),
        h.div.class("mt-auto flex flex-col gap-2.5 border-t border-dashed border-foreground/12 pt-3").children(
          h.div.class("flex flex-col gap-1").children(
            renderOrgMenu(h, {
              key: `${scope}-org-menu`,
              open: orgMenuOpen,
              side: "top",
              organizationId,
              organizations,
              invitations,
              acceptingInvitation: model.acceptingInvitation,
              onOpenChange: (open) => OrgLayoutMessage.SetOrgMenuOpen({ target: scope, open }),
              onPick: (value) => OrgLayoutMessage.PickedOrgMenuItem({ value }),
              trigger: orgTrigger,
              triggerChildren: [
                Monogram(h, orgName, "size-5 text-[11px]"),
                h.span.class("min-w-0 flex-1 truncate text-start").children(orgName),
                IconChevronDown(h, { size: 14, class: "shrink-0 text-muted-foreground" }),
                invitations.length
                  ? h.span.attr("aria-hidden", "true").class("absolute start-1 top-1 size-1.5 rounded-full bg-primary")
                  : null,
              ],
            }),
            renderOrgNav(scope),
          ),
          h.div.class("border-t border-dashed border-foreground/12 pt-2.5").children(
            renderAccountMenu(h, {
              key: `${scope}-account-menu`,
              open: accountMenuOpen,
              session,
              scheme,
              onOpenChange: (open) => OrgLayoutMessage.SetAccountMenuOpen({ target: scope, open }),
              onPick: (value) => OrgLayoutMessage.PickedAccountMenuItem({ value }),
            }),
          ),
        ),
      ];
    };

    let breadcrumbOrgTrigger = h.button
      .attr("data-slot", "menu-trigger")
      .attr("data-variant", "ghost")
      .attr("aria-label", `${orgName}, switch organization${invitations.length ? ", you have invitations" : ""}`)
      .class(`${breadcrumbTrigger} relative`);

    if (model.breadcrumbOrgMenuOpen) {
      breadcrumbOrgTrigger = breadcrumbOrgTrigger.attr("data-open", "");
    }

    return h.div.class("flex h-svh overflow-hidden bg-background text-sm").children(
      h.aside
        .class(
          "floating-panel m-3 me-0 flex w-64 shrink-0 flex-col gap-3.5 rounded-2xl p-3.5 [corner-shape:squircle] max-md:hidden",
        )
        .children(...renderSidebar("aside")),
      h.div.class("flex min-w-0 flex-1 flex-col").children(
        h.header.class("flex h-12 shrink-0 items-center gap-1 border-b border-frame-edge px-2 md:hidden").children(
          Drawer(h, {
            key: "mobile-nav-drawer",
            props: {
              open: model.menuOpen,
              swipeDirection: "left",
            },
            onEmit: {
              RequestedOpen: () => OrgLayoutMessage.SetMenuOpen({ open: true }),
              RequestedClose: () => OrgLayoutMessage.SetMenuOpen({ open: false }),
              Settled: () => undefined,
              Snapped: () => undefined,
            },
            view: (drawer) =>
              h.div
                .style({ display: "contents" })
                .children(
                  drawer
                    .trigger(
                      h.button
                        .attr("data-slot", "drawer-trigger")
                        .attr("data-variant", "ghost")
                        .attr("aria-label", "Menu")
                        .class("size-9 shrink-0 p-0"),
                    )
                    .children(IconMenu2(h)),
                  drawer
                    .portal(h.div)
                    ?.children(
                      drawer.backdrop(
                        h.div.attr("data-slot", "drawer-backdrop").class("fixed inset-0 z-50 bg-black/30"),
                      ),
                      drawer
                        .viewport(h.div.class("fixed inset-0 z-50 flex items-stretch justify-start"))
                        .children(
                          drawer
                            .popup(
                              h.div
                                .attr("data-slot", "drawer-content")
                                .attr("data-side", "left")
                                .class(
                                  "floating-panel h-full max-h-none w-72 max-w-[85vw] gap-0 rounded-none border-0 p-0",
                                ),
                            )
                            .children(
                              drawer.title(h.h2.attr("data-slot", "drawer-title").class("sr-only")).children("Menu"),
                              h.div.class("flex h-full flex-col gap-3.5 p-3.5").children(...renderSidebar("drawer")),
                            ),
                        ),
                    ),
                ),
          }),
          h.nav
            .attr("aria-label", "Breadcrumb")
            .class("min-w-0 flex-1")
            .children(
              h.ol.class("flex min-w-0 items-center gap-1 text-sm").children(
                h.li.class(`flex min-w-0 items-center ${competition ? "shrink-[2]" : ""}`).children(
                  renderOrgMenu(h, {
                    key: "breadcrumb-org-menu",
                    open: model.breadcrumbOrgMenuOpen,
                    organizationId,
                    organizations,
                    invitations,
                    acceptingInvitation: model.acceptingInvitation,
                    onOpenChange: (open) => OrgLayoutMessage.SetOrgMenuOpen({ target: "breadcrumb", open }),
                    onPick: (value) => OrgLayoutMessage.PickedOrgMenuItem({ value }),
                    trigger: breadcrumbOrgTrigger,
                    triggerChildren: [
                      Monogram(h, orgName),
                      h.span
                        .class(`truncate ${competition ? "text-muted-foreground max-sm:hidden" : ""}`)
                        .children(orgName),
                      IconSelector(h, { class: "shrink-0 text-muted-foreground" }),
                      invitations.length
                        ? h.span
                            .attr("aria-hidden", "true")
                            .class("absolute start-1 top-1 size-2 rounded-full bg-primary")
                        : null,
                    ],
                  }),
                ),
                competition ? h.li.attr("aria-hidden", "true").class("text-border").children("/") : null,
                competition
                  ? h.li.class("flex min-w-0 items-center").children(
                      EventPicker(h, {
                        key: "breadcrumb-event-picker",
                        props: { competition, activeSection, className: breadcrumbTrigger },
                        onEmit: {
                          Picked: () => undefined,
                        },
                      }),
                    )
                  : null,
              ),
            ),
          competition ? EventLinks(h, { key: "mobile-event-links", props: { competition, align: "end" } }) : null,
        ),
        h.div.class("min-w-0 flex-1 overflow-y-auto").children(h.slots.content),
      ),
    );
  },
});
