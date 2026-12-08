import {
  IconArrowRight,
  IconCalendarEvent,
  IconCheck,
  IconChevronDown,
  IconMenu2,
  IconPlus,
  IconSelector,
  IconSettings,
  IconUserShield,
} from "@tabler/icons-react";
import { skipToken, useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { usePreference } from "@ui-sdk/react/preferences";
import { toast } from "@ui-sdk/react/toast";
import { Link, Outlet, getRouteApi, useMatchRoute, useNavigate, useParams } from "@tanstack/react-router";
import {
  Menu,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIndicator,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "@ui-sdk/react/menu";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@ui-sdk/react/navigation-menu";
import { Drawer, DrawerBackdrop, DrawerContent, DrawerTitle, DrawerTrigger } from "@ui-sdk/react/drawer";
import { BlikkaMark } from "@/components/Wordmark.tsx";
import { type Competition, competitionQuery, competitionsQuery } from "@/api/competitions.ts";
import { acceptInvitationMutation, invitedBy, receivedInvitationsQuery } from "@/api/invitations.ts";
import { organizationsQuery } from "@/api/organizations.ts";
import { useSignOut } from "@/api/session.ts";
import { colorScheme } from "@/lib/colorScheme.ts";
import { EventLinks } from "./EventLinks.tsx";
import { EventJumpPicker, EventNav, EventPicker, breadcrumbTrigger } from "./EventNav.tsx";
import { store, stored } from "@/lib/storage.ts";
import { useBrowserValue } from "@/lib/useBrowserValue.ts";
import { useCan, useOrganization } from "@/api/useOrganization.ts";

const dashboardRoute = getRouteApi("/dashboard");

const orgPages = [
  { to: "/dashboard/$organizationId", label: "All events", icon: IconCalendarEvent },
  { to: "/dashboard/$organizationId/members", label: "Members", icon: IconUserShield },
  { to: "/dashboard/$organizationId/settings", label: "Org settings", icon: IconSettings },
] as const;

const lastEventKey = (organizationId: string) => `blikka:last-event:${organizationId}`;

export function OrganizationLayout() {
  const organization = useOrganization();
  const { competitionId } = useParams({ strict: false });

  const { data: competition } = useQuery(
    competitionId ? competitionQuery(competitionId) : { queryKey: ["competitions", "none"], queryFn: skipToken },
  );

  const event = competitionId ? competition : undefined;
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (competitionId) {
      store("session", lastEventKey(organization.id), competitionId);
    }
  }, [organization.id, competitionId]);

  const sidebar = <SidebarContent organizationId={organization.id} event={event} inEvent={!!competitionId} />;

  return (
    <div className="flex h-svh overflow-hidden bg-background text-sm">
      <aside className="floating-panel m-3 me-0 flex w-64 shrink-0 flex-col gap-3.5 rounded-2xl p-3.5 [corner-shape:squircle] max-md:hidden">
        {sidebar}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-1 border-b border-frame-edge px-2 md:hidden">
          <Drawer side="left" open={menuOpen} onOpenChange={setMenuOpen}>
            <DrawerTrigger data-variant="ghost" aria-label="Menu" className="size-9 shrink-0 p-0">
              <IconMenu2 aria-hidden />
            </DrawerTrigger>
            <DrawerBackdrop className="bg-black/30" />
            <DrawerContent
              className="floating-panel h-full max-h-none w-72 max-w-[85vw] gap-0 rounded-none border-0 p-0"
              onClick={(e) => e.target instanceof Element && e.target.closest("a") && setMenuOpen(false)}
            >
              <DrawerTitle className="sr-only">Menu</DrawerTitle>
              <div className="flex h-full flex-col gap-3.5 p-3.5">{sidebar}</div>
            </DrawerContent>
          </Drawer>
          <Breadcrumb competition={event} />
          {event && <EventLinks competition={event} align="end" />}
        </header>

        <div className="min-w-0 flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

function SidebarContent({
  organizationId,
  event,
  inEvent,
}: {
  organizationId: string;
  event: Competition | undefined;
  inEvent: boolean;
}) {
  return (
    <>
      <div className="flex h-7 items-center justify-between gap-2 px-1.5">
        <Link
          to="/dashboard/$organizationId"
          params={{ organizationId }}
          aria-label="Blikka"
          className="text-foreground no-underline"
        >
          <BlikkaMark className="h-4 shrink-0" label="Blikka" />
        </Link>
        {event && <EventLinks competition={event} />}
      </div>

      {event ? (
        <>
          <EventPicker competition={event} variant="well" />

          <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 py-0.5">
            <EventNav competition={event} />
          </div>
        </>
      ) : (
        <>
          <EventJumpPicker organizationId={organizationId} />
          <NoEventHint organizationId={organizationId} />
        </>
      )}

      <div className="mt-auto flex flex-col gap-2.5 border-t border-dashed border-foreground/12 pt-3">
        <div className="flex flex-col gap-1">
          <OrgSwitcher />
          <OrganizationNav inEvent={inEvent} />
        </div>
        <div className="border-t border-dashed border-foreground/12 pt-2.5">
          <AccountMenu />
        </div>
      </div>
    </>
  );
}

function NoEventHint({ organizationId }: { organizationId: string }) {
  const canWrite = useCan("competitions:write");
  const { data: competitions } = useQuery(competitionsQuery(organizationId));
  const lastEventId = useBrowserValue(() => stored("session", lastEventKey(organizationId)), null);
  const lastEvent = competitions?.find((c) => c.id === lastEventId);

  return (
    <div className="flex flex-col gap-2.5 px-2 pt-0.5">
      <p className="text-xs leading-relaxed text-muted-foreground">
        Pick an event to manage its participants, topics and judging.
      </p>
      {lastEvent ? (
        <Link
          to="/dashboard/$organizationId/events/$competitionId"
          params={{ organizationId, competitionId: lastEvent.id }}
          className="group inline-flex w-fit max-w-full items-center gap-1.5 text-xs font-medium text-foreground no-underline hover:underline"
        >
          <span className="truncate">Continue {lastEvent.name}</span>
          <IconArrowRight
            aria-hidden
            size={13}
            className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
          />
        </Link>
      ) : (
        canWrite && (
          <Link
            to="/dashboard/$organizationId/events/new"
            params={{ organizationId }}
            className="inline-flex w-fit items-center gap-1.5 text-xs font-medium text-foreground no-underline hover:underline"
          >
            <IconPlus aria-hidden size={13} className="shrink-0 text-muted-foreground" />
            New event
          </Link>
        )
      )}
    </div>
  );
}

function OrganizationNav({ inEvent }: { inEvent: boolean }) {
  const organization = useOrganization();
  const matchRoute = useMatchRoute();
  const params = { organizationId: organization.id };

  return (
    <NavigationMenu aria-label="Organization" orientation="vertical">
      <NavigationMenuList className="flex flex-col gap-0.5">
        {orgPages.map((page) => {
          const current = !inEvent && !!matchRoute({ to: page.to, params });

          return (
            <NavigationMenuItem key={page.to}>
              <NavigationMenuLink
                className="flex h-7 w-full items-center gap-2 rounded-lg px-2.5 text-xs font-normal text-muted-foreground no-underline transition-all [&_svg]:size-3.5 [&_svg]:shrink-0 hover:bg-foreground/[0.05] hover:text-foreground data-current:bg-card data-current:font-medium data-current:text-foreground data-current:shadow-[0_1px_2px_rgb(0_0_0/0.06)] data-current:ring-1 data-current:ring-foreground/[0.07] data-current:ring-inset"
                render={<Link to={page.to} params={params} />}
                current={current}
              >
                <page.icon aria-hidden />
                {page.label}
              </NavigationMenuLink>
            </NavigationMenuItem>
          );
        })}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

function OrgSwitcher() {
  const organization = useOrganization();
  const { data: invitations } = useQuery(receivedInvitationsQuery);

  return (
    <Menu>
      <MenuTrigger
        data-variant="ghost"
        aria-label={`${organization.name}, switch organization${invitations?.length ? ", you have invitations" : ""}`}
        className="relative h-8 w-full justify-start gap-2 rounded-lg px-2 text-xs font-medium text-foreground hover:bg-foreground/[0.06] data-open:bg-foreground/[0.06]"
      >
        <Monogram name={organization.name} className="size-5 text-[11px]" />
        <span className="min-w-0 flex-1 truncate text-start">{organization.name}</span>
        <IconChevronDown aria-hidden size={14} className="shrink-0 text-muted-foreground" />
        {invitations?.length ? (
          <span aria-hidden className="absolute start-1 top-1 size-1.5 rounded-full bg-primary" />
        ) : null}
      </MenuTrigger>
      <MenuContent align="start" side="top">
        <OrganizationMenuGroup organizationId={organization.id} />
        <MenuSeparator />
        <JoinMenuGroups />
      </MenuContent>
    </Menu>
  );
}

function AccountMenu() {
  const { session } = dashboardRoute.useRouteContext();
  const name = session.name || session.email;

  return (
    <Menu>
      <MenuTrigger
        data-variant="ghost"
        className="h-9 w-full justify-start gap-2.5 rounded-lg px-2 font-normal hover:bg-foreground/[0.05]"
      >
        <span
          aria-hidden
          className="grid size-6 shrink-0 place-items-center rounded-full bg-card text-xs font-medium ring-1 ring-foreground/[0.08]"
        >
          {name.charAt(0).toUpperCase()}
        </span>
        <span className="truncate">{name}</span>
      </MenuTrigger>
      <MenuContent align="start" side="top">
        <AccountMenuGroups email={session.email} />
      </MenuContent>
    </Menu>
  );
}

function Breadcrumb({ competition }: { competition: Competition | undefined }) {
  const organization = useOrganization();
  const { data: invitations } = useQuery(receivedInvitationsQuery);

  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-1 text-sm">
        <li className={`flex min-w-0 items-center ${competition ? "shrink-[2]" : ""}`}>
          <Menu>
            <MenuTrigger
              data-variant="ghost"
              aria-label={`${organization.name}, switch organization${invitations?.length ? ", you have invitations" : ""}`}
              className={`${breadcrumbTrigger} relative`}
            >
              <Monogram name={organization.name} />
              <span className={`truncate ${competition ? "text-muted-foreground max-sm:hidden" : ""}`}>
                {organization.name}
              </span>
              <IconSelector aria-hidden className="shrink-0 text-muted-foreground" />
              {invitations?.length ? (
                <span aria-hidden className="absolute start-1 top-1 size-2 rounded-full bg-primary" />
              ) : null}
            </MenuTrigger>
            <MenuContent align="start">
              <OrganizationMenuGroup organizationId={organization.id} />
              <MenuSeparator />
              <JoinMenuGroups />
            </MenuContent>
          </Menu>
        </li>
        {competition && (
          <>
            <li aria-hidden className="text-border">
              /
            </li>
            <li className="flex min-w-0 items-center">
              <EventPicker competition={competition} className={breadcrumbTrigger} />
            </li>
          </>
        )}
      </ol>
    </nav>
  );
}

function Monogram({ name, className = "size-6 text-xs" }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-md bg-foreground/[0.08] font-semibold text-foreground ${className}`}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

function OrganizationMenuGroup({ organizationId }: { organizationId: string }) {
  const { data: organizations } = useQuery(organizationsQuery);

  return (
    <MenuGroup>
      <MenuGroupLabel>Organizations</MenuGroupLabel>
      {organizations?.map((o) => (
        <MenuItem
          key={o.id}
          className="no-underline"
          render={<Link to="/dashboard/$organizationId" params={{ organizationId: o.id }} />}
        >
          <span className="truncate">{o.name}</span>
          {o.id === organizationId && <IconCheck aria-hidden className="ms-auto" />}
        </MenuItem>
      ))}
    </MenuGroup>
  );
}

function JoinMenuGroups() {
  const { data: invitations } = useQuery(receivedInvitationsQuery);
  const accept = useMutation(acceptInvitationMutation);
  const navigate = useNavigate();

  return (
    <>
      {invitations?.length ? (
        <>
          <MenuGroup>
            <MenuGroupLabel>Invitations</MenuGroupLabel>
            {invitations.map((invitation) => (
              <MenuItem
                key={invitation.id}
                disabled={accept.isPending}
                onSelect={() => {
                  void accept
                    .mutateAsync(invitation.id)
                    .then(({ organization_id }) =>
                      navigate({
                        to: "/dashboard/$organizationId",
                        params: { organizationId: organization_id },
                      }),
                    )
                    .catch(() => {
                      toast.error("That invitation is no longer open.");
                    });
                }}
              >
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{invitation.organization.name}</span>
                  <span className="text-xs wrap-anywhere text-muted-foreground">{invitedBy(invitation)}</span>
                </span>
                <span className="ms-auto font-medium">Join</span>
              </MenuItem>
            ))}
          </MenuGroup>
          <MenuSeparator />
        </>
      ) : null}
      <MenuItem className="no-underline" render={<Link to="/onboarding" />}>
        <IconPlus aria-hidden />
        New organization
      </MenuItem>
    </>
  );
}

function AccountMenuGroups({ email }: { email: string }) {
  const signOut = useSignOut();
  const scheme = usePreference(colorScheme);

  return (
    <>
      <MenuGroup>
        <MenuGroupLabel className="wrap-anywhere">{email}</MenuGroupLabel>
      </MenuGroup>
      <MenuSeparator />
      <MenuGroup>
        <MenuGroupLabel>Theme</MenuGroupLabel>
        <MenuRadioGroup value={scheme.value} onValueChange={(value) => colorScheme.set(value)}>
          {colorScheme.values.map((value) => (
            <MenuRadioItem key={value} value={value}>
              <MenuItemIndicator />
              {value === "system" ? "System" : value === "light" ? "Light" : "Dark"}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuGroup>
      <MenuSeparator />
      <MenuItem onSelect={signOut}>Sign out</MenuItem>
    </>
  );
}
