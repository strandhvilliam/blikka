import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Menu, NavigationLinks } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { trustedJson } from "@/api/client.ts";
import { type Competition, CompetitionsQuery } from "@/api/competitions.ts";
import {
  IconAdjustmentsHorizontal,
  IconCheck,
  IconCircleCheck,
  IconClock,
  IconDownload,
  IconLayoutDashboard,
  IconListNumbers,
  IconPencil,
  type IconRenderer,
  IconSelector,
  IconTags,
  IconTrophy,
  IconUsers,
} from "@/components/icons.ts";
import { type CompetitionStatus, byStatus, competitionStatus } from "@/lib/competitionStatus.ts";
import { AppNavigation, AppRoute } from "@/routes/routes.ts";
import { StatusBadge } from "./StatusBadge.ts";

type EventParams = {
  readonly organizationId: string;
  readonly competitionId: string;
};

type EventPage = {
  readonly section: string;
  readonly matches: ReadonlyArray<string>;
  readonly label: string;
  readonly icon: IconRenderer;
  readonly href: (params: EventParams) => string;
  readonly push: (params: EventParams) => ReturnType<typeof AppNavigation.EventOverview.push>;
};

const pages: ReadonlyArray<EventPage> = [
  {
    section: "overview",
    matches: ["overview", "EventOverview"],
    label: "Overview",
    icon: IconLayoutDashboard,
    href: (params) => AppRoute.EventOverview.href({ params }),
    push: (params) => AppNavigation.EventOverview.push({ params }),
  },
  {
    section: "participants",
    matches: ["participants", "EventParticipants", "EventParticipant"],
    label: "Participants",
    icon: IconUsers,
    href: (params) => AppRoute.EventParticipants.href({ params, search: {} }),
    push: (params) => AppNavigation.EventParticipants.push({ params, search: {} }),
  },
  {
    section: "topics",
    matches: ["topics", "EventTopics"],
    label: "Topics",
    icon: IconListNumbers,
    href: (params) => AppRoute.EventTopics.href({ params }),
    push: (params) => AppNavigation.EventTopics.push({ params }),
  },
  {
    section: "classes",
    matches: ["classes", "EventClasses"],
    label: "Classes",
    icon: IconTags,
    href: (params) => AppRoute.EventClasses.href({ params }),
    push: (params) => AppNavigation.EventClasses.push({ params }),
  },
  {
    section: "judging",
    matches: ["judging", "EventJudging", "EventJudgingJuror", "EventJudgingRound"],
    label: "Judging",
    icon: IconTrophy,
    href: (params) => AppRoute.EventJudging.href({ params }),
    push: (params) => AppNavigation.EventJudging.push({ params }),
  },
  {
    section: "exports",
    matches: ["exports", "EventExports"],
    label: "Exports",
    icon: IconDownload,
    href: (params) => AppRoute.EventExports.href({ params }),
    push: (params) => AppNavigation.EventExports.push({ params }),
  },
  {
    section: "configuration",
    matches: ["configuration", "EventConfiguration"],
    label: "Configuration",
    icon: IconAdjustmentsHorizontal,
    href: (params) => AppRoute.EventConfiguration.href({ params }),
    push: (params) => AppNavigation.EventConfiguration.push({ params }),
  },
];

const resolvePage = (activeSection: string): EventPage =>
  pages.slice(1).find((page) => page.matches.includes(activeSection)) ?? pages[0]!;

export const breadcrumbTrigger = "h-8 min-w-0 justify-start gap-2 px-2 hover:bg-foreground/5 data-open:bg-foreground/5";

export const navLinkClass =
  "flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-[13px] font-normal text-muted-foreground no-underline transition-all [&_svg]:size-4 [&_svg]:shrink-0 hover:bg-foreground/[0.05] hover:text-foreground data-current:bg-card data-current:font-medium data-current:text-foreground data-current:shadow-[0_1px_2px_rgb(0_0_0/0.06)] data-current:ring-1 data-current:ring-foreground/[0.07] data-current:ring-inset";

