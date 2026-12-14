import * as Predicate from "effect/Predicate";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import * as Html from "effect/ui/html/Html";
import { Select } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import { type Class, CreateClass, DeleteClass, UpdateClass } from "@/api/classes.ts";
import { type ApiError, errorText, trustedJson } from "@/api/client.ts";
import type { Topic } from "@/api/topics.ts";
import { ConfirmDialogView } from "@/components/ConfirmDialog.ts";
import { FormDialogView } from "@/components/FormDialog.ts";
import { FormError } from "@/components/FormError.ts";
import { IconCheck, IconPlus } from "@/components/icons.ts";
import { UiButton, UiField, UiInput, UiTextarea } from "@/components/ui/kit.ts";
import { column, GroupRow, ListHeader } from "./GroupRow.ts";

type TopicName = Pick<Topic, "name">;

const dialogDescription = "Participants pick a class when they register, and get only its topics.";

export const classRange = (entry: Pick<Class, "first_position" | "topic_count">, topics: ReadonlyArray<TopicName>) => {
  const last = entry.first_position + entry.topic_count - 1;
  const first = topics[entry.first_position - 1];
  const final = topics[last - 1];
  const numbers = entry.topic_count === 1 ? `${last}` : `${entry.first_position}–${last}`;

  if (!first || !final) {
    return numbers;
  }

  return entry.topic_count === 1 ? `${numbers} · ${first.name}` : `${numbers} · ${first.name} to ${final.name}`;
};

const TopicSelect = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly label: string;
    readonly open: boolean;
    readonly value: number;
    readonly topics: ReadonlyArray<TopicName>;
    readonly onOpenChange: (open: boolean) => M;
    readonly onChange: (position: number) => M;
  },
) => {
  const items = opts.topics.map((topic, index) => ({
    value: String(index + 1),
    label: `${index + 1}. ${topic.name}`,
  }));

  return h.div
    .attr("data-slot", "field")
    .class("min-w-0 flex-1")
    .children(
      Select(h, {
        key: opts.key,
        props: {
          open: opts.open,
          value: String(opts.value),
          items,
        },
        onEmit: {
          RequestedOpen: () => opts.onOpenChange(true),
          RequestedClose: () => opts.onOpenChange(false),
          Picked: ({ value }) => {
            if (!Predicate.isString(value) || value === "") {
              return undefined;
            }

            const parsed = Number(value);

            return Number.isFinite(parsed) ? opts.onChange(parsed) : undefined;
          },
          Settled: () => undefined,
        },
        view: (select) => {
          let triggerEl = h.button.attr("data-slot", "select-trigger");

          if (select.open) {
            triggerEl = triggerEl.attr("data-open", "");
          }

          return h.div.style({ display: "contents" }).children(
            select.label(h.div.attr("data-slot", "field-label")).children(opts.label),
            select
              .trigger(triggerEl)
              .children(select.value(h.span.attr("data-slot", "select-value").class("truncate"))),
            select
              .positioner(
                h.div.style({
                  margin: "0",
                  border: "0",
                  padding: "0",
                  background: "transparent",
                  overflow: "visible",
                }),
              )
              .children(
                select.popup(h.div.attr("data-slot", "select-content")).children(
                  ...items.map((item) =>
                    select.item({ element: h.div.attr("data-slot", "select-item"), value: item.value }).children(
                      select.itemText(h.div).children(item.label),
                      select
                        .itemIndicator({
                          element: h.span.attr("data-slot", "select-item-indicator"),
                          value: item.value,
                        })
                        ?.children(IconCheck(h, { size: 14 })),
                    ),
                  ),
                ),
              ),
          );
        },
      }),
    );
};

const ClassFormMessage = UiSchema.TaggedEnum({
  UpdatedName: { name: Schema.String },
  UpdatedDescription: { description: Schema.String },
  SetFirstOpen: { open: Schema.Boolean },
  SetLastOpen: { open: Schema.Boolean },
  ChangedFirst: { first: Schema.Number },
  ChangedLast: { last: Schema.Number },
  Submitted: {},
  Saved: {},
  Failed: { message: Schema.String },
});

const ClassFormEvents = UiSchema.TaggedEnum({
  Done: {},
});

