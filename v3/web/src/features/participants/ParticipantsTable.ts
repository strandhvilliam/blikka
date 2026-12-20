import { formatDistanceStrict } from "date-fns";
import * as Match from "effect/Match";
import type * as Html from "effect/ui/html/Html";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Division } from "@/api/divisions.ts";
import type { Participant, ParticipantSorting } from "@/api/participants.ts";
import type { Topic } from "@/api/topics.ts";
import { IconArrowDown, IconArrowUp, IconChevronLeft, IconChevronRight, IconMessage } from "@/components/icons.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { position } from "@/lib/format.ts";
import { fullName } from "@/lib/names.ts";
import { formatReference } from "@/lib/reference.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { AppRoute } from "@/routes/routes.ts";
import type { SortKey } from "./participantSearch.ts";
import { participantStates, stateTones, topicStripe } from "./participantState.ts";

// Phones keep the number, the name and the topics, and the email joins on wide screens, where two people with one
// name are told apart. The class column is there only in events that have classes or divisions.
const columns =
  "grid grid-cols-[3.5rem_minmax(0,1fr)_7rem] items-center gap-x-3 sm:gap-x-4 px-5 sm:grid-cols-[5rem_minmax(0,1fr)_10rem_17rem_8.5rem] sm:group-data-grouped:grid-cols-[5rem_minmax(0,1.2fr)_minmax(0,1fr)_10rem_17rem_8.5rem] xl:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1.2fr)_10rem_17rem_8.5rem] xl:group-data-grouped:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1fr)_10rem_17rem_8.5rem]";

// "12 May, 18:44", with the year only when it isn't this one.
const dateTime = (date: Date, timeZone: string, now: Date) => {
  const options: Intl.DateTimeFormatOptions = {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  };

  if (date.getFullYear() !== now.getFullYear()) {
    options.year = "numeric";
  }

  return new Intl.DateTimeFormat("en-GB", options).format(date);
};

export const ParticipantsTable = <M>(
  h: Html.H<M>,
  opts: {
    readonly orgSlug: string;
    readonly participants: ReadonlyArray<Participant>;
    // The row number of the first participant on this page, among all that match.
    readonly first: number;
    readonly total: number;
    readonly competition: Competition;
    readonly topics: ReadonlyArray<Topic>;
    readonly classes: ReadonlyArray<Class>;
    readonly divisions: ReadonlyArray<Division>;
    readonly sorting: ParticipantSorting;
    readonly onSort: (sorting: ParticipantSorting) => M;
    readonly live: boolean;
    readonly now: Date;
  },
) => {
  const { orgSlug, participants, first, total, competition, topics, classes, divisions, sorting, onSort, live, now } =
    opts;

  const grouped = classes.length > 0 || divisions.length > 0;
  const className = new Map(classes.map((entry) => [entry.id, entry.name]));
  const divisionName = new Map(divisions.map((entry) => [entry.id, entry.name]));

  const groupOf = (participant: Participant) =>
    [
      participant.class_id && className.get(participant.class_id),
      participant.division_id && divisionName.get(participant.division_id),
    ]
      .filter(Boolean)
      .join(" / ");

  const topicsByClass = new Map(
    classes.map((entry) => [
      entry.id,
      topics.slice(entry.first_position - 1, entry.first_position - 1 + entry.topic_count),
    ]),
  );

  const topicsOf = (classId: string | null) => (classId && topicsByClass.get(classId)) || topics;

  const header = (key: SortKey, label: string, classNameValue = "") =>
    SortHeader(h, { label, sortKey: key, sorting, onSort, className: classNameValue });

  let root = h.div
    .attr("role", "table")
    .attr("aria-label", "Participants")
    .attr("aria-rowcount", String(total + 1))
    .class("group text-sm");

  if (grouped) {
    root = root.attr("data-grouped", "");
  }

  return root.children(
    h.div.attr("role", "rowgroup").children(
      h.div
        .attr("role", "row")
        .attr("aria-rowindex", "1")
        .class(`${columns} h-9 border-b border-border bg-page text-xs font-medium text-muted-foreground`)
        .children(
          header("reference", "No."),
          header("name", "Participant"),
          h.span.attr("role", "columnheader").class("max-xl:hidden").children("Email"),
          grouped
            ? h.span
                .attr("role", "columnheader")
                .class("max-sm:hidden")
                .children(
                  classes.length > 0 && divisions.length > 0
                    ? "Class / Division"
                    : classes.length > 0
                      ? "Class"
                      : "Division",
                )
            : null,
          header("topics", "Topics"),
          h.span.attr("role", "columnheader").class("max-sm:hidden").children("Status"),
          header("last_submitted_at", "Latest upload", "justify-self-end max-sm:hidden"),
        ),
    ),
    h.div.attr("role", "rowgroup").children(
      ...participants.map((participant, index) =>
        Row(h, {
          rowIndex: first + index + 2,
          orgSlug,
          participant,
          competition,
          group: grouped ? groupOf(participant) : null,
          topics: topicsOf(participant.class_id),
          live,
          now,
        }),
      ),
    ),
  );
};

