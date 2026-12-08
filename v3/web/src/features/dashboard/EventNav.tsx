import {
  IconAdjustmentsHorizontal,
  IconCheck,
  IconCircleCheck,
  IconClock,
  IconLayoutDashboard,
  IconListNumbers,
  IconPencil,
  IconSelector,
  IconTags,
  IconTrophy,
  IconUsers,
} from "@tabler/icons-react";
import { useQuery } from "@tanstack/react-query";
import { Link, useMatchRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandGroupLabel,
  CommandInput,
  CommandItem,
  CommandList,
} from "@ui-sdk/react/command";
import {
  NavigationMenu,
  NavigationMenuItem,
  NavigationMenuLink,
  NavigationMenuList,
} from "@ui-sdk/react/navigation-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-sdk/react/popover";
import { type Competition, competitionsQuery } from "@/api/competitions.ts";
import { StatusBadge } from "./StatusBadge.tsx";
import { type CompetitionStatus, byStatus, competitionStatus } from "@/lib/competitionStatus.ts";

const pages = [
  {
    to: "/dashboard/$organizationId/events/$competitionId",
    label: "Overview",
    icon: IconLayoutDashboard,
  },
  {
    to: "/dashboard/$organizationId/events/$competitionId/participants",
    label: "Participants",
    icon: IconUsers,
  },
  {
    to: "/dashboard/$organizationId/events/$competitionId/topics",
    label: "Topics",
    icon: IconListNumbers,
  },
  {
    to: "/dashboard/$organizationId/events/$competitionId/classes",
    label: "Classes",
    icon: IconTags,
  },
  {
    to: "/dashboard/$organizationId/events/$competitionId/judging",
    label: "Judging",
    icon: IconTrophy,
  },
  {
    to: "/dashboard/$organizationId/events/$competitionId/configuration",
    label: "Configuration",
    icon: IconAdjustmentsHorizontal,
  },
] as const;

export const breadcrumbTrigger = "h-8 min-w-0 justify-start gap-2 px-2 hover:bg-foreground/5 data-open:bg-foreground/5";

export const navLinkClass =
  "flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-normal text-muted-foreground no-underline transition-all [&_svg]:size-4 [&_svg]:shrink-0 hover:bg-foreground/[0.05] hover:text-foreground data-current:bg-card data-current:font-medium data-current:text-foreground data-current:shadow-[0_1px_2px_rgb(0_0_0/0.06)] data-current:ring-1 data-current:ring-foreground/[0.07] data-current:ring-inset";

const recessedWellClass =
  "h-10 w-full items-center justify-between gap-2 rounded-xl bg-foreground/[0.045] px-2.5 shadow-[inset_0_1px_2px_light-dark(rgb(0_0_0/0.06),rgb(0_0_0/0.35))] ring-1 ring-foreground/[0.07] transition-all hover:bg-foreground/[0.07] data-open:bg-foreground/[0.08]";

export function EventNav({ competition }: { competition: Competition }) {
  const params = { organizationId: competition.organization_id, competitionId: competition.id };
  const current = useCurrentPage(competition);

  return (
    <NavigationMenu aria-label="Event" orientation="vertical">
      <NavigationMenuList className="flex flex-col gap-0.5">
        {pages.map((page) => (
          <NavigationMenuItem key={page.to}>
            <NavigationMenuLink
              className={navLinkClass}
              render={<Link to={page.to} params={params} />}
              current={page === current}
            >
              <page.icon aria-hidden />
              {page.label}
            </NavigationMenuLink>
          </NavigationMenuItem>
        ))}
      </NavigationMenuList>
    </NavigationMenu>
  );
}

function useCurrentPage(competition: Competition) {
  const matchRoute = useMatchRoute();
  const params = { organizationId: competition.organization_id, competitionId: competition.id };

  return pages.slice(1).find((page) => matchRoute({ to: page.to, params, fuzzy: true })) ?? pages[0];
}

function StatusMark({ status }: { status: CompetitionStatus }) {
  if (status === "Live") {
    return (
      <span aria-hidden className="grid size-3.5 shrink-0 place-items-center">
        <span data-live className="size-2 rounded-full bg-safelight" />
      </span>
    );
  }

  if (status === "Upcoming") {
    return <IconClock aria-hidden size={15} stroke={2.25} className="shrink-0 text-blue-hour-ink" />;
  }

  if (status === "Draft") {
    return <IconPencil aria-hidden size={15} stroke={2.25} className="shrink-0 text-muted-foreground" />;
  }

  return <IconCircleCheck aria-hidden size={15} stroke={2.25} className="shrink-0 text-muted-foreground" />;
}

