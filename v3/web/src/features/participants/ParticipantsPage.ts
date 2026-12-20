import { sheetDimensionsOf } from "@blikka/photos/contactSheet";
import { ValidationStatus } from "@blikka/photos/validate";
import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as HtmlCommand from "effect/ui/html/HtmlCommand";
import * as HtmlSubscription from "effect/ui/html/HtmlSubscription";
import * as Router from "effect/ui/Router";
import * as Subscription from "effect/ui/Subscription";
import * as UiSchema from "effect/ui/UiSchema";
import { ClassesQuery } from "@/api/classes.ts";
import { trustedJson } from "@/api/client.ts";
import { CompetitionQuery } from "@/api/competitions.ts";
import {
  CompetitionContactSheetsQuery,
  GenerateCompetitionContactSheets,
  paperSizeLabel,
} from "@/api/contactSheets.ts";
import { DivisionsQuery } from "@/api/divisions.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import {
  PAGE_SIZE,
  type ParticipantSearch,
  type ParticipantSorting,
  type ParticipantStatus,
  ParticipantsQuery,
} from "@/api/participants.ts";
import { TopicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { IconSearch, IconUsers } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { SearchField } from "@/components/SearchField.ts";
import { UiButton, UiLinkButton } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { plural } from "@/lib/format.ts";
import { whileLive } from "@/lib/live.ts";
import { NowShared } from "@/lib/now.ts";
import { clock } from "@/lib/timeZone.ts";
import { AppRoute } from "@/routes/routes.ts";
import { AddParticipant } from "./AddParticipant.ts";
import { ALL, GroupFilter, StatusFilter, ValidationFilter, type ValidationFilterOption } from "./ParticipantFilters.ts";
import { Pages, ParticipantsTable } from "./ParticipantsTable.ts";
import { participantStates } from "./participantState.ts";

const SearchInputRef = Html.ref("ParticipantsSearchInput", "input");

const ParticipantStatusSchema = Schema.Literals(["not_registered", "not_started", "working", "finished"]);

const ParticipantSortingSchema = Schema.Literals([
  "reference",
  "-reference",
  "name",
  "-name",
  "topics",
  "-topics",
  "last_submitted_at",
  "-last_submitted_at",
]);

const RefreshParticipants = Command.make(
  "participants/Refresh",
  {
    args: {
      competitionId: Schema.String,
      search: trustedJson<ParticipantSearch>(),
    },
  },
  ({ competitionId, search }) =>
    ParticipantsQuery.invalidate({ competitionId, search }).pipe(Effect.as(Component.noop)),
);

const RefreshCompetitionContactSheets = Command.make(
  "participants/RefreshContactSheets",
  {
    args: {
      competitionId: Schema.String,
    },
  },
  ({ competitionId }) => CompetitionContactSheetsQuery.invalidate({ competitionId }).pipe(Effect.as(Component.noop)),
);

const RetryParticipantsPage = Command.make(
  "participants/RetryPage",
  {
    args: {
      organizationId: Schema.String,
      competitionId: Schema.String,
      search: trustedJson<ParticipantSearch>(),
    },
  },
  ({ organizationId, competitionId, search }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        ParticipantsQuery.invalidate({ competitionId, search }),
        TopicsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        DivisionsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 8 },
    ).pipe(Effect.as(Component.noop)),
);

const ParticipantsPageMessage = UiSchema.TaggedEnum({
  TypedSearch: { value: Schema.String },
  SyncedQuery: { query: Schema.String },
  CommitSearch: { value: Schema.String },
  ChangedStatus: { status: Schema.NullOr(ParticipantStatusSchema) },
  ChangedValidation: { status: Schema.NullOr(ValidationStatus) },
  ChangedClass: { classId: Schema.NullOr(Schema.String) },
  ChangedDivision: { divisionId: Schema.NullOr(Schema.String) },
  ChangedSorting: { sorting: ParticipantSortingSchema },
  ChangedPage: { page: Schema.Number },
  FocusSearch: {},
  ClickedGenerateSheets: { onlyFailed: Schema.Boolean, onlyStale: Schema.Boolean },
  QueuedSheets: { queued: Schema.Number },
  FailedGenerateSheets: {},
  TickContactSheets: {},
  TickPoll: {},
  Retry: {},
});

