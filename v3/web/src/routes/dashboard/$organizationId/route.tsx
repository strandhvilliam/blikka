import {
  IconCalendarEvent,
  IconCheck,
  IconMenu2,
  IconPlus,
  IconSelector,
  IconSettings,
  IconUserShield,
} from "@tabler/icons-react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { usePreference } from "@ui-sdk/react/preferences";
import {
  Link,
  Outlet,
  createFileRoute,
  notFound,
  useMatchRoute,
  useMatches,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-sdk/react/tooltip";
import { type Competition, competitionQuery, competitionsQuery } from "@/api/competitions.ts";
import { acceptInvitationMutation, invitedBy, receivedInvitationsQuery } from "@/api/invitations.ts";
import { organizationQuery, organizationsQuery } from "@/api/organizations.ts";
import { useSignOut } from "@/api/session.ts";
import { colorScheme } from "@/lib/colorScheme.ts";
import { EventLinks } from "@/components/EventLinks.tsx";
import { EventNav, EventPicker, breadcrumbTrigger, navLinkClass } from "@/components/EventNav.tsx";

export const Route = createFileRoute("/dashboard/$organizationId")({
  beforeLoad: async ({ context, params }) => {
    const organization = await context.queryClient.ensureQueryData(organizationQuery(params.organizationId));

    if (!organization) {
      throw notFound();
    }

    return { organization };
  },
  component: OrganizationLayout,
});

const pages = [
  { to: "/dashboard/$organizationId", label: "Events", icon: IconCalendarEvent },
  { to: "/dashboard/$organizationId/members", label: "Members", icon: IconUserShield },
  { to: "/dashboard/$organizationId/settings", label: "Settings", icon: IconSettings },
] as const;

const lastEventKey = (organizationId: string) => `blikka:last-event:${organizationId}`;

// Only this tab writes the key, and the layout re-renders on every navigation, so there is nothing to subscribe to.
const noSubscription = () => () => {};

function OrganizationLayout() {
  const { organization } = Route.useRouteContext();
  const { competitionId } = useParams({ strict: false });
  // From the matches, not the location: the location moves on before the params do, mid-navigation.
  const pathname = useMatches({ select: (matches) => matches.at(-1)?.pathname });
  const { data: competition } = useQuery({ ...competitionQuery(competitionId ?? ""), enabled: !!competitionId });
  const event = competitionId ? competition : undefined;
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (competitionId && pathname) {
      try {
        sessionStorage.setItem(lastEventKey(organization.id), pathname);
      } catch {}
    }
  }, [organization.id, competitionId, pathname]);

  return (
    <div className="flex h-svh overflow-hidden bg-sidebar text-sm">
      <aside className="flex w-14 shrink-0 flex-col items-center gap-3 pb-3 max-md:hidden">
        <div className="flex h-12 shrink-0 items-center">
          <BlikkaMark className="h-4" />
        </div>
        <OrganizationNav inEvent={!!competitionId} collapsed />
        <AccountMenu collapsed />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-1 pe-3 max-md:ps-2">
          <Drawer side="left" open={menuOpen} onOpenChange={setMenuOpen}>
            <DrawerTrigger
              aria-label="Menu"
              className="size-9 shrink-0 border-transparent bg-transparent p-0 md:hidden"
            >
              <IconMenu2 aria-hidden />
            </DrawerTrigger>
            <DrawerBackdrop className="bg-black/30" />
            <DrawerContent
              className="h-full max-h-none w-72 max-w-[85vw] gap-0 rounded-none border-0 bg-sidebar p-0 pt-3"
              onClick={(e) => e.target instanceof Element && e.target.closest("a") && setMenuOpen(false)}
            >
              <DrawerTitle className="sr-only">Menu</DrawerTitle>
              <div className="flex h-full flex-col gap-5 p-3 pt-1">
                <OrganizationNav inEvent={!!competitionId} />
                {event && <EventNav competition={event} />}
                <AccountMenu />
              </div>
            </DrawerContent>
          </Drawer>
          <Breadcrumb competition={event} />
          {event && <EventLinks competition={event} />}
        </header>

        <div className="flex min-h-0 flex-1 overflow-hidden border-frame-edge bg-panel md:rounded-tl-xl md:border-s md:border-t max-md:border-t">
          {event && (
            <aside className="w-56 shrink-0 border-e border-frame-edge p-3 max-md:hidden">
              <EventNav competition={event} />
            </aside>
          )}
          <div className="min-w-0 flex-1 overflow-y-auto">
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
}

const railLinkClass =
  "size-9 justify-center p-0 text-muted-foreground hover:bg-foreground/5 hover:text-foreground data-current:bg-foreground/[0.07] data-current:text-foreground";

