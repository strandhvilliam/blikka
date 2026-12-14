import type * as Html from "effect/ui/html/Html";
import { IconChevronDown } from "@/components/icons.ts";
import { timeZones, zoneName } from "@/lib/timeZone.ts";

export const TimeZoneCombobox = <M>(
  h: Html.H<M>,
  opts: {
    readonly id?: string | undefined;
    readonly value: string;
    readonly disabled?: boolean | undefined;
    readonly onChange: (zone: string) => M;
  },
) => {
  const zones = timeZones(opts.value);

  let select = h.select
    .attr("data-slot", "select-trigger")
    .class(
      "h-9 w-full appearance-none rounded-[var(--ui-radius)] border border-[var(--field-edge)] bg-card ps-3 pe-9 text-sm text-foreground",
    )
    .value(opts.value);

  if (opts.id) {
    select = select.attr("id", opts.id);
  }

  if (opts.disabled) {
    select = select.disabled(true).attr("data-disabled", "");
  } else {
    select = select.on("change", ({ value }) => opts.onChange(value));
  }

  return h.div.class("flex flex-col gap-1.5").children(
    (opts.id ? h.label.attr("for", opts.id) : h.label).attr("data-slot", "field-label").children("Time zone"),
    h.div.class("relative").children(
      select.children(
        ...zones.map((zone) =>
          h.option
            .key(zone)
            .attr("value", zone)
            .selected(zone === opts.value)
            .children(zoneName(zone)),
        ),
      ),
      IconChevronDown(h, {
        size: 16,
        stroke: 1.75,
        class: "pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-muted-foreground",
      }),
    ),
  );
};
