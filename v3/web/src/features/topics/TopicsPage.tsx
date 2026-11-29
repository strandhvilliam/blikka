import { IconGripVertical, IconListNumbers, IconPlus } from "@tabler/icons-react";
import { useMutation, useSuspenseQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { DialogTrigger } from "@ui-sdk/react/dialog";
import { MenuItem, MenuSeparator } from "@ui-sdk/react/menu";
import { type Class, classesQuery } from "@/api/classes.ts";
import { errorText } from "@/api/client.ts";
import type { Competition } from "@/api/competitions.ts";
import { deleteTopicMutation, type Topic, topicsQuery, updateTopicMutation } from "@/api/topics.ts";
import { ActionsMenu, DeleteMenuItem } from "@/components/ActionsMenu.tsx";
import { Card } from "@/components/Card.tsx";
import { ConfirmDialog } from "@/components/ConfirmDialog.tsx";
import { EmptyState } from "@/components/EmptyState.tsx";
import { FormDialog } from "@/components/FormDialog.tsx";
import { FormError } from "@/components/FormError.tsx";
import { PageHeader } from "@/components/PageHeader.tsx";
import { SortableList, SortableListHandle, SortableListItem } from "@/components/SortableList.tsx";
import { movedItem } from "@/components/SortableList.logic.ts";
import { hasOpened } from "@/lib/competitionStatus.ts";
import { position } from "@/lib/format.ts";
import { formatIn } from "@/lib/timeZone.ts";
import { topicWindow } from "@/lib/topicWindow.ts";
import { useCompetition } from "@/api/useCompetition.ts";
import { useNow } from "@/lib/useNow.ts";
import { useCan } from "@/api/useOrganization.ts";
import { windowChange } from "@/lib/window.ts";
import { EditTopicForm, NewTopicForm } from "./TopicForms.tsx";

export function TopicsPage() {
  const competition = useCompetition();
  const { data: topics } = useSuspenseQuery(topicsQuery(competition.id));
  const { data: classes } = useSuspenseQuery(classesQuery(competition.id));
  const move = useMutation(updateTopicMutation(competition.id));
  const remove = useMutation(deleteTopicMutation(competition.id));
  const [moved, setMoved] = useState<string[] | null>(null);
  const [active, setActive] = useState<{ kind: "edit" | "delete"; topic: Topic; trigger: HTMLButtonElement | null }>();
  const pendingMoves = useRef(0);
  const canWrite = useCan("competitions:write");
  const opened = hasOpened(competition, useNow());
  const reaching = classes.find((entry) => entry.first_position + entry.topic_count - 1 >= topics.length);
  const lastOfPublished = competition.published_at !== null && topics.length === 1;
  const byId = new Map(topics.map((topic) => [topic.id, topic]));
  const order = moved ?? topics.map((topic) => topic.id);

  const save = (next: string[], change: { key: string; position: number }) => {
    setMoved(next);
    pendingMoves.current += 1;
    move.mutate(
      { id: change.key, position: change.position },
      {
        onSettled: () => {
          pendingMoves.current -= 1;

          if (pendingMoves.current === 0) {
            setMoved(null);
          }
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Topics"
        count={topics.length}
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
                    opened={opened}
                    lastOfPublished={lastOfPublished}
                    reaching={reaching}
                    onAction={(kind, trigger) => setActive({ kind, topic, trigger })}
                  />
                );
              })
            }
          </SortableList>
        )}
        <FormError className="border-t border-border px-5 py-3">
          {move.isError &&
            errorText(
              move.error,
              { CompetitionOpen: "Submissions have opened, so the order is fixed." },
              "Couldn't move the topic. Try again.",
            )}
        </FormError>
      </Card>
      <FormDialog
        open={active?.kind === "edit"}
        onOpenChange={(open) => !open && setActive(undefined)}
        title="Edit topic"
        finalFocus={() => active?.trigger ?? null}
      >
        {active?.kind === "edit" && (
          <EditTopicForm
            topic={active.topic}
            competition={competition}
            opened={opened}
            onDone={() => setActive(undefined)}
          />
        )}
      </FormDialog>
      <ConfirmDialog
        open={active?.kind === "delete"}
        onOpenChange={(open) => !open && setActive(undefined)}
        title={active ? `Delete ${active.topic.name}?` : ""}
        description="The topics after it move up one place."
        action="Delete topic"
        onConfirm={() => (active ? remove.mutateAsync(active.topic.id) : Promise.resolve())}
        finalFocus={() => active?.trigger ?? null}
        failure="Couldn't delete the topic. Try again."
        failureMessages={{
          CompetitionHasNoTopics: "A published event needs at least one topic.",
          TopicHasSubmissions: "Participants have submitted to this topic, so it can't be deleted.",
          ClassRangeInvalid: "A class covers this topic's position, so it can't be deleted.",
          CompetitionOpen: "Submissions have opened, so topics are fixed.",
        }}
      />
    </div>
  );
}