function OrganizationNav({ inEvent, collapsed = false }: { inEvent: boolean; collapsed?: boolean }) {
  const { organization } = Route.useRouteContext();
  const matchRoute = useMatchRoute();
  const params = { organizationId: organization.id };
  const { data: competitions } = useQuery(competitionsQuery(organization.id));

  const lastEventPath = useSyncExternalStore(
    noSubscription,
    () => {
      try {
        return sessionStorage.getItem(lastEventKey(organization.id));
      } catch {
        return null;
      }
    },
    () => null,
  );

  // The event may have been deleted since, so only trust a path whose event is still listed.
  const lastEvent = competitions?.find((c) =>
    lastEventPath?.startsWith(`/dashboard/${organization.id}/events/${c.id}`),
  );

  return (
    <NavigationMenu aria-label="Organization" orientation="vertical">
      <NavigationMenuList>
        {pages.map((page) => {
          const current = !!matchRoute({ to: page.to, params }) || (page === pages[0] && inEvent);
          // Events returns to the event page left last; from inside Events it goes to the list.
          const resume = page === pages[0] && !current && lastEvent ? lastEvent : undefined;
          const label = resume ? `${page.label} · ${resume.name}` : page.label;

          const link = (
            <NavigationMenuLink
              className={collapsed ? railLinkClass : navLinkClass}
              render={resume ? <Link to={lastEventPath!} /> : <Link to={page.to} params={params} />}
              current={current}
              aria-label={collapsed ? label : undefined}
            >
              <page.icon aria-hidden />
              {!collapsed && page.label}
            </NavigationMenuLink>
          );

          return (
            <NavigationMenuItem key={page.to}>
              {collapsed ? (
                <Tooltip delay={300}>
                  <TooltipTrigger render={link} />
                  <TooltipContent side="right" sideOffset={6}>
                    {label}
                  </TooltipContent>
                </Tooltip>
              ) : (
                link
              )}
            </NavigationMenuItem>
          );
        })}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

function AccountMenu({ collapsed = false }: { collapsed?: boolean }) {
  const { session } = Route.useRouteContext();
  const name = session.user.name || session.user.email;

  return (
    <Menu>
      <MenuTrigger
        aria-label={collapsed ? name : undefined}
        className={`mt-auto border-transparent bg-transparent font-normal hover:bg-foreground/5 ${collapsed ? "size-9 p-0" : "h-10 w-full justify-start gap-2 px-2"}`}
      >
        <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs font-medium">
          {name.charAt(0).toUpperCase()}
        </span>
        {!collapsed && <span className="truncate">{name}</span>}
      </MenuTrigger>
      <MenuContent align={collapsed ? "end" : "start"} side={collapsed ? "right" : "top"}>
        <AccountMenuGroups email={session.user.email} />
      </MenuContent>
    </Menu>
  );
}

function Breadcrumb({ competition }: { competition: Competition | null | undefined }) {
  const { organization } = Route.useRouteContext();
  const { data: invitations } = useQuery(receivedInvitationsQuery);
  const invited = invitations?.length ? <span className="sr-only">, you have invitations</span> : null;

  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-1 text-sm">
        <li className={`flex min-w-0 items-center ${competition ? "shrink-[2]" : ""}`}>
          <Menu>
            <MenuTrigger
              aria-label={`${organization.name}, switch organization`}
              className={`${breadcrumbTrigger} relative`}
            >
              <Monogram name={organization.name} />
              <span className={`truncate ${competition ? "text-muted-foreground max-sm:hidden" : ""}`}>
                {organization.name}
              </span>
              <IconSelector aria-hidden className="shrink-0 text-muted-foreground" />
              {invited && <span className="absolute start-1 top-1 size-2 rounded-full bg-primary">{invited}</span>}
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

function BlikkaMark({ className }: { className?: string }) {
  return (
    <svg role="img" aria-label="Blikka" viewBox="0 0 358 299" fill="currentColor" className={className}>
      <rect width="122" height="299" rx="51" />
      <rect x="142" width="216" height="89" rx="37" />
      <path d="M301 109C332.48 109 358 134.52 358 166V242C358 273.48 332.48 299 301 299H199C167.52 299 142 273.48 142 242V166C142 134.52 167.52 109 199 109H301ZM249.5 156C222.714 156 201 177.714 201 204.5C201 231.286 222.714 253 249.5 253C276.286 253 298 231.286 298 204.5C298 177.714 276.286 156 249.5 156Z" />
    </svg>
  );
}

function Monogram({ name, className = "size-6 text-xs" }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-md bg-muted font-semibold text-foreground ${className}`}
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
                onSelect={() =>
                  accept.mutateAsync(invitation.id).then(({ organization_id }) =>
                    navigate({
                      to: "/dashboard/$organizationId",
                      params: { organizationId: organization_id },
                    }),
                  )
                }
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
