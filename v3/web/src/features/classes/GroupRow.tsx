import { type ReactNode, useRef } from "react";
import { MenuItem, MenuSeparator } from "@ui-sdk/react/menu";
import { ActionsMenu, DeleteMenuItem } from "@/components/ActionsMenu.tsx";

export const column = {
  topics: "hidden w-64 shrink-0 sm:block",
  participants: "w-24 shrink-0 text-end",
  menu: "flex w-8 shrink-0 justify-end",
};

export function ListHeader({ name, topics, canWrite }: { name: string; topics?: boolean; canWrite: boolean }) {
  return (
    <li aria-hidden className="flex items-center gap-4 bg-page px-5 py-2 text-xs font-medium text-muted-foreground">
      <span className="flex-1">{name}</span>
      {topics && <span className={column.topics}>Topics</span>}
      <span className={column.participants}>Participants</span>
      {canWrite && <span className={column.menu} />}
    </li>
  );
}

export function GroupRow({
  entry,
  detail,
  columns,
  canWrite,
  editLabel,
  onEdit,
  onDelete,
}: {
  entry: { name: string; participants: number };
  detail?: ReactNode;
  columns?: ReactNode;
  canWrite: boolean;
  editLabel: string;
  onEdit: (trigger: HTMLButtonElement | null) => void;
  onDelete: (trigger: HTMLButtonElement | null) => void;
}) {
  const trigger = useRef<HTMLButtonElement>(null);

  return (
    <li className="flex min-h-12 items-center gap-4 px-5 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="font-medium wrap-anywhere">{entry.name}</span>
        {detail && <p className="text-sm text-muted-foreground wrap-anywhere">{detail}</p>}
      </div>
      {columns}
      <span className={`${column.participants} text-sm tabular-nums`}>
        {entry.participants}
        <span className="sr-only"> {entry.participants === 1 ? "participant" : "participants"}</span>
      </span>
      {canWrite && (
        <div className={column.menu}>
          <ActionsMenu ref={trigger} label={`Actions for ${entry.name}`}>
            <MenuItem onSelect={() => onEdit(trigger.current)}>{editLabel}</MenuItem>
            <MenuSeparator />
            <DeleteMenuItem
              blocked={entry.participants > 0 ? "Participants have registered in it" : null}
              onSelect={() => onDelete(trigger.current)}
            />
          </ActionsMenu>
        </div>
      )}
    </li>
  );
}