function NewTopic({ competitionId }: { competitionId: string }) {
  const [open, setOpen] = useState(false);

  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <DialogTrigger data-variant="solid" className="ps-3 pe-3.5">
          <IconPlus aria-hidden />
          New topic
        </DialogTrigger>
      }
      title="New topic"
      description="It goes last. Drag it to change its place."
    >
      <NewTopicForm competitionId={competitionId} onDone={() => setOpen(false)} />
    </FormDialog>
  );
}

// Why a topic can't be deleted, in the order the Api would refuse it.
const undeletable = (topic: Topic, lastOfPublished: boolean, reaching: Class | undefined) => {
  if (topic.submissions > 0) {
    return "Participants have submitted to it";
  }

  if (lastOfPublished) {
    return "A published event needs a topic";
  }

  if (reaching) {
    return `${reaching.name} covers topics up to ${position(reaching.first_position + reaching.topic_count - 1)}`;
  }

  return null;
};

const nowLabels = { "not-open": "Open now", open: "Close now", closed: "Reopen" };

function TopicRow({
  topic,
  index,
  competition,
  canWrite,
  opened,
  lastOfPublished,
  reaching,
  onAction,
}: {
  topic: Topic;
  index: number;
  competition: Competition;
  canWrite: boolean;
  opened: boolean;
  lastOfPublished: boolean;
  reaching: Class | undefined;
  onAction: (kind: "edit" | "delete", trigger: HTMLButtonElement | null) => void;
}) {
  const times = useMutation(updateTopicMutation(competition.id));
  const timing = topicWindow(topic, competition, useNow());
  const at = (iso: string) => formatIn(iso, competition.time_zone);
  const trigger = useRef<HTMLButtonElement>(null);

  // Only what the topic's own times decide can be changed here: the event's window is changed in Settings.
  const byHand =
    (timing.state === "not-open" && timing.held) ||
    timing.state === "open" ||
    (timing.state === "closed" && timing.closedByTopic);

  return (
    <SortableListItem
      value={topic.id}
      className="bg-card hover:bg-muted/40 data-grabbed:bg-muted data-dragging:not-data-settling:bg-muted/50"
    >
      <div className="flex min-h-12 items-center gap-2 border-border px-3 py-2 [li+li>&]:border-t">
        {canWrite && !opened && (
          <SortableListHandle value={topic.id} aria-label={`Move ${topic.name}`}>
            <IconGripVertical aria-hidden />
          </SortableListHandle>
        )}
        <span data-position className="w-5 shrink-0 text-end font-mono text-xs text-muted-foreground">
          {position(index + 1)}
        </span>
        <span className="min-w-0 flex-1 px-2.5 font-medium wrap-anywhere">{topic.name}</span>
        {(topic.opens_at !== null || topic.closes_at !== null) && (
          <span className="shrink-0 text-sm text-muted-foreground">
            {timing.state === "open" && (topic.closes_at ? <>Open until {at(topic.closes_at)}</> : "Open")}
            {timing.state === "not-open" && (timing.opens ? <>Opens {at(timing.opens)}</> : "Not open")}
            {timing.state === "closed" && "Closed"}
          </span>
        )}
        <FormError className="shrink-0">{times.isError && "Couldn't save. Try again."}</FormError>
        {canWrite && (
          <ActionsMenu ref={trigger} label={`Actions for ${topic.name}`}>
            {byHand && (
              <MenuItem onSelect={() => times.mutate({ id: topic.id, ...windowChange[timing.state]() })}>
                {nowLabels[timing.state]}
              </MenuItem>
            )}
            <MenuItem onSelect={() => onAction("edit", trigger.current)}>Edit</MenuItem>
            {!opened && (
              <>
                <MenuSeparator />
                <DeleteMenuItem
                  blocked={undeletable(topic, lastOfPublished, reaching)}
                  onSelect={() => onAction("delete", trigger.current)}
                />
              </>
            )}
          </ActionsMenu>
        )}
      </div>
    </SortableListItem>
  );
}