const ClassForm = Html.component({
  name: "ClassForm",
  props: Schema.Struct({
    competitionId: Schema.String,
    topics: trustedJson<ReadonlyArray<TopicName>>(),
    current: Schema.optional(trustedJson<Class>()),
  }),
  model: Schema.Struct({
    name: Schema.String,
    description: Schema.String,
    first: Schema.Number,
    last: Schema.Number,
    firstOpen: Schema.Boolean,
    lastOpen: Schema.Boolean,
    error: Schema.NullOr(Schema.String),
  }),
  message: ClassFormMessage,
  events: ClassFormEvents,
}).make({
  init: ($) => ({
    name: $.props.current?.name ?? "",
    description: $.props.current?.description ?? "",
    first: $.props.current?.first_position ?? 1,
    last: $.props.current ? $.props.current.first_position + $.props.current.topic_count - 1 : $.props.topics.length,
    firstOpen: false,
    lastOpen: false,
    error: null,
  }),
  update: {
    UpdatedName: ($, { name }) => $.evolve({ name, error: null }),
    UpdatedDescription: ($, { description }) => $.evolve({ description, error: null }),
    SetFirstOpen: ($, { open }) => $.evolve({ firstOpen: open }),
    SetLastOpen: ($, { open }) => $.evolve({ lastOpen: open }),
    ChangedFirst: ($, { first }) =>
      $.evolve({ first, last: Math.max(first, $.model.last), firstOpen: false, error: null }),
    ChangedLast: ($, { last }) =>
      $.evolve({ last, first: Math.min(last, $.model.first), lastOpen: false, error: null }),
    Submitted: ($) => {
      const body = {
        name: $.model.name.trim(),
        description: $.model.description.trim(),
        first_position: $.model.first,
        topic_count: $.model.last - $.model.first + 1,
      };

      if (!body.name || $.props.topics.length === 0) {
        return $.model;
      }

      const matcher = Command.match({
        onSuccess: () => ClassFormMessage.Saved(),
        onFailure: (cause: ApiError) =>
          ClassFormMessage.Failed({
            message: errorText(
              cause,
              { ClassRangeInvalid: "The range has to be within the event's topics." },
              "Couldn't save the class. Try again.",
            ),
          }),
      });

      const command = $.props.current
        ? UpdateClass.make({ competitionId: $.props.competitionId, id: $.props.current.id, body }).pipe(matcher)
        : CreateClass.make({ competitionId: $.props.competitionId, body }).pipe(matcher);

      return $.evolve({ error: null }).run(command);
    },
    Saved: ($) => $.evolve({ error: null }).emit(ClassFormEvents.Done()),
    Failed: ($, { message }) => $.evolve({ error: message }),
  },
  view: (h, model) => {
    const pending = h.isRunning(CreateClass) || h.isRunning(UpdateClass);
    const trimmedName = model.name.trim();

    return h.form
      .class("flex flex-col gap-6")
      .on("submit", ClassFormMessage.Submitted())
      .children(
        UiField(h, {
          label: "Name",
          children: UiInput(h, {
            autofocus: true,
            autocomplete: "off",
            placeholder: "Youth",
            required: true,
            maxLength: 100,
            value: model.name,
            onInput: (name) => ClassFormMessage.UpdatedName({ name }),
          }),
        }),
        UiField(h, {
          label: "Description",
          children: UiTextarea(h, {
            maxLength: 2000,
            placeholder: "Optional, such as who it's for",
            value: model.description,
            onInput: (description) => ClassFormMessage.UpdatedDescription({ description }),
          }),
        }),
        h.div.class("flex gap-3").children(
          TopicSelect(h, {
            key: "first-topic",
            label: "First topic",
            open: model.firstOpen,
            value: model.first,
            topics: h.props.topics,
            onOpenChange: (open) => ClassFormMessage.SetFirstOpen({ open }),
            onChange: (first) => ClassFormMessage.ChangedFirst({ first }),
          }),
          TopicSelect(h, {
            key: "last-topic",
            label: "Last topic",
            open: model.lastOpen,
            value: model.last,
            topics: h.props.topics,
            onOpenChange: (open) => ClassFormMessage.SetLastOpen({ open }),
            onChange: (last) => ClassFormMessage.ChangedLast({ last }),
          }),
        ),
        FormError(h, model.error, "-mt-2"),
        UiButton(h, {
          type: "submit",
          variant: "solid",
          class: "self-end",
          disabled: pending || !trimmedName || h.props.topics.length === 0,
          pending,
          children: h.props.current ? "Save" : "Add class",
        }),
      );
  },
});

const ActiveClassAction = Schema.Struct({
  kind: Schema.Literals(["edit", "delete"]),
  entry: trustedJson<Class>(),
});

const ClassListMessage = UiSchema.TaggedEnum({
  SetMenuOpen: { id: Schema.String, open: Schema.Boolean },
  OpenedActive: { kind: Schema.Literals(["edit", "delete"]), entry: trustedJson<Class>() },
  SetActiveOpen: { open: Schema.Boolean },
  ConfirmedDelete: {},
  Deleted: {},
  FailedDelete: { message: Schema.String },
});