const SortHeader = <M>(
  h: Html.H<M>,
  opts: {
    readonly label: string;
    readonly sortKey: SortKey;
    readonly sorting: ParticipantSorting;
    readonly onSort: (sorting: ParticipantSorting) => M;
    readonly className: string;
  },
) => {
  const { label, sortKey, sorting, onSort, className } = opts;
  const descending = sorting.startsWith("-");
  const active = sorting === sortKey || sorting === `-${sortKey}`;
  const Arrow = descending ? IconArrowDown : IconArrowUp;
  let cell = h.span.attr("role", "columnheader");

  if (active) {
    cell = cell.attr("aria-sort", descending ? "descending" : "ascending");
  }

  if (className) {
    cell = cell.class(className);
  }

  return cell.children(
    UiButton(h, {
      variant: "ghost",
      class: `-mx-1.5 h-7 gap-1 px-1.5 text-xs font-medium ${active ? "text-foreground" : "text-muted-foreground"}`,
      onClick: onSort(active && !descending ? `-${sortKey}` : sortKey),
      children: [label, active ? Arrow(h, { class: "size-3.5" }) : null],
    }),
  );
};

const Row = <M>(
  h: Html.H<M>,
  opts: {
    readonly rowIndex: number;
    readonly orgSlug: string;
    readonly participant: Participant;
    readonly competition: Competition;
    readonly group: string | null;
    readonly topics: ReadonlyArray<Topic>;
    readonly live: boolean;
    readonly now: Date;
  },
) => {
  const { rowIndex, orgSlug, participant, competition, group, topics, live, now } = opts;
  const done = participant.topics.filter((status) => status === "done").length;
  const last = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;
  const displayName = fullName(participant);

  const href = AppRoute.EventParticipant.href({
    params: {
      orgSlug,
      eventSlug: competition.slug,
      participantId: participant.id,
    },
  });

  return h.div
    .key(participant.id)
    .attr("role", "row")
    .attr("aria-rowindex", String(rowIndex))
    .class(
      `${columns} relative min-h-10 border-b border-border py-2 [contain-intrinsic-size:auto_2.5rem] [content-visibility:auto] last:border-0 hover:bg-muted/40 has-[a:focus-visible]:outline-2 has-[a:focus-visible]:-outline-offset-2 has-[a:focus-visible]:outline-ring`,
    )
    .children(
      h.span
        .attr("role", "cell")
        .class("font-mono text-xs tabular-nums")
        .children(formatReference(competition, participant.reference)),
      h.span
        .attr("role", "cell")
        .class("flex min-w-0 items-center gap-1.5")
        .children(
          h.a
            .attr("href", href)
            .class("min-w-0 truncate font-medium no-underline outline-none after:absolute after:inset-0")
            .children(displayName || participant.email),
          participant.note !== ""
            ? h.span
                .attr("title", participant.note)
                .attr("aria-label", `Team note: ${participant.note}`)
                .class("relative z-10 inline-flex shrink-0 text-muted-foreground")
                .children(IconMessage(h, { size: 14, stroke: 1.9 }))
            : null,
        ),
      h.span
        .attr("role", "cell")
        .class("truncate text-muted-foreground max-xl:hidden")
        .children(displayName ? participant.email : null),
      group !== null ? h.span.attr("role", "cell").class("truncate max-sm:hidden").children(group) : null,
      h.span
        .attr("role", "cell")
        .class("flex items-center gap-3")
        .children(
          participant.status === "not_registered"
            ? // One plain bar, not segments: until they register they may still pick a class with fewer topics.
              h.span
                .attr("aria-hidden", "true")
                .class("me-[calc(5ch+0.75rem)] h-1 min-w-0 flex-1 rounded-[1px] bg-muted-foreground/18")
            : participant.topics.length > 0
              ? h.div.style({ display: "contents" }).children(
                  h.span
                    .attr("aria-hidden", "true")
                    .class("h-1 min-w-0 flex-1 rounded-[1px]")
                    .style({ backgroundImage: topicStripe(participant.topics) }),
                  h.span
                    .class("min-w-[5ch] text-end font-mono text-xs whitespace-nowrap tabular-nums")
                    .children(
                      String(done),
                      h.span.class("text-muted-foreground").children(`/${participant.topics.length}`),
                    ),
                )
              : null,
        ),
      h.span
        .attr("role", "cell")
        .class("min-w-0 max-sm:hidden")
        .children(Status(h, { participant, topics, sequence: competition.topics_in_sequence, now })),
      h.span
        .attr("role", "cell")
        .class("text-end whitespace-nowrap tabular-nums max-sm:hidden")
        .children(
          // "6 months ago" on every row says nothing once it's over, so the clock time takes over.
          last
            ? h.time
                .attr("datetime", last.toISOString())
                .attr("title", formatIn(last, competition.time_zone))
                .class("tabular-nums")
                .children(
                  live
                    ? formatDistanceStrict(last, now, { addSuffix: true })
                    : dateTime(last, competition.time_zone, now),
                )
            : "—",
        ),
    );
};

