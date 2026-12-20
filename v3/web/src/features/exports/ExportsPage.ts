import * as Effect from "effect/Effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Component from "effect/ui/Component";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import { type Class, ClassesQuery } from "@/api/classes.ts";
import { ApiError, errorText, trustedJson } from "@/api/client.ts";
import { type Competition, CompetitionQuery } from "@/api/competitions.ts";
import { CompetitionExportsQuery, type ExportSummary, RevokeExport } from "@/api/exports.ts";
import { OrganizationQuery } from "@/api/organizations.ts";
import { type Round, RoundsQuery } from "@/api/rounds.ts";
import { type Topic, TopicsQuery } from "@/api/topics.ts";
import { Card } from "@/components/Card.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { EmptyState } from "@/components/EmptyState.ts";
import { IconDownload, IconPlus, IconTrash } from "@/components/icons.ts";
import { PageHeader } from "@/components/PageHeader.ts";
import { RouteError, RoutePending } from "@/components/RouteStates.ts";
import { StatusPill } from "@/components/StatusPill.ts";
import { UiButton } from "@/components/ui/kit.ts";
import { toastError, toastSuccess } from "@/components/ui/toast.ts";
import { formatRelative, plural } from "@/lib/format.ts";
import { NowShared } from "@/lib/now.ts";
import { CreateExportDialog } from "./CreateExportDialog.ts";
import {
  describeExportIncludes,
  describeExportScope,
  formatExportBytes,
  isExportExpired,
  isExportExpiringSoon,
  layoutLabel,
} from "./ExportsPage.logic.ts";

const formatShortDate = (iso: string): string => {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return iso;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
};

const RetryExportsCommand = Command.make(
  "exports/RetryPage",
  { args: { organizationId: Schema.String, competitionId: Schema.String } },
  ({ organizationId, competitionId }) =>
    Effect.all(
      [
        OrganizationQuery.invalidate({ id: organizationId }),
        CompetitionQuery.invalidate({ id: competitionId }),
        CompetitionExportsQuery.invalidate({ competitionId }),
        ClassesQuery.invalidate({ competitionId }),
        TopicsQuery.invalidate({ competitionId }),
        RoundsQuery.invalidate({ competitionId }),
      ],
      { discard: true, concurrency: 4 },
    ).pipe(Effect.as(Component.noop)),
);

const ExportWorkbenchMessage = UiSchema.TaggedEnum({
  SetCreateOpen: { open: Schema.Boolean },
  AskRevoke: { exportId: Schema.String },
  SetRevokeOpen: { open: Schema.Boolean },
  ConfirmRevoke: {},
  Revoked: {},
  RevokeFailed: { error: ApiError },
});

const ExportWorkbenchModel = Schema.Struct({
  createOpen: Schema.Boolean,
  revokeId: Schema.NullOr(Schema.String),
  revoking: Schema.Boolean,
  revokeError: Schema.NullOr(Schema.String),
});

const TABLE_COLUMNS =
  "lg:grid lg:grid-cols-[minmax(160px,1.25fr)_minmax(120px,0.85fr)_minmax(140px,1.1fr)_150px_108px_132px_84px] lg:items-center lg:gap-4";