type ParticipantSearchPatch = {
  readonly [K in keyof ParticipantSearch]?: ParticipantSearch[K] | undefined;
};

const patchSearch = (
  organizationId: string,
  competitionId: string,
  patch: ParticipantSearchPatch,
  history: "push" | "replace" = "replace",
) =>
  Router.PatchSearch.make({
    route: AppRoute.EventParticipants({
      params: { organizationId, competitionId },
      search: {},
    }),
    patch,
    history,
    scroll: false,
  }).pipe(Command.asNoop);

export const ParticipantsPage = Html.component({
  name: "ParticipantsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
    search: trustedJson<ParticipantSearch>(),
  }),
  model: Schema.Struct({
    typed: Schema.String,
  }),
  message: ParticipantsPageMessage,
  reads: {
    now: NowShared,
  },
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    participants: {
      query: ParticipantsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId, search: props.search }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    divisions: {
      query: DivisionsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    contactSheets: {
      query: CompetitionContactSheetsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: ($) => ({
    typed: $.props.search.query ?? "",
  }),
  onPropsChange: (next, previous) =>
    next.search.query !== previous.search.query
      ? ParticipantsPageMessage.SyncedQuery({ query: next.search.query ?? "" })
      : undefined,
  update: {
    TypedSearch: ($, { value }) => $.evolve({ typed: value }),
    SyncedQuery: ($, { query }) => $.evolve({ typed: query }),
    CommitSearch: ($, { value }) => {
      const trimmed = value.trim();
      const query = trimmed === "" ? undefined : trimmed;

      return $.run(patchSearch($.props.organizationId, $.props.competitionId, { page: undefined, query }));
    },
    ChangedStatus: ($, { status }) =>
      $.run(
        patchSearch($.props.organizationId, $.props.competitionId, {
          page: undefined,
          status: status ?? undefined,
        }),
      ),
    ChangedValidation: ($, { status }) =>
      $.run(
        patchSearch($.props.organizationId, $.props.competitionId, {
          page: undefined,
          validation_status: status ?? undefined,
        }),
      ),
    ChangedClass: ($, { classId }) =>
      $.run(
        patchSearch($.props.organizationId, $.props.competitionId, {
          page: undefined,
          class_id: classId ?? undefined,
        }),
      ),
    ChangedDivision: ($, { divisionId }) =>
      $.run(
        patchSearch($.props.organizationId, $.props.competitionId, {
          page: undefined,
          division_id: divisionId ?? undefined,
        }),
      ),
    ChangedSorting: ($, { sorting }) =>
      $.run(
        patchSearch($.props.organizationId, $.props.competitionId, {
          page: undefined,
          sorting: sorting === "reference" ? undefined : sorting,
        }),
      ),
    ChangedPage: ($, { page }) =>
      $.run(
        patchSearch($.props.organizationId, $.props.competitionId, { page: page === 1 ? undefined : page }, "push"),
      ),
    FocusSearch: ($) => $.run(HtmlCommand.focus(SearchInputRef, () => Component.noop)),
    ClickedGenerateSheets: ($, { onlyFailed, onlyStale }) =>
      $.run(
        GenerateCompetitionContactSheets.make({
          competitionId: $.props.competitionId,
          onlyFailed,
          onlyStale,
        }).pipe(
          Command.match({
            onSuccess: ({ queued }) => ParticipantsPageMessage.QueuedSheets({ queued }),
            onFailure: () => ParticipantsPageMessage.FailedGenerateSheets(),
          }),
        ),
      ),
    QueuedSheets: ($, { queued }) =>
      $.run(
        toastSuccess(queued > 0 ? `Queued ${plural(queued, "contact sheet")}` : "No eligible participants to queue"),
      ),
    FailedGenerateSheets: ($) => $.run(toastError("Couldn't start contact sheet generation. Try again.")),
    TickContactSheets: ($) =>
      $.run(
        RefreshCompetitionContactSheets.make({
          competitionId: $.props.competitionId,
        }),
      ),
    TickPoll: ($) => $.run(RefreshParticipants.make({ competitionId: $.props.competitionId, search: $.props.search })),
    Retry: ($) =>
      $.run(
        RetryParticipantsPage.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
          search: $.props.search,
        }),
      ),
  },
  subscriptions: ({ model, props, queries }) => {
    const competition = AsyncResult.isSuccess(queries.competition) ? queries.competition.value : null;
    const liveInterval = competition ? whileLive(competition) : undefined;
    const currentQuery = props.search.query ?? "";
    const pendingQuery = model.typed.trim();
    const needsDebounce = pendingQuery !== currentQuery;

    const sheetsInFlight =
      AsyncResult.isSuccess(queries.contactSheets) &&
      queries.contactSheets.value.pending + queries.contactSheets.value.rendering > 0;

    return [
      HtmlSubscription.shortcuts([{ key: "/", message: ParticipantsPageMessage.FocusSearch() }], {
        preventDefault: true,
      }),
      needsDebounce &&
        Subscription.make("debounce-search", model.typed, (value) =>
          Stream.fromEffect(Effect.sleep("250 millis")).pipe(
            Stream.as(ParticipantsPageMessage.CommitSearch({ value })),
          ),
        ),
      sheetsInFlight &&
        Subscription.make("competition-contact-sheets-poll", props.competitionId, () =>
          Stream.tick("2 seconds").pipe(Stream.drop(1), Stream.as(ParticipantsPageMessage.TickContactSheets())),
        ),
      liveInterval !== undefined &&
        Subscription.make("participants-live-poll", props.competitionId, () =>
          Stream.tick(liveInterval).pipe(Stream.drop(1), Stream.as(ParticipantsPageMessage.TickPoll())),
        ),
    ];
  },
  view: (h, model) => {
    const { organization, competition, participants, topics, classes, divisions } = h.queries;

    if (
      AsyncResult.isFailure(organization) ||
      AsyncResult.isFailure(competition) ||
      AsyncResult.isFailure(participants) ||
      AsyncResult.isFailure(topics) ||
      AsyncResult.isFailure(classes) ||
      AsyncResult.isFailure(divisions)
    ) {
      return RouteError(h, ParticipantsPageMessage.Retry());
    }

    if (
      !AsyncResult.isSuccess(organization) ||
      !AsyncResult.isSuccess(competition) ||
      !AsyncResult.isSuccess(participants) ||
      !AsyncResult.isSuccess(topics) ||
      !AsyncResult.isSuccess(classes) ||
      !AsyncResult.isSuccess(divisions)
    ) {
      return RoutePending(h);
    }

    const org = organization.value;
    const event = competition.value;
    const result = participants.value;
    const dataUpdatedAt = participants.timestamp;
    const topicItems = topics.value;
    const classItems = classes.value;
    const divisionItems = divisions.value;
    const { search } = h.props;
    const canWrite = org.permissions.includes("participants:write");
    const now = new Date(h.reads.now);
    const live = competitionStatus(event, now) === "Live";
    const page = search.page ?? 1;

    // The status counts follow the class and division picked, so they answer "how many juniors have finished".
    const inGroups = Object.values(result.statuses).reduce((sum, count) => sum + count, 0);
    const empty = inGroups === 0 && !search.class_id && !search.division_id;
    const { total_count: total, max_page: pages } = result.pagination;
    const clampedPage = Math.min(page, Math.max(pages, 1));
    const first = (clampedPage - 1) * PAGE_SIZE;

    const statusOptions: ReadonlyArray<{
      readonly value: ParticipantStatus | typeof ALL;
      readonly label: string;
      readonly count: number;
    }> = [
      { value: ALL, label: "All statuses", count: inGroups },
      ...participantStates.flatMap((state) =>
        // Only events that add people in advance have anyone waiting to register.
        state.value !== "not_registered" || result.statuses.not_registered > 0 || search.status === "not_registered"
          ? [{ value: state.value, label: state.label, count: result.statuses[state.value] }]
          : [],
      ),
    ];

    const hasValidationRules = event.validation_rules.some((rule) => rule.enabled);

    const validationOptions: ReadonlyArray<ValidationFilterOption> = [
      { value: ALL, label: "All checks", count: inGroups },
      { value: "flagged", label: "Flagged", count: result.validation_statuses.flagged },
      { value: "unverified", label: "Missing EXIF", count: result.validation_statuses.unverified },
      { value: "passed", label: "Passed", count: result.validation_statuses.passed },
    ];

    const sorting: ParticipantSorting = search.sorting ?? "reference";
    const sheetSummary = AsyncResult.isSuccess(h.queries.contactSheets) ? h.queries.contactSheets.value : null;
    const sheetTotal = sheetSummary?.total_eligible ?? 0;
    const sheetReady = sheetSummary?.ready ?? 0;
    const sheetStale = sheetSummary?.stale ?? 0;
    const sheetCurrentReady = Math.max(0, sheetReady - sheetStale);
    const sheetInFlight = (sheetSummary?.pending ?? 0) + (sheetSummary?.rendering ?? 0);
    const sheetFailed = sheetSummary?.failed ?? 0;
    const segmentCount = Math.min(24, Math.max(1, sheetTotal));
    const filledSegments = sheetTotal > 0 ? Math.round((sheetCurrentReady / sheetTotal) * segmentCount) : 0;

    const allSheetsReady =
      sheetTotal > 0 && sheetCurrentReady >= sheetTotal && sheetInFlight === 0 && sheetFailed === 0 && sheetStale === 0;

    const sheetDims = sheetSummary ? sheetDimensionsOf(sheetSummary.config) : null;

    const contactSheetsHref = AppRoute.EventContactSheets.href({
      params: { organizationId: event.organization_id, competitionId: event.id },
    });

    return h.div.style({ display: "contents" }).children(
      PageHeader(h, {
        title: "Participants",
        count: inGroups,
        actions: canWrite
          ? AddParticipant(h, {
              key: `add-participant-${event.id}`,
              props: { competition: event, classes: classItems, divisions: divisionItems },
            })
          : undefined,
      }),
      canWrite && sheetSummary !== null && sheetTotal > 0
        ? Card(h, {
            class: "flex flex-col gap-3 px-4 py-3.5",
            children: [
              h.div.class("flex flex-wrap items-center justify-between gap-3").children(
                h.div
                  .class("flex flex-col gap-0.5")
                  .children(
                    h.div
                      .class("flex flex-wrap items-center gap-2")
                      .children(
                        h.span.class("text-sm font-medium text-foreground").children("Printable contact sheets"),
                        h.span
                          .class("font-mono text-xs text-muted-foreground tabular-nums")
                          .children(
                            `${sheetCurrentReady} / ${sheetTotal} current${sheetInFlight > 0 ? ` · ${sheetInFlight} rendering` : ""}${sheetStale > 0 ? ` · ${sheetStale} outdated` : ""}${sheetFailed > 0 ? ` · ${sheetFailed} failed` : ""}`,
                          ),
                      ),
                    h.p
                      .class("text-xs text-muted-foreground")
                      .children(
                        `${paperSizeLabel(sheetSummary.config.preset)}${sheetDims ? ` (${sheetDims.width}×${sheetDims.height} px)` : ""} · 300 DPI PDFs saved for download.`,
                      ),
                  ),
                h.div.class("flex flex-wrap items-center gap-2").children(
                  UiLinkButton(h, {
                    href: contactSheetsHref,
                    variant: "ghost",
                    class: "h-8 px-3 text-xs",
                    children: "Customize style",
                  }),
                  sheetStale > 0
                    ? UiButton(h, {
                        variant: "outline",
                        class: "h-8 px-3 text-xs",
                        disabled: h.isRunning(GenerateCompetitionContactSheets) || sheetInFlight > 0,
                        onClick: ParticipantsPageMessage.ClickedGenerateSheets({ onlyFailed: false, onlyStale: true }),
                        children: `Update ${sheetStale} outdated`,
                      })
                    : null,
                  sheetFailed > 0
                    ? UiButton(h, {
                        variant: "outline",
                        class: "h-8 px-3 text-xs",
                        disabled: h.isRunning(GenerateCompetitionContactSheets) || sheetInFlight > 0,
                        onClick: ParticipantsPageMessage.ClickedGenerateSheets({ onlyFailed: true, onlyStale: false }),
                        children: `Retry ${sheetFailed} failed`,
                      })
                    : null,
                  UiButton(h, {
                    variant: sheetReady > 0 ? "outline" : "solid",
                    class: "h-8 px-3 text-xs",
                    disabled: h.isRunning(GenerateCompetitionContactSheets) || sheetInFlight > 0,
                    onClick: ParticipantsPageMessage.ClickedGenerateSheets({ onlyFailed: false, onlyStale: false }),
                    children: h.isRunning(GenerateCompetitionContactSheets)
                      ? "Queuing…"
                      : sheetInFlight > 0
                        ? "Rendering…"
                        : sheetReady > 0
                          ? "Regenerate all"
                          : "Generate all",
                  }),
                ),
              ),
              sheetReady > 0 || sheetInFlight > 0
                ? h.ol
                    .attr("aria-label", "Contact sheet generation progress")
                    .class("flex items-center gap-1")
                    .children(
                      ...Array.from({ length: segmentCount }, (_, index) =>
                        h.li
                          .key(String(index))
                          .class(
                            `h-1 flex-1 rounded-full ${
                              index < filledSegments
                                ? allSheetsReady
                                  ? "bg-leaf"
                                  : "bg-foreground"
                                : "bg-foreground/12"
                            }`,
                          ),
                      ),
                    )
                : null,
            ],
          })
        : null,
      !empty
        ? h.div.class("flex flex-wrap items-center gap-2").children(
            SearchField(h, {
              ref: SearchInputRef,
              label: "Find by number, name or email",
              value: model.typed,
              onChange: (value) => ParticipantsPageMessage.TypedSearch({ value }),
              shortcut: "/",
              class: "flex-1 basis-full sm:basis-64",
            }),
            StatusFilter(h, {
              key: "status-filter",
              props: {
                options: statusOptions,
                value: search.status ?? ALL,
              },
              onEmit: {
                Changed: ({ value }) => ParticipantsPageMessage.ChangedStatus({ status: value }),
              },
            }),
            hasValidationRules || search.validation_status
              ? ValidationFilter(h, {
                  key: "validation-filter",
                  props: {
                    options: validationOptions,
                    value: search.validation_status ?? ALL,
                  },
                  onEmit: {
                    Changed: ({ value }) => ParticipantsPageMessage.ChangedValidation({ status: value }),
                  },
                })
              : null,
            classItems.length > 0
              ? GroupFilter(h, {
                  key: "class-filter",
                  props: {
                    label: "Class",
                    all: "All classes",
                    none: "No class",
                    items: classItems,
                    value: search.class_id ?? ALL,
                  },
                  onEmit: {
                    Changed: ({ value }) => ParticipantsPageMessage.ChangedClass({ classId: value }),
                  },
                })
              : null,
            divisionItems.length > 0
              ? GroupFilter(h, {
                  key: "division-filter",
                  props: {
                    label: "Division",
                    all: "All divisions",
                    none: "No division",
                    items: divisionItems,
                    value: search.division_id ?? ALL,
                  },
                  onEmit: {
                    Changed: ({ value }) => ParticipantsPageMessage.ChangedDivision({ divisionId: value }),
                  },
                })
              : null,
            live
              ? h.span
                  .class("ms-auto shrink-0 ps-2 text-xs text-muted-foreground max-sm:hidden")
                  .children(
                    "Updated ",
                    h.time
                      .attr("datetime", new Date(dataUpdatedAt).toISOString())
                      .children(clock(new Date(dataUpdatedAt), event.time_zone)),
                  )
              : null,
          )
        : null,
      Card(h, {
        class: "overflow-hidden",
        children: empty
          ? EmptyState(h, {
              icon: IconUsers,
              title: "No one has registered yet",
              description: event.published_at
                ? "Participants show up here as they register. Share the event page to get them in."
                : "Publish the event in Configuration to let participants register.",
            })
          : result.items.length === 0
            ? EmptyState(h, {
                icon: IconSearch,
                title: "No one matches",
                description: "Try another number, name or filter.",
              })
            : ParticipantsTable(h, {
                participants: result.items,
                first,
                total,
                competition: event,
                topics: topicItems,
                classes: classItems,
                divisions: divisionItems,
                sorting,
                onSort: (next) => ParticipantsPageMessage.ChangedSorting({ sorting: next }),
                live,
                now,
              }),
      }),
      total > 0
        ? h.div.class("flex flex-wrap items-center justify-between gap-3").children(
            h.p
              .class("font-mono text-xs text-muted-foreground tabular-nums")
              .children(`${first + 1}–${Math.min(first + PAGE_SIZE, total)} of ${total}`),
            pages > 1
              ? Pages(h, {
                  count: pages,
                  page: clampedPage,
                  onPageChange: (next) => ParticipantsPageMessage.ChangedPage({ page: next }),
                })
              : null,
          )
        : null,
    );
  },
});
