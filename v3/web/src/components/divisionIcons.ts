import * as Schema from "effect/Schema";
import type * as Html from "effect/ui/html/Html";
import { Popover } from "effect/ui/kit";
import type { Division } from "@/api/divisions.ts";
import {
  IconAperture,
  IconAward,
  IconBolt,
  IconCamera,
  IconCompass,
  IconDeviceMobile,
  IconMovie,
  IconPalette,
  IconPhoto,
  IconSchool,
  IconSparkles,
  IconStar,
  IconSun,
  IconTrophy,
  IconUser,
  IconUsers,
  type IconProps,
  type IconRenderer,
} from "./icons.ts";

export type DivisionIcon = Division["icon"];

export const DIVISION_ICONS = [
  "camera",
  "smartphone",
  "film",
  "bolt",
  "aperture",
  "photo",
  "users",
  "user",
  "school",
  "award",
  "sparkles",
  "trophy",
  "star",
  "compass",
  "sun",
  "palette",
] as const satisfies ReadonlyArray<DivisionIcon>;

export const DivisionIconSchema = Schema.Literals(DIVISION_ICONS);

const DIVISION_ICON_META: Readonly<Record<DivisionIcon, { readonly icon: IconRenderer; readonly label: string }>> = {
  camera: { icon: IconCamera, label: "Camera" },
  smartphone: { icon: IconDeviceMobile, label: "Phone" },
  film: { icon: IconMovie, label: "Film" },
  bolt: { icon: IconBolt, label: "Action" },
  aperture: { icon: IconAperture, label: "Lens" },
  photo: { icon: IconPhoto, label: "Photo" },
  users: { icon: IconUsers, label: "Group" },
  user: { icon: IconUser, label: "Solo" },
  school: { icon: IconSchool, label: "Student" },
  award: { icon: IconAward, label: "Award" },
  sparkles: { icon: IconSparkles, label: "Beginner" },
  trophy: { icon: IconTrophy, label: "Trophy" },
  star: { icon: IconStar, label: "Star" },
  compass: { icon: IconCompass, label: "Street" },
  sun: { icon: IconSun, label: "Outdoor" },
  palette: { icon: IconPalette, label: "Creative" },
};

export const divisionIconLabel = (icon: DivisionIcon): string => DIVISION_ICON_META[icon].label;

export const DivisionIconView = <M>(h: Html.H<M>, icon: DivisionIcon, props?: IconProps) =>
  DIVISION_ICON_META[icon].icon(h, props);

// Picks the first unused icon from the curated order so consecutive divisions never share a default.
export const nextDefaultDivisionIcon = (used: ReadonlyArray<DivisionIcon>): DivisionIcon => {
  const taken = new Set(used);
  const unused = DIVISION_ICONS.find((icon) => !taken.has(icon));

  if (unused !== undefined) {
    return unused;
  }

  const candidate = DIVISION_ICONS[used.length % DIVISION_ICONS.length] ?? DIVISION_ICONS[0];
  const last = used[used.length - 1];

  if (candidate === last) {
    return DIVISION_ICONS[(used.length + 1) % DIVISION_ICONS.length] ?? DIVISION_ICONS[1];
  }

  return candidate;
};

export const DivisionIconGrid = <M>(
  h: Html.H<M>,
  opts: {
    readonly value: DivisionIcon;
    readonly onChange: (icon: DivisionIcon) => M;
    readonly columns?: 4 | 8 | undefined;
    readonly labelledBy?: string | undefined;
    readonly label?: string | undefined;
  },
) => {
  let group = h.div
    .attr("role", "radiogroup")
    .class(opts.columns === 4 ? "grid grid-cols-4 gap-1.5" : "grid grid-cols-4 gap-2 sm:grid-cols-8");

  if (opts.labelledBy) {
    group = group.attr("aria-labelledby", opts.labelledBy);
  } else {
    group = group.attr("aria-label", opts.label ?? "Division icon");
  }

  return group.children(
    ...DIVISION_ICONS.map((icon) => {
      const selected = opts.value === icon;
      const { label } = DIVISION_ICON_META[icon];

      return h.button
        .key(icon)
        .attr("type", "button")
        .attr("role", "radio")
        .attr("aria-checked", selected ? "true" : "false")
        .attr("aria-label", label)
        .attr("title", label)
        .class(
          selected
            ? "flex size-10 cursor-pointer items-center justify-center rounded-lg border border-foreground bg-muted/60 text-foreground inset-ring-1 inset-ring-foreground transition-[border-color,background-color,color,transform] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) motion-safe:active:scale-94"
            : "flex size-10 cursor-pointer items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-[border-color,background-color,color,transform] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) pointer-fine:hover:border-foreground/30 pointer-fine:hover:bg-muted/40 pointer-fine:hover:text-foreground motion-safe:active:scale-94",
        )
        .on("click", opts.onChange(icon))
        .children(DivisionIconView(h, icon, { class: "size-5", stroke: 1.75 }));
    }),
  );
};

export const DivisionIconPopover = <M>(
  h: Html.H<M>,
  opts: {
    readonly key: string;
    readonly value: DivisionIcon;
    readonly open: boolean;
    readonly disabled?: boolean | undefined;
    readonly ariaLabel: string;
    readonly onOpenChange: (open: boolean) => M;
    readonly onChange: (icon: DivisionIcon) => M;
  },
) => {
  if (opts.disabled) {
    return h.span
      .attr("aria-label", opts.ariaLabel)
      .class(
        "flex size-9 shrink-0 items-center justify-center rounded-[var(--ui-radius)] border border-border bg-muted/50 text-muted-foreground",
      )
      .children(DivisionIconView(h, opts.value, { class: "size-4.5", stroke: 1.75 }));
  }

  return Popover(h, {
    key: opts.key,
    props: {
      open: opts.open,
      align: "start",
      sideOffset: 8,
    },
    onEmit: {
      RequestedOpen: () => opts.onOpenChange(true),
      RequestedClose: () => opts.onOpenChange(false),
      Settled: () => undefined,
    },
    view: (popover) => {
      const trigger = h.button
        .attr("type", "button")
        .attr("data-slot", "popover-trigger")
        .attr("aria-label", opts.ariaLabel)
        .attr("title", `Icon: ${divisionIconLabel(opts.value)}`)
        .class(
          "flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--ui-radius)] border border-[var(--field-edge)] bg-card text-foreground/85 shadow-[0_1px_2px_light-dark(rgb(0_0_0/0.04),rgb(0_0_0/0.3))] transition-[border-color,color,transform] duration-140 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--ui-ring-border) pointer-fine:hover:border-[var(--field-edge-hover)] pointer-fine:hover:text-foreground motion-safe:active:scale-95",
        );

      return h.div.style({ display: "contents" }).children(
        popover
          .trigger({ element: trigger })
          .children(DivisionIconView(h, opts.value, { class: "size-4.5", stroke: 1.75 })),
        popover.portal(h.div)?.children(
          popover.positioner(h.div.attr("data-slot", "popover-positioner")).children(
            popover
              .popup(h.div.attr("data-slot", "popover-content").attr("data-layout", "menu").class("w-auto"))
              .children(
                h.div.attr("data-slot", "popover-header").children("Division icon"),
                h.div.class("p-2").children(
                  DivisionIconGrid(h, {
                    value: opts.value,
                    columns: 4,
                    onChange: opts.onChange,
                  }),
                ),
              ),
          ),
        ),
      );
    },
  });
};