export const ClassList = Html.component({
  name: "ClassList",
  props: Schema.Struct({
    competitionId: Schema.String,
    classes: trustedJson<ReadonlyArray<Class>>(),
    topics: trustedJson<ReadonlyArray<TopicName>>(),
    canWrite: Schema.Boolean,
  }),
  model: Schema.Struct({
    openMenuId: Schema.NullOr(Schema.String),
    active: Schema.NullOr(ActiveClassAction),
    deleteError: Schema.NullOr(Schema.String),
  }),
  message: ClassListMessage,
}).make({
  init: () => ({
    openMenuId: null,
    active: null,
    deleteError: null,
  }),
  update: {
    SetMenuOpen: ($, { id, open }) =>
      $.evolve({ openMenuId: open ? id : $.model.openMenuId === id ? null : $.model.openMenuId }),
    OpenedActive: ($, { kind, entry }) => $.evolve({ openMenuId: null, active: { kind, entry }, deleteError: null }),
    SetActiveOpen: ($, { open }) => (open ? $.model : $.evolve({ active: null, deleteError: null })),
    ConfirmedDelete: ($) => {
      if ($.model.active?.kind !== "delete") {
        return $.model;
      }

      return $.evolve({ deleteError: null }).run(
        DeleteClass.make({ competitionId: $.props.competitionId, id: $.model.active.entry.id }).pipe(
          Command.match({
            onSuccess: () => ClassListMessage.Deleted(),
            onFailure: (cause) =>
              ClassListMessage.FailedDelete({
                message: errorText(
                  cause,
                  { ClassHasParticipants: "Participants have registered in this class, so it can't be deleted." },
                  "Couldn't delete the class. Try again.",
                ),
              }),
          }),
        ),
      );
    },
    Deleted: ($) => $.evolve({ active: null, deleteError: null }),
    FailedDelete: ($, { message }) => $.evolve({ deleteError: message }),
  },
  view: (h, model) => {
    const { competitionId, classes, topics, canWrite } = h.props;

    if (classes.length === 0) {
      return h.p
        .class("px-5 py-4 text-sm text-muted-foreground")
        .children(
          "No classes, so every participant gets every topic. Add classes to let participants pick one, each with its own range.",
        );
    }

    return h.div.style({ display: "contents" }).children(
      h.ul.class("flex flex-col divide-y divide-border").children(
        ListHeader(h, { name: "Class", topics: true, canWrite }),
        ...classes.map((entry) => {
          const range = classRange(entry, topics);

          return GroupRow(h, {
            key: entry.id,
            entry,
            detail: [entry.description || null, h.span.class("block sm:hidden").children(`Topics ${range}`)],
            canWrite,
            editLabel: "Edit",
            menuOpen: model.openMenuId === entry.id,
            onMenuOpenChange: (open) => ClassListMessage.SetMenuOpen({ id: entry.id, open }),
            onEdit: ClassListMessage.OpenedActive({ kind: "edit", entry }),
            onDelete: ClassListMessage.OpenedActive({ kind: "delete", entry }),
            columns: h.span
              .class(`${column.topics} truncate text-sm`)
              .attr("title", range)
              .children(h.span.class("sr-only").children("Topics "), range),
          });
        }),
      ),
      FormDialogView(h, {
        key: "edit-class-dialog",
        open: model.active?.kind === "edit",
        title: "Edit class",
        description: dialogDescription,
        onOpenChange: (open) => ClassListMessage.SetActiveOpen({ open }),
        children:
          model.active?.kind === "edit"
            ? ClassForm(h, {
                key: `edit-class-${model.active.entry.id}`,
                props: { competitionId, topics, current: model.active.entry },
                onEmit: {
                  Done: () => ClassListMessage.SetActiveOpen({ open: false }),
                },
              })
            : null,
      }),
      ConfirmDialogView(h, {
        key: "delete-class-dialog",
        open: model.active?.kind === "delete",
        title: model.active ? `Delete ${model.active.entry.name}?` : "",
        description: "Participants can no longer pick it.",
        action: "Delete class",
        pending: h.isRunning(DeleteClass),
        error: model.deleteError,
        onOpenChange: (open) => ClassListMessage.SetActiveOpen({ open }),
        onConfirm: ClassListMessage.ConfirmedDelete(),
      }),
    );
  },
});

const NewClassMessage = UiSchema.TaggedEnum({
  SetOpen: { open: Schema.Boolean },
});

export const NewClass = Html.component({
  name: "NewClass",
  props: Schema.Struct({
    competitionId: Schema.String,
    topics: trustedJson<ReadonlyArray<TopicName>>(),
  }),
  model: Schema.Struct({
    open: Schema.Boolean,
  }),
  message: NewClassMessage,
}).make({
  init: () => ({ open: false }),
  update: {
    SetOpen: ($, { open }) => $.evolve({ open }),
  },
  view: (h, model) =>
    h.div.style({ display: "contents" }).children(
      UiButton(h, {
        class: "ps-3 pe-3.5",
        onClick: NewClassMessage.SetOpen({ open: true }),
        children: [IconPlus(h), "New class"],
      }),
      FormDialogView(h, {
        key: "new-class-dialog",
        open: model.open,
        title: "New class",
        description: dialogDescription,
        onOpenChange: (open) => NewClassMessage.SetOpen({ open }),
        children: model.open
          ? ClassForm(h, {
              key: "new-class-form",
              props: { competitionId: h.props.competitionId, topics: h.props.topics },
              onEmit: {
                Done: () => NewClassMessage.SetOpen({ open: false }),
              },
            })
          : null,
      }),
    ),
});
