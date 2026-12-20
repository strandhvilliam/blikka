import * as Layer from "effect/Layer";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import { type Competition, CompetitionsLayer } from "@/api/competitions.ts";
import { AcceptInvitation, InvitationsLayer } from "@/api/invitations.ts";
import { SignOutCommand } from "@/api/session.ts";
import { toastError } from "@/components/ui/toast.ts";
import { ColorSchemeMessage, ColorSchemeShared } from "@/lib/colorScheme.ts";
import { byStatus } from "@/lib/competitionStatus.ts";
import { AppNavigation } from "@/routes/routes.ts";
import { OrganizationLayoutDef, OrgLayoutMessage, SyncLastEventCommand } from "./OrganizationLayout.def.ts";
import { OrgMobileHeaderFragment, OrgSidebarFragment } from "./OrgLayoutChrome.ts";
import { parseThemeMenuItem } from "./OrgLayoutMenus.ts";

export const OrganizationLayoutInner = OrganizationLayoutDef.make({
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
      SyncLastEventCommand.make({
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
        const invitations = AsyncResult.isSuccess($.queries.invitations) ? $.queries.invitations.value : [];
        const invitedOrgSlug = invitations.find((inv) => inv.id === id)?.organization.slug;

        return closed.evolve({ acceptingInvitation: true }).run(
          AcceptInvitation.make({ id }).pipe(
            Command.match({
              onSuccess: () =>
                invitedOrgSlug
                  ? OrgLayoutMessage.AcceptedInvitation({ orgSlug: invitedOrgSlug })
                  : OrgLayoutMessage.FailedAcceptInvitation(),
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
        return $.send(ColorSchemeShared, ColorSchemeMessage.SetScheme({ scheme }));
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
    AcceptedInvitation: ($, { orgSlug }) =>
      $.evolve({ acceptingInvitation: false, menuOpen: false }).run(
        AppNavigation.OrgEvents.push({ params: { orgSlug } }).pipe(Command.asNoop),
      ),
    FailedAcceptInvitation: ($) =>
      $.evolve({ acceptingInvitation: false }).run(toastError("That invitation is no longer open.")),
    SignedOut: ($) => $.run(AppNavigation.Login.replace().pipe(Command.asNoop)),
    SyncedLastEvent: ($, { lastEventId }) => (lastEventId !== null ? $.evolve({ lastEventId }) : $.model),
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
    const { organizationId, competitionId } = h.props;
    const organizations = AsyncResult.isSuccess(h.queries.organizations) ? h.queries.organizations.value : [];
    const organization = AsyncResult.isSuccess(h.queries.organization) ? h.queries.organization.value : undefined;
    const competitionsLoaded = AsyncResult.isSuccess(h.queries.competitions);
    const competitions = competitionsLoaded ? h.queries.competitions.value : [];

    const competition: Competition | undefined = competitionId
      ? AsyncResult.isSuccess(h.queries.competition)
        ? h.queries.competition.value
        : competitions.find((c) => c.id === competitionId)
      : undefined;

    const invitations = AsyncResult.isSuccess(h.queries.invitations) ? h.queries.invitations.value : [];
    const orgMatch = organization ?? organizations.find((o) => o.id === organizationId);
    const orgName = orgMatch?.name ?? "";
    const orgAvatarUrl = orgMatch?.avatar_url ?? null;
    const inEvent = Boolean(competitionId);
    const canWrite = organization !== undefined && organization.permissions.includes("competitions:write");
    const lastEvent = model.lastEventId ? competitions.find((c) => c.id === model.lastEventId) : undefined;
    const sidebarEvent = competition ?? lastEvent ?? byStatus(competitions)[0];

    const chromeState = {
      model,
      organizations,
      competition,
      sidebarEvent,
      competitionsLoaded,
      invitations,
      orgName,
      orgAvatarUrl,
      inEvent,
      canWrite,
    };

    const isSplitSheet = h.props.activeSection === "EventContactSheets" || h.props.activeSection === "EventParticipant";

    return h.div
      .class("grain-sidebar flex h-svh overflow-hidden text-sm")
      .children(
        h.aside
          .class("flex w-64 shrink-0 flex-col gap-3.5 p-3.5 pe-2 max-md:hidden")
          .children(...OrgSidebarFragment(h, "aside", chromeState)),
        h.div
          .class(
            isSplitSheet
              ? "flex min-w-0 flex-1 flex-col max-lg:bg-sheet md:m-2.5 md:ms-1.5 max-lg:md:overflow-hidden max-lg:md:rounded-2xl max-lg:md:shadow-(--dashboard-sheet-shadow) max-lg:md:[corner-shape:squircle]"
              : "flex min-w-0 flex-1 flex-col bg-sheet md:m-2.5 md:ms-1.5 md:overflow-hidden md:rounded-2xl md:shadow-(--dashboard-sheet-shadow) md:[corner-shape:squircle]",
          )
          .children(
            OrgMobileHeaderFragment(h, chromeState),
            h.div
              .class(
                isSplitSheet
                  ? "min-w-0 flex-1 overflow-y-auto lg:min-h-0 lg:overflow-visible"
                  : "min-w-0 flex-1 overflow-y-auto",
              )
              .children(h.slots.content),
          ),
      );
  },
});

export const OrganizationLayout = OrganizationLayoutInner.pipe(
  Component.provide(Layer.mergeAll(CompetitionsLayer, InvitationsLayer)),
);
