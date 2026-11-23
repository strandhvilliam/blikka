import { IconDots, IconGripVertical, IconListNumbers, IconPlus } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Button } from "@ui-sdk/react/button";
import {
  Dialog,
  DialogBackdrop,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@ui-sdk/react/dialog";
import { Field, FieldError, FieldLabel } from "@ui-sdk/react/field";
import { Input } from "@ui-sdk/react/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@ui-sdk/react/menu";
import { type Class, classesQuery } from "@/api/classes.ts";
import { isApiError } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import {
  createTopicMutation,
  deleteTopicMutation,
  type Topic,
  topicsQuery,
  updateTopicMutation,
} from "@/api/topics.ts";
import { Card } from "@/components/Card.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { SortableList, SortableListHandle, SortableListItem } from "@/components/SortableList.tsx";
import { movedItem } from "@/components/SortableList.logic.ts";
import { WallClockInput } from "@/components/WallClockInput.tsx";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { formatIn, fromWallClock, toWallClock } from "@/lib/timeZone.ts";
import { topicWindow } from "@/lib/topicWindow.ts";
import { useNow } from "@/lib/useNow.ts";

export const Route = createFileRoute("/dashboard/$organizationId/events/$competitionId/topics")({
  loader: ({ context, params }) =>
    Promise.all([
      context.queryClient.ensureQueryData(topicsQuery(params.competitionId)),
      context.queryClient.ensureQueryData(classesQuery(params.competitionId)),
    ]),
  component: Topics,
});

function Topics() {
  const { competition, organization } = Route.useRouteContext();
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const move = useMutation(updateTopicMutation(competition.id));
  const [moved, setMoved] = useState<string[] | null>(null);
  const canWrite = organization.permissions.includes("competitions:write");
  const opened = hasOpened(competition);
  const reaching = classes.find((entry) => entry.first_position + entry.topic_count - 1 >= topics.length);
  const lastOfPublished = competition.published_at !== null && topics.length === 1;
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const saved = topics.map((topic) => topic.id);
  const order = moved ?? saved;

  const save = (next: string[], change: { key: string; position: number }) => {
    setMoved(next);
    move.mutate({ id: change.key, position: change.position }, { onSettled: () => setMoved(null) });
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            Topics
            {topics.length > 0 && (
              <span className="ms-2 align-[0.125rem] font-mono text-sm font-normal text-muted-foreground">
                {topics.length}
              </span>
            )}
          </>
        }
        description={
          opened
            ? "What participants photograph, in this order. Submissions have opened, so the topics are fixed. You can still change their times."
            : "What participants photograph, in this order. Names stay hidden from participants until a topic opens."
        }
      >
        {canWrite && !opened && <NewTopic competitionId={competition.id} />}
      </PageHeader>
      <Card className="overflow-hidden">
        {topics.length === 0 && (
          <EmptyState
            icon={IconListNumbers}
            title="No topics yet"
            description={'Add at least one to publish the event. A single theme can be one topic, such as "Open".'}
          />
        )}
        {topics.length > 0 && (
          <SortableList
            aria-label="Topics"
            className="flex flex-col"
            value={order}
            onValueChange={(next) => {
              const change = movedItem(order, next);

              if (change) {
                save(next, change);
              }
            }}
          >
            {(state) =>
              state.order.map((id, index) => {
                const topic = byId.get(id);

                if (!topic) {
                  return null;
                }

                return (
                  <TopicRow
                    key={id}
                    topic={topic}
                    index={index}
                    competition={competition}
                    canWrite={canWrite}
                    canMove={canWrite && !opened}
                    opened={opened}
                    lastOfPublished={lastOfPublished}
                    reaching={reaching}
                  />
                );
              })
            }
          </SortableList>
        )}
        {move.isError && (
          <p role="alert" className="border-t border-border px-5 py-3 text-sm text-destructive">
            {isApiError(move.error, "CompetitionOpen")
              ? "Submissions have opened, so the order is fixed."
              : "Couldn't move the topic. Try again."}
          </p>
        )}
      </Card>
    </div>
  );
}

