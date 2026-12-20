import type * as Html from "effect/ui/html/Html";
import { Section } from "@/components/Section.ts";
import { TimeZoneCombobox } from "@/components/TimeZoneCombobox.ts";
import { UiField, UiInput, UiTextarea } from "@/components/ui/kit.ts";

export const DetailsSection = <M>(
  h: Html.H<M>,
  opts: {
    readonly name: string;
    readonly description: string;
    readonly timeZone: string;
    readonly canWrite: boolean;
    readonly onNameChange: (value: string) => M;
    readonly onDescriptionChange: (value: string) => M;
    readonly onTimeZoneChange: (value: string) => M;
  },
) =>
  Section(h, {
    id: h.id("details-heading"),
    title: "Details",
    description: "What participants see on the event page, and the time zone its times are in.",
    children: [
      UiField(h, {
        id: h.id("name"),
        label: "Name",
        children: UiInput(h, {
          id: h.id("name"),
          required: true,
          maxLength: 100,
          disabled: !opts.canWrite,
          value: opts.name,
          onInput: opts.onNameChange,
        }),
      }),
      UiField(h, {
        id: h.id("description"),
        label: "Description",
        children: UiTextarea(h, {
          id: h.id("description"),
          maxLength: 2000,
          disabled: !opts.canWrite,
          value: opts.description,
          onInput: opts.onDescriptionChange,
        }),
      }),
      TimeZoneCombobox(h, {
        id: h.id("time-zone"),
        value: opts.timeZone,
        disabled: !opts.canWrite,
        onChange: opts.onTimeZoneChange,
      }),
    ],
  });