const recessedWellClass =
  "h-10 w-full items-center justify-between gap-2 rounded-xl bg-foreground/[0.045] px-2.5 shadow-[inset_0_1px_2px_light-dark(rgb(0_0_0/0.06),rgb(0_0_0/0.35))] ring-1 ring-foreground/[0.07] transition-all hover:bg-foreground/[0.07] data-open:bg-foreground/[0.08]";

export const EventNav = <M>(
  h: Html.H<M>,
  opts: {
    readonly key?: string | undefined;
    readonly competition: Competition;
    readonly activeSection: string;
    readonly onNavigate?: M | undefined;
  },
) => {
  const params = { organizationId: opts.competition.organization_id, competitionId: opts.competition.id };
  const current = resolvePage(opts.activeSection);

  return NavigationLinks(h, {
    key: opts.key ?? "event-nav",
    props: { orientation: "vertical" },
    view: (nav) =>
      nav.root(h.nav.attr("aria-label", "Event")).children(
        nav.list(h.ul.class("flex flex-col gap-0.5")).children(
          ...pages.map((page) => {
            const isCurrent = page === current;
            let linkEl = h.a.class(navLinkClass).attr("href", page.href(params));

            if (opts.onNavigate !== undefined) {
              linkEl = linkEl.on("click", opts.onNavigate);
            }

            let bound = nav.link({ element: linkEl, active: isCurrent });

            if (isCurrent) {
              bound = bound.attr("data-current", "");
            }

            return nav.item(h.li.key(page.section)).children(bound.children(page.icon(h), page.label));
          }),
        ),
      ),
  });
};

const StatusMark = <M>(h: Html.H<M>, status: CompetitionStatus) => {
  if (status === "Live") {
    return h.span
      .attr("aria-hidden", "true")
      .class("grid size-3.5 shrink-0 place-items-center")
      .children(h.span.attr("data-live", "").class("size-2 rounded-full bg-safelight"));
  }

  if (status === "Upcoming") {
    return IconClock(h, { size: 15, stroke: 2.25, class: "shrink-0 text-blue-hour-ink" });
  }

  if (status === "Draft") {
    return IconPencil(h, { size: 15, stroke: 2.25, class: "shrink-0 text-muted-foreground" });
  }

  return IconCircleCheck(h, { size: 15, stroke: 2.25, class: "shrink-0 text-muted-foreground" });
};

const PickerMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
  SetQuery: { query: Schema.String },
  PickedEvent: { competitionId: Schema.String },
});

export const PickerEvents = UiSchema.TaggedEnum({
  Picked: { competitionId: Schema.String },
});

const renderEventMenuList = <M>(
  h: Html.H<M>,
  opts: {
    readonly ongoing: ReadonlyArray<Competition>;
    readonly ended: ReadonlyArray<Competition>;
    readonly currentId?: string | undefined;
    readonly menu: {
      readonly input: (el: ReturnType<typeof h.input.attr>) => ReturnType<typeof h.input.attr>;
      readonly empty: (el: ReturnType<typeof h.div.attr>) => ReturnType<typeof h.div.attr> | undefined;
      readonly list: (el: ReturnType<typeof h.div.attr>) => ReturnType<typeof h.div.attr>;
      readonly group: (args: {
        readonly element: typeof h.div;
        readonly group: string;
      }) => ReturnType<typeof h.div.attr>;
      readonly groupLabel: (args: {
        readonly element: ReturnType<typeof h.div.attr>;
        readonly group: string;
      }) => ReturnType<typeof h.div.attr>;
      readonly item: (args: {
        readonly element: ReturnType<typeof h.div.attr>;
        readonly value: string;
      }) => ReturnType<typeof h.div.attr>;
    };
  },
) => {
  const option = (c: Competition) => {
    const itemStatus = competitionStatus(c);
    const current = opts.currentId !== undefined && c.id === opts.currentId;
    let itemEl = h.div.attr("data-slot", "command-item");

    if (current) {
      itemEl = itemEl.attr("aria-current", "page");
    }

    return opts.menu
      .item({ element: itemEl, value: c.id })
      .children(
        h.span.class("truncate").children(c.name),
        current
          ? IconCheck(h, { class: "ms-auto" })
          : itemStatus !== "Ended"
            ? StatusBadge(h, { status: itemStatus, class: "ms-auto" })
            : null,
      );
  };

  return h.div
    .attr("data-slot", "command")
    .children(
      opts.menu.input(
        h.input
          .attr("data-slot", "command-input")
          .attr("aria-label", "Find an event")
          .attr("placeholder", "Find an event"),
      ),
      opts.menu.empty(h.div.attr("data-slot", "command-empty"))?.children("No events match."),
      opts.menu
        .list(h.div.attr("data-slot", "command-list").class("max-h-80"))
        .children(
          opts.ongoing.length > 0
            ? opts.menu
                .group({ element: h.div, group: "current" })
                .children(
                  opts.menu
                    .groupLabel({ element: h.div.attr("data-slot", "command-group-label"), group: "current" })
                    .children("Current"),
                  ...opts.ongoing.map(option),
                )
            : null,
          opts.ended.length > 0
            ? opts.menu
                .group({ element: h.div, group: "ended" })
                .children(
                  opts.menu
                    .groupLabel({ element: h.div.attr("data-slot", "command-group-label"), group: "ended" })
                    .children("Ended"),
                  ...opts.ended.map(option),
                )
            : null,
        ),
    );
};

