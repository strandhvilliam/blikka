import { IconX } from "@tabler/icons-react";
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from "@ui-sdk/react/drawer";
import type { ComponentProps, ReactNode } from "react";
import { m } from "@/paraglide/messages.js";

export function Sheet({
  title,
  description,
  children,
  ...drawer
}: Omit<ComponentProps<typeof Drawer>, "children"> & {
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Drawer {...drawer}>
      <DrawerBackdrop className="bg-black/40" />
      <DrawerContent
        initialFocus="content"
        className="max-h-[92svh] gap-5 rounded-t-[1.75rem] border-0 shadow-none px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <span aria-hidden className="mx-auto h-1.25 w-9 shrink-0 rounded-full bg-foreground/15" />
        <div className="flex flex-col gap-1 pr-10">
          <DrawerTitle className="text-xl font-semibold tracking-tight text-balance">{title}</DrawerTitle>
          {description && (
            <DrawerDescription className="text-muted-foreground wrap-anywhere">{description}</DrawerDescription>
          )}
        </div>
        <DrawerClose
          data-sheet-close
          aria-label={m.live_close()}
          className="rounded-full border-0 bg-muted text-muted-foreground shadow-none before:absolute before:-inset-1.5 before:content-['']"
        >
          <IconX aria-hidden size={18} stroke={2.25} />
        </DrawerClose>
        {children}
      </DrawerContent>
    </Drawer>
  );
}