export const ExportWorkbench = Html.component({
  name: "ExportWorkbench",
  props: Schema.Struct({
    competition: trustedJson<Competition>(),
    exportsList: trustedJson<ReadonlyArray<ExportSummary>>(),
    classes: trustedJson<ReadonlyArray<Class>>(),
    topics: trustedJson<ReadonlyArray<Topic>>(),
    rounds: trustedJson<ReadonlyArray<Round>>(),
  }),
  model: ExportWorkbenchModel,
  message: ExportWorkbenchMessage,
  reads: {
    now: NowShared,
  },
}).make({
  init: () => ({
    createOpen: false,
    revokeId: null,
    revoking: false,
    revokeError: null,
  }),
  update: {
    SetCreateOpen: ($, { open }) => $.evolve({ createOpen: open }),
    AskRevoke: ($, { exportId }) => $.evolve({ revokeId: exportId, revokeError: null }),
    SetRevokeOpen: ($, { open }) =>
      open || $.model.revoking ? $.model : $.evolve({ revokeId: null, revokeError: null }),
    ConfirmRevoke: ($) => {
      if ($.model.revoking || $.model.revokeId === null) {
        return $.model;
      }

      return $.evolve({ revoking: true, revokeError: null }).run(
        RevokeExport.make({ id: $.model.revokeId }).pipe(
          Command.match({
            onSuccess: () => ExportWorkbenchMessage.Revoked(),
            onFailure: (error) => ExportWorkbenchMessage.RevokeFailed({ error }),
          }),
        ),
      );
    },
    Revoked: ($) =>
      $.evolve({
        revokeId: null,
        revoking: false,
        revokeError: null,
      }).run(toastSuccess("Export revoked")),
    RevokeFailed: ($, { error }) =>
      $.evolve({
        revoking: false,
        revokeError: errorText(
          error,
          {
            ExportNotFound: "This export was already revoked.",
            PermissionDenied: "You do not have permission to revoke exports.",
          },
          "Could not revoke export.",
        ),
      }).run(toastError("Could not revoke export")),
  },
  view: (h, model) => {
    const { competition, exportsList, classes, topics, rounds } = h.props;
    const nowMs = h.reads.now;
    const nowDate = new Date(nowMs);
    const revoking = model.revoking;
    const revokingTarget = model.revokeId ? exportsList.find((item) => item.id === model.revokeId) : undefined;
    const lookups = { classes, topics, rounds };
    const activeCount = exportsList.filter((item) => !isExportExpired(item, nowMs)).length;

    return h.div.class("flex flex-col gap-6").children(
      PageHeader(h, {
        title: "Exports",
        count: activeCount > 0 ? activeCount : undefined,
        description: "Freeze event photos into a resumable download for the Blikka CLI.",
        actions: UiButton(h, {
          variant: "solid",
          onClick: ExportWorkbenchMessage.SetCreateOpen({ open: true }),
          children: [IconPlus(h, { size: 15 }), "New export"],
        }),
      }),
      h.div.class("flex flex-col gap-3").children(
        Card(h, {
          class: "overflow-hidden",
          children:
            exportsList.length === 0
              ? EmptyState(h, {
                  icon: IconDownload,
                  title: "No active exports",
                  description:
                    "Create a snapshot to generate a one-time download command for the Blikka CLI. Snapshots expire after 7 days.",
                  children: UiButton(h, {
                    variant: "solid",
                    onClick: ExportWorkbenchMessage.SetCreateOpen({ open: true }),
                    children: [IconPlus(h, { size: 15 }), "New export"],
                  }),
                })
              : h.div.children(
                  h.div
                    .class(
                      `hidden h-9 border-b border-border bg-page px-4 text-xs font-medium text-muted-foreground ${TABLE_COLUMNS}`,
                    )
                    .children(
                      h.span.children("Export"),
                      h.span.children("Layout"),
                      h.span.children("Includes"),
                      h.span.children("Size"),
                      h.span.children("Last pulled"),
                      h.span.children("Expires"),
                      h.span.attr("aria-hidden", "true"),
                    ),
                  h.ul
                    .attr("aria-label", "Active exports")
                    .class("divide-y divide-border text-sm")
                    .children(
                      ...exportsList.map((item) => {
                        const expired = isExportExpired(item, nowMs);
                        const expiringSoon = isExportExpiringSoon(item, nowMs);
                        const includesLabel = describeExportIncludes(item);

                        return h.li
                          .key(item.id)
                          .class(
                            `flex flex-col gap-2 px-4 py-3 hover:bg-muted/35 lg:min-h-12 lg:py-2.5 ${TABLE_COLUMNS}`,
                          )
                          .children(
                            h.span
                              .class("min-w-0 truncate font-medium text-foreground")
                              .children(describeExportScope(item, lookups)),
                            h.span
                              .class("truncate text-muted-foreground")
                              .children(
                                h.span.class("me-1.5 text-xs lg:hidden").children("Layout:"),
                                layoutLabel(item.layout),
                              ),
                            h.span
                              .class("truncate text-muted-foreground")
                              .attr("title", includesLabel)
                              .children(h.span.class("me-1.5 text-xs lg:hidden").children("Includes:"), includesLabel),
                            h.span
                              .class("whitespace-nowrap tabular-nums text-foreground")
                              .children(
                                formatExportBytes(item.total_bytes),
                                h.span
                                  .class("text-muted-foreground")
                                  .children(` · ${plural(item.total_files, "file")}`),
                              ),
                            h.span
                              .class("whitespace-nowrap text-muted-foreground tabular-nums")
                              .attr(
                                "title",
                                item.last_accessed_at ? formatShortDate(item.last_accessed_at) : "Never pulled",
                              )
                              .children(
                                h.span.class("me-1.5 text-xs lg:hidden").children("Last pulled:"),
                                item.last_accessed_at ? formatRelative(item.last_accessed_at, nowDate) : "Never",
                              ),
                            h.div
                              .class("flex items-center")
                              .children(
                                expired
                                  ? StatusPill(h, { tone: "failure", children: "Expired" })
                                  : expiringSoon
                                    ? StatusPill(h, { tone: "warning", children: formatShortDate(item.expires_at) })
                                    : h.span
                                        .class("whitespace-nowrap text-muted-foreground tabular-nums")
                                        .children(
                                          h.span.class("me-1.5 text-xs lg:hidden").children("Expires:"),
                                          formatShortDate(item.expires_at),
                                        ),
                              ),
                            h.div.class("flex lg:justify-end").children(
                              UiButton(h, {
                                variant: "ghost",
                                class: "h-7.5 px-2 text-xs text-muted-foreground hover:text-destructive",
                                onClick: ExportWorkbenchMessage.AskRevoke({ exportId: item.id }),
                                children: [IconTrash(h, { size: 14 }), "Revoke"],
                              }),
                            ),
                          );
                      }),
                    ),
                ),
        }),
        exportsList.length > 0
          ? h.p
              .class("px-1 text-xs text-muted-foreground")
              .children("Snapshots expire automatically after 7 days. Revoking a token stops CLI access immediately.")
          : null,
      ),
      CreateExportDialog(h, {
        key: "create-export-dialog",
        props: {
          open: model.createOpen,
          competition,
          classes,
          topics,
          rounds,
        },
        onEmit: {
          Closed: () => ExportWorkbenchMessage.SetCreateOpen({ open: false }),
        },
      }),
      ConfirmDialogView(h, {
        key: "revoke-export-dialog",
        open: model.revokeId !== null,
        title: "Revoke export",
        description: revokingTarget
          ? `Revoke the token for ${describeExportScope(revokingTarget, lookups)} (${plural(revokingTarget.total_files, "file")})? Any running CLI download using this token will stop immediately.`
          : "Revoke this export token? Any running CLI download using this token will stop immediately.",
        action: "Revoke token",
        pending: revoking,
        error: model.revokeError,
        onOpenChange: (open) => ExportWorkbenchMessage.SetRevokeOpen({ open }),
        onConfirm: ExportWorkbenchMessage.ConfirmRevoke(),
      }),
    );
  },
});