export const EventPicker = Html.component({
  name: "EventPicker",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    activeSection: Schema.String,
    variant: Schema.optional(Schema.Literals(["well", "inline"])),
    className: Schema.optional(Schema.String),
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    query: Schema.String,
  }),
  message: PickerMessage,
  events: PickerEvents,
  queries: {
    competitions: {
      query: CompetitionsQuery,
      args: ({ props }) => ({ organizationId: props.competition.organization_id }),
    },
  },
}).make({
  init: () => ({ open: false, query: "" }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open, query: open ? $.model.query : "" }),
    SetQuery: ($, { query }) => $.evolve({ query }),
    PickedEvent: ($, { competitionId }) => {
      const page = resolvePage($.props.activeSection);

      return $.evolve({ open: false, query: "" })
        .emit(PickerEvents.Picked({ competitionId }))
        .run(page.push({ organizationId: $.props.competition.organization_id, competitionId }).pipe(Command.asNoop));
    },
  },
  view: (h, model) => {
    const { competition } = h.props;
    const variant = h.props.variant ?? "inline";
    const className = h.props.className ?? "";
    const competitions = AsyncResult.isSuccess(h.queries.competitions) ? h.queries.competitions.value : [];
    const sorted = byStatus(competitions);
    const ongoing = sorted.filter((c) => competitionStatus(c) !== "Ended");
    const ended = sorted.filter((c) => competitionStatus(c) === "Ended");
    const ordered = [...ongoing, ...ended];
    const status = competitionStatus(competition);

    return Menu(h, {
      key: "event-picker-menu",
      props: {
        open: model.open,
        query: model.query,
        align: "start",
        autoHighlight: true,
        items: ordered.map((c) => ({ value: c.id, label: c.name })),
      },
      onEmit: {
        RequestedOpen: () => PickerMessage.SetOpen({ open: true }),
        RequestedClose: () => PickerMessage.SetOpen({ open: false }),
        RequestedQuery: ({ query }) => PickerMessage.SetQuery({ query }),
        Picked: ({ value }) => PickerMessage.PickedEvent({ competitionId: value }),
        Highlighted: () => undefined,
        Settled: () => undefined,
      },
      view: (menu) => {
        let trigger = h.button
          .attr("data-slot", "popover-trigger")
          .attr("data-variant", "ghost")
          .attr("aria-label", `${competition.name}, ${status}, switch event`)
          .class(variant === "well" ? `${recessedWellClass} ${className}` : className);

        if (variant === "well") {
          trigger = trigger.attr("title", `${competition.name} (${status})`);
        }

        if (model.open) {
          trigger = trigger.attr("data-open", "");
        }

        return h.div
          .style({ display: "contents" })
          .children(
            menu
              .trigger({ element: trigger })
              .children(
                variant === "well"
                  ? h.span
                      .class("flex min-w-0 flex-1 items-center gap-2")
                      .children(
                        StatusMark(h, status),
                        h.span
                          .class(
                            "min-w-0 flex-1 truncate text-start text-[14px] font-semibold tracking-[-0.015em] text-foreground",
                          )
                          .children(competition.name),
                      )
                  : h.span
                      .style({ display: "contents" })
                      .children(
                        h.span.class("truncate font-medium").children(competition.name),
                        StatusBadge(h, { status }),
                      ),
                IconSelector(h, { size: 15, class: "shrink-0 text-muted-foreground" }),
              ),
            menu
              .positioner(
                h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
              )
              ?.children(
                menu
                  .popup(h.div.attr("data-slot", "popover-content").class("w-80 p-0"))
                  .children(renderEventMenuList(h, { ongoing, ended, currentId: competition.id, menu })),
              ),
          );
      },
    });
  },
});

