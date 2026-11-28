import { IconDots } from "@tabler/icons-react";
import type { ReactNode, Ref } from "react";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";

// The three-dot menu at the end of a row or a page header. The ref lets a dialog opened from it give focus back.
export function ActionsMenu({
  label,
  ref,
  children,
}: {
  label: string;
  ref?: Ref<HTMLButtonElement>;
  children: ReactNode;
}) {
  return (
    <Menu>
      <MenuTrigger
        ref={ref}
        aria-label={label}
        className="size-8 shrink-0 border-transparent bg-transparent p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
      >
        <IconDots aria-hidden />
      </MenuTrigger>
      <MenuContent align="end">{children}</MenuContent>
    </Menu>
  );
}

// Delete, or why it can't be: a blocked delete stays in the menu, disabled, with its reason under it.
export function DeleteMenuItem({ blocked, onSelect }: { blocked?: string | null; onSelect: () => void }) {
  return (
    <MenuItem destructive disabled={!!blocked} label="Delete" onSelect={onSelect}>
      {blocked ? (
        <span className="flex flex-col py-1">
          Delete
          <span className="text-xs text-muted-foreground">{blocked}</span>
        </span>
      ) : (
        "Delete"
      )}
    </MenuItem>
  );
}
