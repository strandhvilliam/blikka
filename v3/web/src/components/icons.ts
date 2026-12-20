import type * as Html from "effect/ui/html/Html";
import type * as View from "effect/ui/View";

export type IconProps = {
  readonly size?: number | string | undefined;
  readonly stroke?: number | string | undefined;
  readonly class?: string | undefined;
  readonly "aria-hidden"?: boolean | "true" | "false" | undefined;
  readonly "aria-label"?: string | undefined;
};

export type IconRenderer = <M>(h: Html.H<M>, props?: IconProps) => View.Content<M>;

type IconNode = readonly [string, Readonly<Record<string, string>>];

type IconDef = { readonly type: "outline" | "filled"; readonly nodes: ReadonlyArray<IconNode> };

const ICONS = {
  IconAdjustmentsHorizontal: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M4 6l8 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M16 6l4 0",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M6 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M4 12l2 0",
          key: "svg-4",
        },
      ],
      [
        "path",
        {
          d: "M10 12l10 0",
          key: "svg-5",
        },
      ],
      [
        "path",
        {
          d: "M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
          key: "svg-6",
        },
      ],
      [
        "path",
        {
          d: "M4 18l11 0",
          key: "svg-7",
        },
      ],
      [
        "path",
        {
          d: "M19 18l1 0",
          key: "svg-8",
        },
      ],
    ],
  },
  IconAlertTriangle: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 9v4",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M12 16h.01",
          key: "svg-2",
        },
      ],
    ],
  },
  IconArrowBackUp: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M9 14l-4 -4l4 -4",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M5 10h11a4 4 0 1 1 0 8h-1",
          key: "svg-1",
        },
      ],
    ],
  },
  IconArrowDown: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 5l0 14",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M18 13l-6 6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M6 13l6 6",
          key: "svg-2",
        },
      ],
    ],
  },
  IconArrowLeft: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 12l14 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M5 12l6 6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M5 12l6 -6",
          key: "svg-2",
        },
      ],
    ],
  },
  IconArrowRight: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 12l14 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M13 18l6 -6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M13 6l6 6",
          key: "svg-2",
        },
      ],
    ],
  },
  IconArrowUp: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 5l0 14",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M18 11l-6 -6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M6 11l6 -6",
          key: "svg-2",
        },
      ],
    ],
  },
  IconArrowUpRight: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M17 7l-10 10",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M8 7l9 0l0 9",
          key: "svg-1",
        },
      ],
    ],
  },
  IconArrowsMaximize: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M16 4l4 0l0 4",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M14 10l6 -6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M8 20l-4 0l0 -4",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M4 20l6 -6",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M16 20l4 0l0 -4",
          key: "svg-4",
        },
      ],
      [
        "path",
        {
          d: "M14 14l6 6",
          key: "svg-5",
        },
      ],
      [
        "path",
        {
          d: "M8 4l-4 0l0 4",
          key: "svg-6",
        },
      ],
      [
        "path",
        {
          d: "M4 4l6 6",
          key: "svg-7",
        },
      ],
    ],
  },
  IconAspectRatio: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M7 12v-3h3",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M17 12v3h-3",
          key: "svg-2",
        },
      ],
    ],
  },
  IconBookmark: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M18 7v14l-6 -4l-6 4v-14a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4",
          key: "svg-0",
        },
      ],
    ],
  },
  IconBookmarkFilled: {
    type: "filled",
    nodes: [
      [
        "path",
        {
          d: "M14 2a5 5 0 0 1 5 5v14a1 1 0 0 1 -1.555 .832l-5.445 -3.63l-5.444 3.63a1 1 0 0 1 -1.55 -.72l-.006 -.112v-14a5 5 0 0 1 5 -5h4z",
          key: "svg-0",
        },
      ],
    ],
  },
  IconCalendar: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-12",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M16 3v4",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M8 3v4",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M4 11h16",
          key: "svg-3",
        },
      ],
    ],
  },
  IconCalendarEvent: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 7a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2l0 -12",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M16 3l0 4",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M8 3l0 4",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M4 11l16 0",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M8 15h2v2h-2l0 -2",
          key: "svg-4",
        },
      ],
    ],
  },
  IconCheck: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 12l5 5l10 -10",
          key: "svg-0",
        },
      ],
    ],
  },
  IconChevronDown: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M6 9l6 6l6 -6",
          key: "svg-0",
        },
      ],
    ],
  },
  IconChevronLeft: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M15 6l-6 6l6 6",
          key: "svg-0",
        },
      ],
    ],
  },
  IconChevronRight: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M9 6l6 6l-6 6",
          key: "svg-0",
        },
      ],
    ],
  },
  IconCircleCheck: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M9 12l2 2l4 -4",
          key: "svg-1",
        },
      ],
    ],
  },
  IconCircleCheckFilled: {
    type: "filled",
    nodes: [
      [
        "path",
        {
          d: "M17 3.34a10 10 0 1 1 -14.995 8.984l-.005 -.324l.005 -.324a10 10 0 0 1 14.995 -8.336zm-1.293 5.953a1 1 0 0 0 -1.32 -.083l-.094 .083l-3.293 3.292l-1.293 -1.292l-.094 -.083a1 1 0 0 0 -1.403 1.403l.083 .094l2 2l.094 .083a1 1 0 0 0 1.226 0l.094 -.083l4 -4l.083 -.094a1 1 0 0 0 -.083 -1.32z",
          key: "svg-0",
        },
      ],
    ],
  },
  IconCircleX: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M10 10l4 4m0 -4l-4 4",
          key: "svg-1",
        },
      ],
    ],
  },
  IconClock: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M12 7v5l3 3",
          key: "svg-1",
        },
      ],
    ],
  },
  IconCopy: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1",
          key: "svg-1",
        },
      ],
    ],
  },
  IconCrown: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 6l4 6l5 -4l-2 10h-14l-2 -10l5 4l4 -6",
          key: "svg-0",
        },
      ],
    ],
  },
  IconCrownFilled: {
    type: "filled",
    nodes: [
      [
        "path",
        {
          d: "M19 19h-14c-.5 0 -.9 -.3 -1 -.8l-2 -10c0 -.4 .1 -.8 .5 -1.1c.4 -.2 .8 -.2 1.1 0l4.1 3.3l3.4 -5.1c.4 -.6 1.3 -.6 1.7 0l3.4 5.1l4.1 -3.3c.3 -.3 .8 -.3 1.1 0c.4 .2 .5 .6 .5 1.1l-2 10c0 .5 -.5 .8 -1 .8z",
          key: "svg-0",
        },
      ],
    ],
  },
  IconDeviceDesktop: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 5a1 1 0 0 1 1 -1h16a1 1 0 0 1 1 1v10a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-10",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M7 20h10",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M9 16v4",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M15 16v4",
          key: "svg-3",
        },
      ],
    ],
  },
  IconDots: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-2",
        },
      ],
    ],
  },
  IconDownload: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M7 11l5 5l5 -5",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M12 4l0 12",
          key: "svg-2",
        },
      ],
    ],
  },
  IconExternalLink: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M11 13l9 -9",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M15 4h5v5",
          key: "svg-2",
        },
      ],
    ],
  },
  IconEyeOff: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M10.585 10.587a2 2 0 0 0 2.829 2.828",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M3 3l18 18",
          key: "svg-2",
        },
      ],
    ],
  },
  IconFilter: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 4h16v2.172a2 2 0 0 1 -.586 1.414l-4.414 4.414v7l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227",
          key: "svg-0",
        },
      ],
    ],
  },
  IconFilterOff: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M8 4h12v2.172a2 2 0 0 1 -.586 1.414l-3.914 3.914m-.5 3.5v4l-6 2v-8.5l-4.48 -4.928a2 2 0 0 1 -.52 -1.345v-2.227",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M3 3l18 18",
          key: "svg-1",
        },
      ],
    ],
  },
  IconGripVertical: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M8 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M8 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M8 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M14 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M14 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-4",
        },
      ],
      [
        "path",
        {
          d: "M14 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          key: "svg-5",
        },
      ],
    ],
  },
  IconId: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 7a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v10a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3l0 -10",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M7 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M15 8l2 0",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M15 12l2 0",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M7 16l10 0",
          key: "svg-4",
        },
      ],
    ],
  },
  IconInfoCircle: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M12 9h.01",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M11 12h1v4h1",
          key: "svg-2",
        },
      ],
    ],
  },
  IconKeyboard: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M2 8a2 2 0 0 1 2 -2h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2l0 -8",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M6 10l0 .01",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M10 10l0 .01",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M14 10l0 .01",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M18 10l0 .01",
          key: "svg-4",
        },
      ],
      [
        "path",
        {
          d: "M6 14l0 .01",
          key: "svg-5",
        },
      ],
      [
        "path",
        {
          d: "M18 14l0 .01",
          key: "svg-6",
        },
      ],
      [
        "path",
        {
          d: "M10 14l4 .01",
          key: "svg-7",
        },
      ],
    ],
  },
  IconLayoutDashboard: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 4h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M5 16h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M15 12h4a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M15 4h4a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1",
          key: "svg-3",
        },
      ],
    ],
  },
  IconLayoutGrid: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M14 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4",
          key: "svg-3",
        },
      ],
    ],
  },
  IconLink: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M9 15l6 -6",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463",
          key: "svg-2",
        },
      ],
    ],
  },
  IconListNumbers: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M11 6h9",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M11 12h9",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M12 18h8",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M4 16a2 2 0 1 1 4 0c0 .591 -.5 1 -1 1.5l-3 2.5h4",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M6 10v-6l-2 2",
          key: "svg-4",
        },
      ],
    ],
  },
  IconLock: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M8 11v-4a4 4 0 1 1 8 0v4",
          key: "svg-2",
        },
      ],
    ],
  },
  IconLockOpen: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M8 11v-5a4 4 0 0 1 8 0",
          key: "svg-2",
        },
      ],
    ],
  },
  IconLogout: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M14 8v-2a2 2 0 0 0 -2 -2h-7a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2 -2v-2",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M9 12h12l-3 -3",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M18 15l3 -3",
          key: "svg-2",
        },
      ],
    ],
  },
  IconMail: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M3 7l9 6l9 -6",
          key: "svg-1",
        },
      ],
    ],
  },
  IconMaximize: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 8v-2a2 2 0 0 1 2 -2h2",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M4 16v2a2 2 0 0 0 2 2h2",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M16 4h2a2 2 0 0 1 2 2v2",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M16 20h2a2 2 0 0 0 2 -2v-2",
          key: "svg-3",
        },
      ],
    ],
  },
  IconMenu2: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 6l16 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M4 12l16 0",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M4 18l16 0",
          key: "svg-2",
        },
      ],
    ],
  },
  IconMessage: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M8 9h8",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M8 13h6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12",
          key: "svg-2",
        },
      ],
    ],
  },
  IconMinus: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 12l14 0",
          key: "svg-0",
        },
      ],
    ],
  },
  IconMoon: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008",
          key: "svg-0",
        },
      ],
    ],
  },
  IconPencil: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M13.5 6.5l4 4",
          key: "svg-1",
        },
      ],
    ],
  },
  IconPhoto: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M15 8h.01",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M3 6a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v12a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3v-12",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M14 14l1 -1c.928 -.893 2.072 -.893 3 0l3 3",
          key: "svg-3",
        },
      ],
    ],
  },
  IconPhotoOff: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M15 8h.01",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M7 3h11a3 3 0 0 1 3 3v11m-.856 3.099a2.991 2.991 0 0 1 -2.144 .901h-12a3 3 0 0 1 -3 -3v-12c0 -.845 .349 -1.608 .91 -2.153",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M3 16l5 -5c.928 -.893 2.072 -.893 3 0l5 5",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M16.33 12.338c.574 -.054 1.155 .166 1.67 .662l3 3",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M3 3l18 18",
          key: "svg-4",
        },
      ],
    ],
  },
  IconPlayerPlay: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M7 4v16l13 -8l-13 -8",
          key: "svg-0",
        },
      ],
    ],
  },
  IconPlus: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 5l0 14",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M5 12l14 0",
          key: "svg-1",
        },
      ],
    ],
  },
  IconQrcode: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M7 17l0 .01",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M14 5a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M7 7l0 .01",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M4 15a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-4a1 1 0 0 1 -1 -1l0 -4",
          key: "svg-4",
        },
      ],
      [
        "path",
        {
          d: "M17 7l0 .01",
          key: "svg-5",
        },
      ],
      [
        "path",
        {
          d: "M14 14l3 0",
          key: "svg-6",
        },
      ],
      [
        "path",
        {
          d: "M20 14l0 .01",
          key: "svg-7",
        },
      ],
      [
        "path",
        {
          d: "M14 14l0 3",
          key: "svg-8",
        },
      ],
      [
        "path",
        {
          d: "M14 20l3 0",
          key: "svg-9",
        },
      ],
      [
        "path",
        {
          d: "M17 17l3 0",
          key: "svg-10",
        },
      ],
      [
        "path",
        {
          d: "M20 17l0 3",
          key: "svg-11",
        },
      ],
    ],
  },
  IconSearch: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 10a7 7 0 1 0 14 0a7 7 0 1 0 -14 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M21 21l-6 -6",
          key: "svg-1",
        },
      ],
    ],
  },
  IconSelector: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M8 9l4 -4l4 4",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M16 15l-4 4l-4 -4",
          key: "svg-1",
        },
      ],
    ],
  },
  IconSettings: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0",
          key: "svg-1",
        },
      ],
    ],
  },
  IconShieldCheck: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M11.46 20.846a12 12 0 0 1 -7.96 -14.846a12 12 0 0 0 8.5 -3a12 12 0 0 0 8.5 3a12 12 0 0 1 -.09 7.06",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M15 19l2 2l4 -4",
          key: "svg-1",
        },
      ],
    ],
  },
  IconSparkles: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M16 18a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m0 -12a2 2 0 0 1 2 2a2 2 0 0 1 2 -2a2 2 0 0 1 -2 -2a2 2 0 0 1 -2 2m-7 12a6 6 0 0 1 6 -6a6 6 0 0 1 -6 -6a6 6 0 0 1 -6 6a6 6 0 0 1 6 6",
          key: "svg-0",
        },
      ],
    ],
  },
  IconStar: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873l-6.158 -3.245",
          key: "svg-0",
        },
      ],
    ],
  },
  IconStarFilled: {
    type: "filled",
    nodes: [
      [
        "path",
        {
          d: "M8.243 7.34l-6.38 .925l-.113 .023a1 1 0 0 0 -.44 1.684l4.622 4.499l-1.09 6.355l-.013 .11a1 1 0 0 0 1.464 .944l5.706 -3l5.693 3l.1 .046a1 1 0 0 0 1.352 -1.1l-1.091 -6.355l4.624 -4.5l.078 -.085a1 1 0 0 0 -.633 -1.62l-6.38 -.926l-2.852 -5.78a1 1 0 0 0 -1.794 0l-2.853 5.78z",
          key: "svg-0",
        },
      ],
    ],
  },
  IconSun: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7",
          key: "svg-1",
        },
      ],
    ],
  },
  IconTags: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 8v4.172a2 2 0 0 0 .586 1.414l5.71 5.71a2.41 2.41 0 0 0 3.408 0l3.592 -3.592a2.41 2.41 0 0 0 0 -3.408l-5.71 -5.71a2 2 0 0 0 -1.414 -.586h-4.172a2 2 0 0 0 -2 2",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M18 19l1.592 -1.592a4.82 4.82 0 0 0 0 -6.816l-4.592 -4.592",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M7 10h-.01",
          key: "svg-2",
        },
      ],
    ],
  },
  IconTrash: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 7l16 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M10 11l0 6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M14 11l0 6",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3",
          key: "svg-4",
        },
      ],
    ],
  },
  IconTrophy: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M8 21l8 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M12 17l0 4",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M7 4l10 0",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M17 4v8a5 5 0 0 1 -10 0v-8",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M3 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
          key: "svg-4",
        },
      ],
      [
        "path",
        {
          d: "M17 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
          key: "svg-5",
        },
      ],
    ],
  },
  IconUpload: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M7 9l5 -5l5 5",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M12 4l0 12",
          key: "svg-2",
        },
      ],
    ],
  },
  IconUserPlus: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M16 19h6",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M19 16v6",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M6 21v-2a4 4 0 0 1 4 -4h4",
          key: "svg-3",
        },
      ],
    ],
  },
  IconUserShield: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M6 21v-2a4 4 0 0 1 4 -4h2",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M22 16c0 4 -2.5 6 -3.5 6s-3.5 -2 -3.5 -6c1 0 2.5 -.5 3.5 -1.5c1 1 2.5 1.5 3.5 1.5",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0",
          key: "svg-2",
        },
      ],
    ],
  },
  IconUsers: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M3 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M16 3.13a4 4 0 0 1 0 7.75",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M21 21v-2a4 4 0 0 0 -3 -3.85",
          key: "svg-3",
        },
      ],
    ],
  },
  IconWorld: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M3.6 9h16.8",
          key: "svg-1",
        },
      ],
      [
        "path",
        {
          d: "M3.6 15h16.8",
          key: "svg-2",
        },
      ],
      [
        "path",
        {
          d: "M11.5 3a17 17 0 0 0 0 18",
          key: "svg-3",
        },
      ],
      [
        "path",
        {
          d: "M12.5 3a17 17 0 0 1 0 18",
          key: "svg-4",
        },
      ],
    ],
  },
  IconX: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M18 6l-12 12",
          key: "svg-0",
        },
      ],
      [
        "path",
        {
          d: "M6 6l12 12",
          key: "svg-1",
        },
      ],
    ],
  },
  IconAperture: {
    type: "outline",
    nodes: [
      ["path", { d: "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", key: "svg-0" }],
      ["path", { d: "M3.6 15h10.55", key: "svg-1" }],
      ["path", { d: "M6.551 4.938l3.26 10.034", key: "svg-2" }],
      ["path", { d: "M17.032 4.636l-8.535 6.201", key: "svg-3" }],
      ["path", { d: "M20.559 14.51l-8.535 -6.201", key: "svg-4" }],
      ["path", { d: "M12.257 20.916l3.261 -10.034", key: "svg-5" }],
    ],
  },
  IconAward: {
    type: "outline",
    nodes: [
      ["path", { d: "M12 9m-6 0a6 6 0 1 0 12 0a6 6 0 1 0 -12 0", key: "svg-0" }],
      ["path", { d: "M12 15l3.4 5.89l1.598 -3.233l3.598 .232l-3.4 -5.889", key: "svg-1" }],
      ["path", { d: "M6.802 12l-3.4 5.89l3.598 -.233l1.598 3.232l3.4 -5.889", key: "svg-2" }],
    ],
  },
  IconBolt: {
    type: "outline",
    nodes: [["path", { d: "M13 3l0 7l6 0l-8 11l0 -7l-6 0l8 -11", key: "svg-0" }]],
  },
  IconCamera: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2",
          key: "svg-0",
        },
      ],
      ["path", { d: "M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0", key: "svg-1" }],
    ],
  },
  IconCompass: {
    type: "outline",
    nodes: [
      ["path", { d: "M8 16l2 -6l6 -2l-2 6l-6 2", key: "svg-0" }],
      ["path", { d: "M12 12m-9 0a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", key: "svg-1" }],
      ["path", { d: "M12 3l0 2", key: "svg-2" }],
      ["path", { d: "M12 19l0 2", key: "svg-3" }],
      ["path", { d: "M3 12l2 0", key: "svg-4" }],
      ["path", { d: "M19 12l2 0", key: "svg-5" }],
    ],
  },
  IconDeviceMobile: {
    type: "outline",
    nodes: [
      ["path", { d: "M6 5a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-14", key: "svg-0" }],
      ["path", { d: "M11 4h2", key: "svg-1" }],
      ["path", { d: "M12 17v.01", key: "svg-2" }],
    ],
  },
  IconMovie: {
    type: "outline",
    nodes: [
      ["path", { d: "M4 4m0 2a2 2 0 0 1 2 -2h12a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z", key: "svg-0" }],
      ["path", { d: "M8 4l0 16", key: "svg-1" }],
      ["path", { d: "M16 4l0 16", key: "svg-2" }],
      ["path", { d: "M4 8l4 0", key: "svg-3" }],
      ["path", { d: "M4 16l4 0", key: "svg-4" }],
      ["path", { d: "M4 12l16 0", key: "svg-5" }],
      ["path", { d: "M16 8l4 0", key: "svg-6" }],
      ["path", { d: "M16 16l4 0", key: "svg-7" }],
    ],
  },
  IconPalette: {
    type: "outline",
    nodes: [
      [
        "path",
        {
          d: "M12 21a9 9 0 0 1 0 -18c4.97 0 9 3.582 9 8c0 1.06 -.474 2.078 -1.318 2.828c-.844 .75 -1.989 1.172 -3.182 1.172h-2.5a2 2 0 0 0 -1 3.75a1.3 1.3 0 0 1 -1 2.25",
          key: "svg-0",
        },
      ],
      ["path", { d: "M8.5 10.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", key: "svg-1" }],
      ["path", { d: "M12.5 7.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", key: "svg-2" }],
      ["path", { d: "M16.5 10.5m-1 0a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", key: "svg-3" }],
    ],
  },
  IconSchool: {
    type: "outline",
    nodes: [
      ["path", { d: "M22 9l-10 -4l-10 4l10 4l10 -4v6", key: "svg-0" }],
      ["path", { d: "M6 10.6v5.4a6 3 0 0 0 12 0v-5.4", key: "svg-1" }],
    ],
  },
  IconBooks: {
    type: "outline",
    nodes: [
      ["path", { d: "M5 4m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1z", key: "svg-0" }],
      ["path", { d: "M9 4m0 1a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v14a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1z", key: "svg-1" }],
      ["path", { d: "M5 8h4", key: "svg-2" }],
      ["path", { d: "M9 16h4", key: "svg-3" }],
      [
        "path",
        {
          d: "M13.803 4.56l2.184 -.53c.562 -.135 1.133 .19 1.282 .732l3.695 13.418a1.02 1.02 0 0 1 -.634 1.219l-.133 .041l-2.184 .53c-.562 .135 -1.133 -.19 -1.282 -.732l-3.695 -13.418a1.02 1.02 0 0 1 .634 -1.219l.133 -.041z",
          key: "svg-4",
        },
      ],
      ["path", { d: "M14 9l4 -1", key: "svg-5" }],
      ["path", { d: "M16 16l3.923 -.98", key: "svg-6" }],
    ],
  },
  IconUser: {
    type: "outline",
    nodes: [
      ["path", { d: "M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0", key: "svg-0" }],
      ["path", { d: "M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2", key: "svg-1" }],
    ],
  },
} as const satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