export function EventPicker({
  competition,
  variant = "inline",
  className = "",
}: {
  competition: Competition;
  variant?: "well" | "inline";
  className?: string;
}) {
  const page = useCurrentPage(competition);
  const { data: competitions = [] } = useQuery(competitionsQuery(competition.organization_id));
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const sorted = byStatus(competitions);
  const ongoing = sorted.filter((c) => competitionStatus(c) !== "Ended");
  const ended = sorted.filter((c) => competitionStatus(c) === "Ended");
  const status = competitionStatus(competition);

  const option = (c: Competition) => {
    const itemStatus = competitionStatus(c);
    const current = c.id === competition.id;

    return (
      <CommandItem key={c.id} value={c.id} label={c.name} aria-current={current ? "page" : undefined}>
        <span className="truncate">{c.name}</span>
        {current ? (
          <IconCheck aria-hidden className="ms-auto" />
        ) : (
          itemStatus !== "Ended" && <StatusBadge status={itemStatus} className="ms-auto" />
        )}
      </CommandItem>
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-variant="ghost"
        aria-label={`${competition.name}, ${status}, switch event`}
        title={variant === "well" ? `${competition.name} (${status})` : undefined}
        className={variant === "well" ? `${recessedWellClass} ${className}` : className}
      >
        {variant === "well" ? (
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <StatusMark status={status} />
            <span className="min-w-0 flex-1 truncate text-start text-[14px] font-semibold tracking-[-0.015em] text-foreground">
              {competition.name}
            </span>
          </span>
        ) : (
          <>
            <span className="truncate font-medium">{competition.name}</span>
            <StatusBadge status={status} />
          </>
        )}
        <IconSelector aria-hidden size={15} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command
          defaultValue={competition.id}
          onAction={(value) => {
            setOpen(false);
            void navigate({
              to: page.to,
              params: { organizationId: competition.organization_id, competitionId: value },
            });
          }}
        >
          <CommandInput aria-label="Find an event" placeholder="Find an event" />
          <CommandEmpty>No events match.</CommandEmpty>
          <CommandList className="max-h-80">
            {ongoing.length > 0 && (
              <CommandGroup>
                <CommandGroupLabel>Current</CommandGroupLabel>
                {ongoing.map(option)}
              </CommandGroup>
            )}
            {ended.length > 0 && (
              <CommandGroup>
                <CommandGroupLabel>Ended</CommandGroupLabel>
                {ended.map(option)}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function EventJumpPicker({ organizationId }: { organizationId: string }) {
  const { data: competitions = [] } = useQuery(competitionsQuery(organizationId));
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const sorted = byStatus(competitions);
  const ongoing = sorted.filter((c) => competitionStatus(c) !== "Ended");
  const ended = sorted.filter((c) => competitionStatus(c) === "Ended");

  const option = (c: Competition) => {
    const status = competitionStatus(c);

    return (
      <CommandItem key={c.id} value={c.id} label={c.name}>
        <span className="truncate">{c.name}</span>
        {status !== "Ended" && <StatusBadge status={status} className="ms-auto" />}
      </CommandItem>
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger data-variant="ghost" aria-label="Select an event" className={recessedWellClass}>
        <span className="min-w-0 flex-1 truncate text-start text-[13px] font-normal text-muted-foreground">
          Select event
        </span>
        <IconSelector aria-hidden size={15} className="shrink-0 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-0">
        <Command
          onAction={(value) => {
            setOpen(false);
            void navigate({
              to: "/dashboard/$organizationId/events/$competitionId",
              params: { organizationId, competitionId: value },
            });
          }}
        >
          <CommandInput aria-label="Find an event" placeholder="Find an event" />
          <CommandEmpty>No events match.</CommandEmpty>
          <CommandList className="max-h-80">
            {ongoing.length > 0 && (
              <CommandGroup>
                <CommandGroupLabel>Current</CommandGroupLabel>
                {ongoing.map(option)}
              </CommandGroup>
            )}
            {ended.length > 0 && (
              <CommandGroup>
                <CommandGroupLabel>Ended</CommandGroupLabel>
                {ended.map(option)}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