const timeLeft = (until: Date, now: Date) => {
  const minutes = Math.ceil((until.getTime() - now.getTime()) / 60_000);

  if (minutes < 60) {
    return `${minutes} min left`;
  }

  const hours = Math.floor(minutes / 60);

  return minutes % 60 === 0 ? `${hours} h left` : `${hours} h ${minutes % 60} min left`;
};

// The pill carries the state, and the text after it what they're on: the topic in a sequence, or how many are open,
// and how long they have.
const Status = <M>(
  h: Html.H<M>,
  opts: {
    readonly participant: Participant;
    readonly topics: ReadonlyArray<Topic>;
    readonly sequence: boolean;
    readonly now: Date;
  },
) => {
  const { participant, topics, sequence, now } = opts;
  const state = participant.status;
  const missed = state === "finished" ? participant.topics.filter((status) => status === "missed").length : 0;
  const open = participant.topics.flatMap((status, index) => (status === "open" ? [index] : []));
  const until = participant.open_until ? new Date(participant.open_until) : null;
  const soon = until !== null && until.getTime() - now.getTime() < 10 * 60_000;
  const current = topics[open[0] ?? -1];

  return h.span.class("flex min-w-0 items-center gap-2").children(
    missed > 0
      ? StatusPill(h, { tone: "warning", children: `${missed} missed` })
      : StatusPill(h, {
          tone: stateTones[state],
          children: participantStates.find((entry) => entry.value === state)?.label ?? "",
        }),
    Match.value(participant.validation_status).pipe(
      Match.when("flagged", () =>
        StatusPill(h, {
          tone: "warning",
          children: participant.validation_flag_count > 1 ? `${participant.validation_flag_count} flags` : "Flagged",
        }),
      ),
      Match.when("unverified", () => StatusPill(h, { tone: "warning", children: "No EXIF" })),
      Match.orElse(() => null),
    ),
    state === "not_registered" || state === "finished" || open.length === 0
      ? null
      : h.span
          .class("flex min-w-0 items-baseline gap-2")
          .children(
            h.span
              .class("min-w-0 truncate")
              .children(
                sequence && current
                  ? h.div
                      .style({ display: "contents" })
                      .children(
                        h.span
                          .class("me-1.5 font-mono text-xs text-muted-foreground")
                          .children(position(current.position)),
                        current.name,
                      )
                  : `${open.length} open`,
              ),
            until && until > now
              ? h.span
                  .class(
                    `shrink-0 text-xs whitespace-nowrap ${soon ? "text-golden-hour-ink" : "text-muted-foreground"}`,
                  )
                  .children(timeLeft(until, now))
              : null,
          ),
  );
};