const renderNode = <M>(h: Html.H<M>, [tag, attrs]: IconNode) => {
  const cleanAttrs = Object.fromEntries(Object.entries(attrs).filter(([k]) => k !== "key"));

  switch (tag) {
    case "path":
      return h.path.attrs(cleanAttrs);
    case "circle":
      return h.circle.attrs(cleanAttrs);
    case "rect":
      return h.rect.attrs(cleanAttrs);
    case "line":
      return h.line.attrs(cleanAttrs);
    case "polyline":
      return h.polyline.attrs(cleanAttrs);
    case "polygon":
      return h.polygon.attrs(cleanAttrs);
    case "ellipse":
      return h.ellipse.attrs(cleanAttrs);
    default:
      return h.path.attrs(cleanAttrs);
  }
};

export const renderIcon = <M>(h: Html.H<M>, name: IconName, props: IconProps = {}) => {
  const def = ICONS[name];
  const size = String(props.size ?? 24);
  const stroke = String(props.stroke ?? 2);
  const isFilled = def.type === "filled";

  const entries: Array<readonly [string, string]> = [
    ["xmlns", "http://www.w3.org/2000/svg"],
    ["width", size],
    ["height", size],
    ["viewBox", "0 0 24 24"],
    ["fill", isFilled ? "currentColor" : "none"],
  ];

  if (!isFilled) {
    entries.push(
      ["stroke", "currentColor"],
      ["stroke-width", stroke],
      ["stroke-linecap", "round"],
      ["stroke-linejoin", "round"],
    );
  }

  if (props["aria-label"]) {
    entries.push(["aria-label", props["aria-label"]], ["role", "img"]);
  } else {
    entries.push(["aria-hidden", "true"]);
  }

  let el = h.svg.attrs(Object.fromEntries(entries));

  if (props.class) {
    el = el.class(props.class);
  }

  return el.children(...def.nodes.map((node) => renderNode(h, node)));
};