export const EventJumpPicker = Html.component({
  name: "EventJumpPicker",
  props: Schema.Struct({
    organizationId: Schema.String,
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
    query: Schema.String,
  }),
  message: PickerMessage,
  events: PickerEvents,
  queries: {
    competitions: {
      query: CompetitionsQuery,
      args: ({ props }) => ({ organizationId: props.organizationId }),
    },
  },
}).make({
  init: () => ({ open: false, query: "" }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open, query: open ? $.model.query : "" }),
    SetQuery: ($, { query }) => $.evolve({ query }),
    PickedEvent: ($, { competitionId }) =>
      $.evolve({ open: false, query: "" })
        .emit(PickerEvents.Picked({ competitionId }))
        .run(
          AppNavigation.EventOverview.push({
            params: { organizationId: $.props.organizationId, competitionId },
          }).pipe(Command.asNoop),
        ),
  },
  view: (h, model) => {
    const competitions = AsyncResult.isSuccess(h.queries.competitions) ? h.queries.competitions.value : [];
    const sorted = byStatus(competitions);
    const ongoing = sorted.filter((c) => competitionStatus(c) !== "Ended");
    const ended = sorted.filter((c) => competitionStatus(c) === "Ended");
    const ordered = [...ongoing, ...ended];

    return Menu(h, {
      key: "event-jump-picker-menu",
      props: {
        open: model.open,
        query: model.query,
        align: "start",
        autoHighlight: true,
        items: ordered.map((c) => ({ value: c.id, label: c.name })),
      },
      onEmit: {
        RequestedOpen: () => PickerMessage.SetOpen({ open: true }),
        RequestedClose: () => PickerMessage.SetOpen({ open: false }),
        RequestedQuery: ({ query }) => PickerMessage.SetQuery({ query }),
        Picked: ({ value }) => PickerMessage.PickedEvent({ competitionId: value }),
        Highlighted: () => undefined,
        Settled: () => undefined,
      },
      view: (menu) => {
        let trigger = h.button
          .attr("data-slot", "popover-trigger")
          .attr("data-variant", "ghost")
          .attr("aria-label", "Select an event")
          .class(recessedWellClass);

        if (model.open) {
          trigger = trigger.attr("data-open", "");
        }

        return h.div
          .style({ display: "contents" })
          .children(
            menu
              .trigger({ element: trigger })
              .children(
                h.span
                  .class("min-w-0 flex-1 truncate text-start text-[13px] font-normal text-muted-foreground")
                  .children("Select event"),
                IconSelector(h, { size: 15, class: "shrink-0 text-muted-foreground" }),
              ),
            menu
              .positioner(
                h.div.style({ margin: "0", border: "0", padding: "0", background: "transparent", overflow: "visible" }),
              )
              ?.children(
                menu
                  .popup(h.div.attr("data-slot", "popover-content").class("w-80 p-0"))
                  .children(renderEventMenuList(h, { ongoing, ended, menu })),
              ),
          );
      },
    });
  },
});