function NewTopic({ competitionId }: { competitionId: string }) {
  const create = useMutation(createTopicMutation(competitionId));
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);

        if (!next) {
          setName("");
          create.reset();
        }
      }}
    >
      <DialogTrigger data-variant="solid" className="ps-3 pe-3.5">
        <IconPlus aria-hidden />
        New topic
      </DialogTrigger>
      <DialogBackdrop />
      <DialogContent>
        <DialogTitle>New topic</DialogTitle>
        <DialogDescription>It goes last. Drag it to change its place.</DialogDescription>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(name.trim(), {
              onSuccess: () => {
                setOpen(false);
                setName("");
              },
            });
          }}
        >
          <Field invalid={create.isError ? true : undefined}>
            <FieldLabel>Name</FieldLabel>
            <Input
              autoFocus
              autoComplete="off"
              placeholder="Something red"
              required
              maxLength={100}
              value={name}
              onValueChange={(value) => {
                setName(value);

                if (create.isError) {
                  create.reset();
                }
              }}
            />
            {create.isError && <FieldError>Couldn't add the topic. Try again.</FieldError>}
          </Field>
          <Button type="submit" data-variant="solid" className="self-end" disabled={create.isPending || !name.trim()}>
            Add topic
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TopicRow({
  topic,
  index,
  competition,
  canWrite,
  canMove,
  opened,
  lastOfPublished,
  reaching,
}: {
  topic: Topic;
  index: number;
  competition: Competition;
  canWrite: boolean;
  canMove: boolean;
  opened: boolean;
  lastOfPublished: boolean;
  reaching: Class | undefined;
}) {
  const competitionId = competition.id;
  const remove = useMutation(deleteTopicMutation(competitionId));
  const times = useMutation(updateTopicMutation(competitionId));
  const [action, setAction] = useState<"edit" | "delete">();
  const timing = topicWindow(topic, competition, useNow());
  const at = (iso: string) => formatIn(new Date(iso), competition.time_zone);
  const now = () => new Date().toISOString();
  const showWindow = topic.opens_at !== null || topic.closes_at !== null;
  const trigger = useRef<HTMLButtonElement>(null);
  let undeletable: string | null = null;

  if (topic.submissions > 0) {
    undeletable = "Participants have submitted to it";
  } else if (lastOfPublished) {
    undeletable = "A published event needs a topic";
  } else if (reaching) {
    undeletable = `${reaching.name} covers topics up to ${String(reaching.first_position + reaching.topic_count - 1).padStart(2, "0")}`;
  }

  return (
    <SortableListItem
      value={topic.id}
      className="bg-card hover:bg-muted/40 data-grabbed:bg-muted data-dragging:not-data-settling:bg-muted/50"
    >
      <div className="flex min-h-12 items-center gap-2 border-border px-3 py-2 [li+li>&]:border-t">
        {canMove && (
          <SortableListHandle value={topic.id} aria-label={`Move ${topic.name}`}>
            <IconGripVertical aria-hidden />
          </SortableListHandle>
        )}
        <span data-position className="w-5 shrink-0 text-end font-mono text-xs text-muted-foreground">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className="min-w-0 flex-1 px-2.5 font-medium wrap-anywhere">{topic.name}</span>
        {showWindow && (
          <span className="shrink-0 text-sm text-muted-foreground">
            {timing.state === "open" && (topic.closes_at ? <>Open until {at(topic.closes_at)}</> : "Open")}
            {timing.state === "not-open" && (timing.opens ? <>Opens {at(timing.opens)}</> : "Not open")}
            {timing.state === "closed" && "Closed"}
          </span>
        )}
        {times.isError && (
          <span role="alert" className="shrink-0 text-sm text-destructive">
            Couldn't save. Try again.
          </span>
        )}
        {canWrite && (
          <>
            <Menu>
              <MenuTrigger
                ref={trigger}
                aria-label={`Actions for ${topic.name}`}
                className="size-8 shrink-0 border-transparent bg-transparent p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <IconDots aria-hidden />
              </MenuTrigger>
              <MenuContent align="end">
                {timing.state === "not-open" && timing.held && (
                  <MenuItem onSelect={() => times.mutate({ id: topic.id, opens_at: now() })}>Open now</MenuItem>
                )}
                {timing.state === "open" && (
                  <MenuItem onSelect={() => times.mutate({ id: topic.id, closes_at: now() })}>Close now</MenuItem>
                )}
                {timing.state === "closed" && timing.closedByTopic && (
                  <MenuItem onSelect={() => times.mutate({ id: topic.id, closes_at: null })}>Reopen</MenuItem>
                )}
                <MenuItem onSelect={() => setAction("edit")}>Edit</MenuItem>
                {!opened && (
                  <>
                    <MenuSeparator />
                    <MenuItem
                      destructive
                      disabled={undeletable !== null}
                      label="Delete"
                      onSelect={() => setAction("delete")}
                    >
                      {undeletable ? (
                        <span className="flex flex-col py-1">
                          Delete
                          <span className="text-xs text-muted-foreground">{undeletable}</span>
                        </span>
                      ) : (
                        "Delete"
                      )}
                    </MenuItem>
                  </>
                )}
              </MenuContent>
            </Menu>
            <EditTopic
              key={`${topic.name}|${topic.opens_at}|${topic.closes_at}`}
              topic={topic}
              competition={competition}
              opened={opened}
              open={action === "edit"}
              onClose={() => setAction(undefined)}
              finalFocus={() => trigger.current}
            />
            <ConfirmDialog
              open={action === "delete"}
              onOpenChange={(open) => !open && setAction(undefined)}
              title={`Delete ${topic.name}?`}
              description="The topics after it move up one place."
              action="Delete"
              onConfirm={() => remove.mutateAsync(topic.id)}
              finalFocus={() => trigger.current}
              failure={
                lastOfPublished
                  ? "A published event needs at least one topic. Add another first, or unpublish the event."
                  : "Couldn't delete the topic. Try again."
              }
            />
          </>
        )}
      </div>
    </SortableListItem>
  );
}

function EditTopic({
  topic,
  competition,
  opened,
  open,
  onClose,
  finalFocus,
}: {
  topic: Topic;
  competition: Competition;
  opened: boolean;
  open: boolean;
  onClose: () => void;
  finalFocus: () => HTMLElement | null;
}) {
  const update = useMutation(updateTopicMutation(competition.id));
  const zone = competition.time_zone;
  const wallClock = (iso: string | null) => (iso ? toWallClock(new Date(iso), zone) : "");
  const instant = (wallClock: string) => (wallClock ? fromWallClock(wallClock, zone).toISOString() : null);
  const [name, setName] = useState(topic.name);
  const [opens, setOpens] = useState(wallClock(topic.opens_at));
  const [closes, setCloses] = useState(wallClock(topic.closes_at));

  const unchanged =
    name.trim() === topic.name && opens === wallClock(topic.opens_at) && closes === wallClock(topic.closes_at);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          onClose();
          setName(topic.name);
          setOpens(wallClock(topic.opens_at));
          setCloses(wallClock(topic.closes_at));
          update.reset();
        }
      }}
    >
      <DialogBackdrop />
      <DialogContent finalFocus={finalFocus}>
        <DialogTitle>Edit topic</DialogTitle>
        <form
          className="flex flex-col gap-6"
          onSubmit={(e) => {
            e.preventDefault();
            update.mutate(
              { id: topic.id, name: name.trim(), opens_at: instant(opens), closes_at: instant(closes) },
              { onSuccess: onClose },
            );
          }}
          onChange={() => update.isError && update.reset()}
        >
          <Field invalid={update.isError ? true : undefined}>
            <FieldLabel>Name</FieldLabel>
            <Input
              autoFocus={!opened}
              autoComplete="off"
              required
              maxLength={100}
              value={name}
              onValueChange={setName}
              disabled={opened}
            />
          </Field>
          <WallClockInput label="Opens" value={opens} onChange={setOpens} />
          <WallClockInput label="Closes" value={closes} onChange={setCloses} />
          <p className="-mt-4 text-sm text-muted-foreground">
            {update.isError ? (
              <span role="alert" className="text-destructive">
                {isApiError(update.error, "TopicWindowInvalid")
                  ? "The topic has to close after it opens."
                  : "Couldn't save the topic. Try again."}
              </span>
            ) : (
              <>
                Times in {zone.replaceAll("_", " ")}. Leave them empty to follow the event's, and the event's closing
                ends every topic.
              </>
            )}
          </p>
          <Button
            type="submit"
            data-variant="solid"
            className="self-end"
            disabled={update.isPending || !name.trim() || unchanged}
          >
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