type PageEntry = number | "ellipsis-start" | "ellipsis-end";

const pageItems = (count: number, page: number): ReadonlyArray<PageEntry> => {
  if (count <= 7) {
    return Array.from({ length: count }, (_, index) => index + 1);
  }

  const start = Math.max(2, Math.min(page - 1, count - 4));
  const end = Math.min(count - 1, Math.max(page + 1, 5));
  const items: Array<PageEntry> = [1];

  if (start > 2) {
    items.push("ellipsis-start");
  }

  for (let current = start; current <= end; current += 1) {
    items.push(current);
  }

  if (end < count - 1) {
    items.push("ellipsis-end");
  }

  items.push(count);

  return items;
};

export const Pages = <M>(
  h: Html.H<M>,
  opts: {
    readonly count: number;
    readonly page: number;
    readonly onPageChange: (page: number) => M;
  },
) => {
  const { count, page, onPageChange } = opts;
  const items = pageItems(count, page);
  const hasPrevious = page > 1;
  const hasNext = page < count;

  let prevBtn = h.button.attr("type", "button").attr("data-slot", "pagination-previous").class("size-8 p-0");

  if (!hasPrevious) {
    prevBtn = prevBtn.disabled(true).attr("data-disabled", "");
  } else {
    prevBtn = prevBtn.on("click", onPageChange(page - 1));
  }

  let nextBtn = h.button.attr("type", "button").attr("data-slot", "pagination-next").class("size-8 p-0");

  if (!hasNext) {
    nextBtn = nextBtn.disabled(true).attr("data-disabled", "");
  } else {
    nextBtn = nextBtn.on("click", onPageChange(page + 1));
  }

  return h.nav
    .attr("aria-label", "Pages")
    .attr("data-slot", "pagination")
    .children(
      h.ul
        .attr("data-slot", "pagination-list")
        .class("flex items-center gap-1")
        .children(
          h.li
            .key("previous")
            .attr("data-slot", "pagination-item")
            .children(
              prevBtn.children(
                IconChevronLeft(h, { class: "size-4" }),
                h.span.class("sr-only").children("Previous page"),
              ),
            ),
          ...items.map((item) => {
            if (item === "ellipsis-start" || item === "ellipsis-end") {
              return h.li
                .key(item)
                .attr("data-slot", "pagination-item")
                .children(
                  h.span
                    .attr("data-slot", "pagination-ellipsis")
                    .attr("aria-hidden", "true")
                    .class("px-1 text-muted-foreground"),
                );
            }

            const current = item === page;

            let linkBtn = h.button
              .attr("type", "button")
              .attr("data-slot", "pagination-link")
              .class("h-8 min-w-8 px-2 font-mono text-xs")
              .on("click", onPageChange(item));

            if (current) {
              linkBtn = linkBtn.attr("aria-current", "page").attr("data-current", "");
            }

            return h.li
              .key(String(item))
              .attr("data-slot", "pagination-item")
              .children(linkBtn.children(String(item)));
          }),
          h.li
            .key("next")
            .attr("data-slot", "pagination-item")
            .children(
              nextBtn.children(h.span.class("sr-only").children("Next page"), IconChevronRight(h, { class: "size-4" })),
            ),
        ),
    );
};