export const IconAdjustmentsHorizontal: IconRenderer = (h, props) => renderIcon(h, "IconAdjustmentsHorizontal", props);
export const IconAlertTriangle: IconRenderer = (h, props) => renderIcon(h, "IconAlertTriangle", props);
export const IconArrowBackUp: IconRenderer = (h, props) => renderIcon(h, "IconArrowBackUp", props);
export const IconArrowDown: IconRenderer = (h, props) => renderIcon(h, "IconArrowDown", props);
export const IconArrowLeft: IconRenderer = (h, props) => renderIcon(h, "IconArrowLeft", props);
export const IconArrowRight: IconRenderer = (h, props) => renderIcon(h, "IconArrowRight", props);
export const IconArrowUp: IconRenderer = (h, props) => renderIcon(h, "IconArrowUp", props);
export const IconArrowUpRight: IconRenderer = (h, props) => renderIcon(h, "IconArrowUpRight", props);
export const IconArrowsMaximize: IconRenderer = (h, props) => renderIcon(h, "IconArrowsMaximize", props);
export const IconAspectRatio: IconRenderer = (h, props) => renderIcon(h, "IconAspectRatio", props);
export const IconBookmark: IconRenderer = (h, props) => renderIcon(h, "IconBookmark", props);
export const IconBookmarkFilled: IconRenderer = (h, props) => renderIcon(h, "IconBookmarkFilled", props);
export const IconCalendar: IconRenderer = (h, props) => renderIcon(h, "IconCalendar", props);
export const IconCalendarEvent: IconRenderer = (h, props) => renderIcon(h, "IconCalendarEvent", props);
export const IconCheck: IconRenderer = (h, props) => renderIcon(h, "IconCheck", props);
export const IconChevronDown: IconRenderer = (h, props) => renderIcon(h, "IconChevronDown", props);
export const IconChevronLeft: IconRenderer = (h, props) => renderIcon(h, "IconChevronLeft", props);
export const IconChevronRight: IconRenderer = (h, props) => renderIcon(h, "IconChevronRight", props);
export const IconCircleCheck: IconRenderer = (h, props) => renderIcon(h, "IconCircleCheck", props);
export const IconCircleCheckFilled: IconRenderer = (h, props) => renderIcon(h, "IconCircleCheckFilled", props);
export const IconCircleX: IconRenderer = (h, props) => renderIcon(h, "IconCircleX", props);
export const IconClock: IconRenderer = (h, props) => renderIcon(h, "IconClock", props);
export const IconCopy: IconRenderer = (h, props) => renderIcon(h, "IconCopy", props);
export const IconCrown: IconRenderer = (h, props) => renderIcon(h, "IconCrown", props);
export const IconCrownFilled: IconRenderer = (h, props) => renderIcon(h, "IconCrownFilled", props);
export const IconDeviceDesktop: IconRenderer = (h, props) => renderIcon(h, "IconDeviceDesktop", props);
export const IconDots: IconRenderer = (h, props) => renderIcon(h, "IconDots", props);
export const IconDownload: IconRenderer = (h, props) => renderIcon(h, "IconDownload", props);
export const IconExternalLink: IconRenderer = (h, props) => renderIcon(h, "IconExternalLink", props);
export const IconEyeOff: IconRenderer = (h, props) => renderIcon(h, "IconEyeOff", props);
export const IconFilter: IconRenderer = (h, props) => renderIcon(h, "IconFilter", props);
export const IconFilterOff: IconRenderer = (h, props) => renderIcon(h, "IconFilterOff", props);
export const IconGripVertical: IconRenderer = (h, props) => renderIcon(h, "IconGripVertical", props);
export const IconId: IconRenderer = (h, props) => renderIcon(h, "IconId", props);
export const IconInfoCircle: IconRenderer = (h, props) => renderIcon(h, "IconInfoCircle", props);
export const IconKeyboard: IconRenderer = (h, props) => renderIcon(h, "IconKeyboard", props);
export const IconLayoutDashboard: IconRenderer = (h, props) => renderIcon(h, "IconLayoutDashboard", props);
export const IconLayoutGrid: IconRenderer = (h, props) => renderIcon(h, "IconLayoutGrid", props);
export const IconLink: IconRenderer = (h, props) => renderIcon(h, "IconLink", props);
export const IconListNumbers: IconRenderer = (h, props) => renderIcon(h, "IconListNumbers", props);
export const IconLock: IconRenderer = (h, props) => renderIcon(h, "IconLock", props);
export const IconLockOpen: IconRenderer = (h, props) => renderIcon(h, "IconLockOpen", props);
export const IconLogout: IconRenderer = (h, props) => renderIcon(h, "IconLogout", props);
export const IconMail: IconRenderer = (h, props) => renderIcon(h, "IconMail", props);
export const IconMaximize: IconRenderer = (h, props) => renderIcon(h, "IconMaximize", props);
export const IconMenu2: IconRenderer = (h, props) => renderIcon(h, "IconMenu2", props);
export const IconMessage: IconRenderer = (h, props) => renderIcon(h, "IconMessage", props);
export const IconMinus: IconRenderer = (h, props) => renderIcon(h, "IconMinus", props);
export const IconMoon: IconRenderer = (h, props) => renderIcon(h, "IconMoon", props);
export const IconPencil: IconRenderer = (h, props) => renderIcon(h, "IconPencil", props);
export const IconPhoto: IconRenderer = (h, props) => renderIcon(h, "IconPhoto", props);
export const IconPhotoOff: IconRenderer = (h, props) => renderIcon(h, "IconPhotoOff", props);
export const IconPlayerPlay: IconRenderer = (h, props) => renderIcon(h, "IconPlayerPlay", props);
export const IconPlus: IconRenderer = (h, props) => renderIcon(h, "IconPlus", props);
export const IconQrcode: IconRenderer = (h, props) => renderIcon(h, "IconQrcode", props);
export const IconSearch: IconRenderer = (h, props) => renderIcon(h, "IconSearch", props);
export const IconSelector: IconRenderer = (h, props) => renderIcon(h, "IconSelector", props);
export const IconSettings: IconRenderer = (h, props) => renderIcon(h, "IconSettings", props);
export const IconShieldCheck: IconRenderer = (h, props) => renderIcon(h, "IconShieldCheck", props);
export const IconSparkles: IconRenderer = (h, props) => renderIcon(h, "IconSparkles", props);
export const IconStar: IconRenderer = (h, props) => renderIcon(h, "IconStar", props);
export const IconStarFilled: IconRenderer = (h, props) => renderIcon(h, "IconStarFilled", props);
export const IconSun: IconRenderer = (h, props) => renderIcon(h, "IconSun", props);
export const IconTags: IconRenderer = (h, props) => renderIcon(h, "IconTags", props);
export const IconTrash: IconRenderer = (h, props) => renderIcon(h, "IconTrash", props);
export const IconTrophy: IconRenderer = (h, props) => renderIcon(h, "IconTrophy", props);
export const IconUpload: IconRenderer = (h, props) => renderIcon(h, "IconUpload", props);
export const IconUserPlus: IconRenderer = (h, props) => renderIcon(h, "IconUserPlus", props);
export const IconUserShield: IconRenderer = (h, props) => renderIcon(h, "IconUserShield", props);
export const IconUsers: IconRenderer = (h, props) => renderIcon(h, "IconUsers", props);
export const IconWorld: IconRenderer = (h, props) => renderIcon(h, "IconWorld", props);
export const IconX: IconRenderer = (h, props) => renderIcon(h, "IconX", props);
export const IconAperture: IconRenderer = (h, props) => renderIcon(h, "IconAperture", props);
export const IconAward: IconRenderer = (h, props) => renderIcon(h, "IconAward", props);
export const IconBolt: IconRenderer = (h, props) => renderIcon(h, "IconBolt", props);
export const IconCamera: IconRenderer = (h, props) => renderIcon(h, "IconCamera", props);
export const IconCompass: IconRenderer = (h, props) => renderIcon(h, "IconCompass", props);
export const IconDeviceMobile: IconRenderer = (h, props) => renderIcon(h, "IconDeviceMobile", props);
export const IconMovie: IconRenderer = (h, props) => renderIcon(h, "IconMovie", props);
export const IconPalette: IconRenderer = (h, props) => renderIcon(h, "IconPalette", props);
export const IconSchool: IconRenderer = (h, props) => renderIcon(h, "IconSchool", props);
export const IconBooks: IconRenderer = (h, props) => renderIcon(h, "IconBooks", props);
export const IconUser: IconRenderer = (h, props) => renderIcon(h, "IconUser", props);