const ExportsPageMessage = UiSchema.TaggedEnum({
  Retried: {},
});

export const ExportsPage = Html.component({
  name: "ExportsPage",
  props: Schema.Struct({
    organizationId: Schema.String,
    competitionId: Schema.String,
  }),
  model: Schema.Null,
  message: ExportsPageMessage,
  queries: {
    organization: {
      query: OrganizationQuery,
      args: ({ props }) => ({ id: props.organizationId }),
    },
    competition: {
      query: CompetitionQuery,
      args: ({ props }) => ({ id: props.competitionId }),
    },
    exportsList: {
      query: CompetitionExportsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    classes: {
      query: ClassesQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    topics: {
      query: TopicsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
    rounds: {
      query: RoundsQuery,
      args: ({ props }) => ({ competitionId: props.competitionId }),
    },
  },
}).make({
  init: () => null,
  update: {
    Retried: ($) =>
      $.run(
        RetryExportsCommand.make({
          organizationId: $.props.organizationId,
          competitionId: $.props.competitionId,
        }),
      ),
  },
  view: (h) =>
    AsyncResult.match(
      AsyncResult.all({
        organization: h.queries.organization,
        competition: h.queries.competition,
        exportsList: h.queries.exportsList,
        classes: h.queries.classes,
        topics: h.queries.topics,
        rounds: h.queries.rounds,
      }),
      {
        onInitial: () => RoutePending(h),
        onFailure: () => RouteError(h, ExportsPageMessage.Retried()),
        onSuccess: ({ value: { competition, exportsList, classes, topics, rounds } }) =>
          ExportWorkbench(h, {
            key: `exports-${competition.id}`,
            props: { competition, exportsList, classes, topics, rounds },
          }),
      },
    ),
});
