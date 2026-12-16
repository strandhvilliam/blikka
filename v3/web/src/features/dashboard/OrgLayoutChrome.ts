import { Drawer, NavigationLinks } from "effect/ui/kit";
import type { Competition } from "@/api/competitions.ts";
import type { ReceivedInvitations } from "@/api/invitations.ts";
import { IconArrowRight, IconChevronDown, IconMenu2, IconPlus, IconSelector } from "@/components/icons.ts";
import { BlikkaMark } from "@/components/Wordmark.ts";
import { AppRoute } from "@/routes/routes.ts";
import { EventLinks } from "./EventLinks.ts";
import { EventJumpPicker, EventNav, EventPicker, breadcrumbTrigger } from "./EventNav.ts";
import { OrganizationLayoutDef, OrgLayoutMessage, type OrgLayoutModel } from "./OrganizationLayout.def.ts";
import { Monogram, type OrgOption, orgPages, renderAccountMenu, renderOrgMenu } from "./OrgLayoutMenus.ts";

export type OrgChromeState = {
  readonly model: OrgLayoutModel;
  readonly organizations: ReadonlyArray<OrgOption>;
  readonly competition: Competition | undefined;
  readonly invitations: ReceivedInvitations;
  readonly orgName: string;
  readonly inEvent: boolean;
  readonly canWrite: boolean;
  readonly lastEvent: Competition | undefined;
};

const renderOrgNav = OrganizationLayoutDef.fragment((h, scope: "aside" | "drawer", inEvent: boolean) => {
  const { organizationId, activeSection } = h.props;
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
});

export const OrgSidebarFragment = OrganizationLayoutDef.fragment(
  (h, scope: "aside" | "drawer", state: OrgChromeState) => {
    const { organizationId, activeSection, session } = h.props;
    const { model, organizations, competition, invitations, orgName, inEvent, canWrite, lastEvent } = state;
    const scheme = h.reads.colorScheme;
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
          renderOrgNav(h, scope, inEvent),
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
  },
);

export const OrgMobileHeaderFragment = OrganizationLayoutDef.fragment((h, state: OrgChromeState) => {
  const { organizationId, activeSection } = h.props;
  const { model, organizations, competition, invitations, orgName } = state;

  let breadcrumbOrgTrigger = h.button
    .attr("data-slot", "menu-trigger")
    .attr("data-variant", "ghost")
    .attr("aria-label", `${orgName}, switch organization${invitations.length ? ", you have invitations" : ""}`)
    .class(`${breadcrumbTrigger} relative`);

  if (model.breadcrumbOrgMenuOpen) {
    breadcrumbOrgTrigger = breadcrumbOrgTrigger.attr("data-open", "");
  }

  return h.header.class("flex h-12 shrink-0 items-center gap-1 border-b border-frame-edge px-2 md:hidden").children(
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
                drawer.backdrop(h.div.attr("data-slot", "drawer-backdrop").class("fixed inset-0 z-50 bg-black/30")),
                drawer
                  .viewport(h.div.class("fixed inset-0 z-50 flex items-stretch justify-start"))
                  .children(
                    drawer
                      .popup(
                        h.div
                          .attr("data-slot", "drawer-content")
                          .attr("data-side", "left")
                          .class("floating-panel h-full max-h-none w-72 max-w-[85vw] gap-0 rounded-none border-0 p-0"),
                      )
                      .children(
                        drawer.title(h.h2.attr("data-slot", "drawer-title").class("sr-only")).children("Menu"),
                        h.div
                          .class("flex h-full flex-col gap-3.5 p-3.5")
                          .children(...OrgSidebarFragment(h, "drawer", state)),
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
                h.span.class(`truncate ${competition ? "text-muted-foreground max-sm:hidden" : ""}`).children(orgName),
                IconSelector(h, { class: "shrink-0 text-muted-foreground" }),
                invitations.length
                  ? h.span.attr("aria-hidden", "true").class("absolute start-1 top-1 size-2 rounded-full bg-primary")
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
  );
});
