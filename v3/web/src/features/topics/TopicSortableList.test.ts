import { afterEach, describe, expect, it } from "bun:test";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as HtmlHydrate from "effect/ui/html/HtmlHydrate";
import * as HtmlServer from "effect/ui/html/HtmlServer";
import * as UiSchema from "effect/ui/UiSchema";
import { Window } from "happy-dom";
import type { Competition } from "@/api/competitions.ts";
import { type Topic, UpdateTopic } from "@/api/topics.ts";
import { PostToast } from "@/components/ui/toast.ts";
import { TopicSortableList } from "./TopicSortableList.ts";
import {
  keyboardStep,
  reorderItems,
  resolveTopicOrder,
  rubberBand,
  siblingShifts,
  slotTops,
  targetIndexForDrag,
  visualSlot,
} from "./TopicSortableList.logic.ts";

const installDom = () => {
  const win = new Window({ url: "http://localhost/" });

  const previous = {
    document: globalThis.document,
    DOMParser: globalThis.DOMParser,
    window: globalThis.window,
    HTMLElement: globalThis.HTMLElement,
    Element: globalThis.Element,
    Node: globalThis.Node,
    MutationObserver: globalThis.MutationObserver,
    Event: globalThis.Event,
    CustomEvent: globalThis.CustomEvent,
    MouseEvent: globalThis.MouseEvent,
    KeyboardEvent: globalThis.KeyboardEvent,
  };

  Object.assign(globalThis, {
    document: win.document,
    DOMParser: win.DOMParser,
    window: win,
    HTMLElement: win.HTMLElement,
    Element: win.Element,
    Node: win.Node,
    MutationObserver: win.MutationObserver,
    Event: win.Event,
    CustomEvent: win.CustomEvent,
    MouseEvent: win.MouseEvent,
    KeyboardEvent: win.KeyboardEvent,
  });

  return {
    win,
    cleanup: () => {
      Object.assign(globalThis, previous);
      win.close();
    },
  };
};

let cleanupDom: (() => void) | undefined;

afterEach(() => {
  cleanupDom?.();
  cleanupDom = undefined;
});

const competitionFixture: Competition = {
  id: "comp-1",
  organization_id: "org-1",
  name: "Autumn Marathon",
  slug: "autumn-marathon",
  description: "",
  opens_at: null,
  closes_at: null,
  published_at: null,
  time_zone: "UTC",
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_prefix: null,
  reference_digits: null,
  reference_mode: "assigned",
  validation_rules: [],
  contact_sheet_config: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const topicFixture = (id: string, name: string, pos: number): Topic => ({
  id,
  competition_id: "comp-1",
  sponsor_id: null,
  name,
  position: pos,
  opens_at: null,
  closes_at: null,
  submissions: 0,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
});

const testServicesLayer = Layer.mergeAll(
  UpdateTopic.toLayer(Effect.succeed(() => Effect.succeed(topicFixture("t1", "Toto", 1)))),
  PostToast.toLayer(Effect.succeed(() => Effect.void)),
);

const dispatchPointer = (
  target: EventTarget,
  type: string,
  opts: {
    readonly clientX: number;
    readonly clientY: number;
    readonly buttons?: number;
    readonly pointerType?: string;
    readonly pointerId?: number;
  },
) => {
  const event = new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: opts.clientX,
    clientY: opts.clientY,
    button: 0,
    buttons: opts.buttons ?? 1,
  });

  Object.defineProperties(event, {
    pointerId: { value: opts.pointerId ?? 1 },
    pointerType: { value: opts.pointerType ?? "mouse" },
    isPrimary: { value: true },
  });
  target.dispatchEvent(event);
};

describe("TopicSortableList.logic", () => {
  it("computes monotonic candidate slot tops and clamps drags past either edge", () => {
    const slots = slotTops([64, 64], 12, 0, 100);

    expect(slots).toEqual([100, 176]);
    expect(targetIndexForDrag(40, slots)).toBe(0);
    expect(targetIndexForDrag(137, slots)).toBe(0);
    expect(targetIndexForDrag(138, slots)).toBe(1);
    expect(targetIndexForDrag(420, slots)).toBe(1);
  });

  it("handles unequal expanded and collapsed item heights without oscillation", () => {
    const heights = [300, 64, 120];
    const slotsFromFirst = slotTops(heights, 12, 0, 100);

    expect(slotsFromFirst).toEqual([100, 176, 308]);
    expect(targetIndexForDrag(138, slotsFromFirst)).toBe(1);
    expect(targetIndexForDrag(242, slotsFromFirst)).toBe(2);
    expect(siblingShifts(heights, 12, 0, 2)).toEqual([0, -312, -312]);
    expect(siblingShifts(heights, 12, 2, 0)).toEqual([132, 132, 0]);
  });

  it("computes live 1-based visual slot badges during drags", () => {
    expect([0, 1, 2].map((i) => visualSlot(i, 0, 2))).toEqual([3, 1, 2]);
    expect([0, 1, 2].map((i) => visualSlot(i, 2, 0))).toEqual([2, 3, 1]);
    expect([0, 1].map((i) => visualSlot(i, 0, 0))).toEqual([1, 2]);
  });

  it("keeps optimistic order pinned until the server list changes", () => {
    expect(resolveTopicOrder(["t1", "t2"], ["t2", "t1"], ["t1", "t2"], 1)).toEqual(["t2", "t1"]);
    // Mutation succeeded, refetch still in flight -> no snap-back.
    expect(resolveTopicOrder(["t1", "t2"], ["t2", "t1"], ["t1", "t2"], 0)).toEqual(["t2", "t1"]);
    // Refetch arrived with updated server order -> adopt server order.
    expect(resolveTopicOrder(["t2", "t1"], ["t2", "t1"], ["t1", "t2"], 0)).toEqual(["t2", "t1"]);
    // New topic added while move in flight -> append new topic instead of hiding it.
    expect(resolveTopicOrder(["t1", "t2", "t3"], ["t2", "t1"], ["t1", "t2"], 1)).toEqual(["t2", "t1", "t3"]);
    // Rollback on error (`moved: null`).
    expect(resolveTopicOrder(["t1", "t2"], null, null, 0)).toEqual(["t1", "t2"]);
  });

  it("applies asymptotic rubber-band resistance and keyboard step bounds", () => {
    expect(rubberBand(0, 36)).toBe(0);
    expect(rubberBand(1000, 36)).toBeLessThan(36);
    expect(rubberBand(-1000, 36)).toBeGreaterThan(-36);
    expect(keyboardStep(0, 3, "ArrowDown")).toBe(1);
    expect(keyboardStep(0, 3, "ArrowUp")).toBe(0);
    expect(keyboardStep(0, 3, "End")).toBe(2);
    expect(keyboardStep(2, 3, "Home")).toBe(0);
  });
});

describe("TopicSortableList interactions", () => {
  const HarnessMessage = UiSchema.TaggedEnum({
    Reordered: { from: Schema.Number, to: Schema.Number },
    Toggled: { id: Schema.String, open: Schema.Boolean },
    Delete: { id: Schema.String, name: Schema.String },
  });

  const makeHarness = (onEvent: (event: string) => void) => {
    const topics = [topicFixture("t1", "Toto", 1), topicFixture("t2", "Lolo", 2)];

    return Html.component({
      name: "TopicSortableHarness",
      model: Schema.Struct({
        order: Schema.Array(Schema.String),
        expandedIds: Schema.Array(Schema.String),
      }),
      message: HarnessMessage,
    }).make({
      init: () => ({ order: ["t1", "t2"], expandedIds: [] }),
      update: {
        Reordered: ($, { from, to }) => {
          onEvent(`reordered:${from}->${to}`);

          return $.evolve({ order: reorderItems($.model.order, from, to) });
        },
        Toggled: ($, { id, open }) => {
          onEvent(`toggled:${id}:${open}`);
          const next = open ? [...$.model.expandedIds, id] : $.model.expandedIds.filter((entry) => entry !== id);

          return $.evolve({ expandedIds: next });
        },
        Delete: ($, { id }) => {
          onEvent(`delete:${id}`);

          return $.model;
        },
      },
      view: (h, model) =>
        TopicSortableList(h, {
          competition: competitionFixture,
          topics,
          classes: [],
          order: model.order,
          expandedIds: model.expandedIds,
          now: new Date("2026-01-01T00:00:00.000Z"),
          opened: false,
          canWrite: true,
          reorderable: true,
          onReorder: (from, to) => HarnessMessage.Reordered({ from, to }),
          onToggle: (id, open) => HarnessMessage.Toggled({ id, open }),
          onRequestDelete: (id, name) => HarnessMessage.Delete({ id, name }),
        }),
    });
  };

  const mountHarness = (onEvent: (event: string) => void) =>
    Effect.gen(function* () {
      const dom = installDom();

      cleanupDom = dom.cleanup;

      const Harness = makeHarness(onEvent);
      const rendered = yield* HtmlServer.renderToHtml(Harness, {});
      const container = document.createElement("div");

      container.innerHTML = rendered.html;
      document.body.appendChild(container);
      yield* HtmlHydrate.hydrateEffect(Harness, {}, container, rendered.state);
      yield* Effect.sleep("20 millis");

      const items = Array.from(container.querySelectorAll("[data-sortable-item]"));

      const rects = [
        { left: 20, top: 100, right: 520, bottom: 164, width: 500, height: 64, x: 20, y: 100, toJSON: () => ({}) },
        { left: 20, top: 176, right: 520, bottom: 240, width: 500, height: 64, x: 20, y: 176, toJSON: () => ({}) },
      ];

      items.forEach((el, index) => {
        const rect = rects[index];

        if (rect) {
          el.getBoundingClientRect = () => rect;
        }
      });

      return { container };
    });

  it("drags past the bottom of the last item, shifts siblings, updates badges, and commits on drop", async () => {
    const events: Array<string> = [];

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const { container } = yield* mountHarness((event) => events.push(event));
          const handle = container.querySelector("[data-sortable-handle]");
          const items = Array.from(container.querySelectorAll("[data-sortable-item]"));

          expect(handle).not.toBeNull();
          expect(items.length).toBe(2);

          // Drag item 0 way below item 1 (y=320 is 80px past the bottom of the list).
          dispatchPointer(handle!, "pointerdown", { clientX: 40, clientY: 130, buttons: 1 });
          dispatchPointer(document, "pointermove", { clientX: 40, clientY: 320, buttons: 1 });
          yield* Effect.sleep("20 millis");

          // Sibling shifted up by -(64 + 12) = -76px, and live position badges swapped.
          const second = items[1];

          expect(second instanceof HTMLElement && second.style.transform).toBe("translate3d(0px, -76px, 0)");

          const badgesDuringDrag = Array.from(container.querySelectorAll("[data-position]")).map(
            (el) => el.textContent,
          );

          expect(badgesDuringDrag).toEqual(["02", "01"]);

          // Release outside the bottom of the list — must commit rather than cancel.
          dispatchPointer(document, "pointerup", { clientX: 40, clientY: 320, buttons: 0 });
          yield* Effect.sleep("30 millis");

          expect(events).toEqual(["reordered:0->1"]);

          const namesAfter = Array.from(container.querySelectorAll("[data-sortable-item]")).map((el) =>
            el.getAttribute("data-sortable-item"),
          );

          expect(namesAfter).toEqual(["t2", "t1"]);
        }),
      ).pipe(Effect.provide(testServicesLayer)),
    );
  });

  it("supports dragging from the card header without toggling the collapsible, while clicks still toggle", async () => {
    const events: Array<string> = [];

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const { container } = yield* mountHarness((event) => events.push(event));
          const trigger = container.querySelector("[data-slot='collapsible-trigger']");

          expect(trigger).not.toBeNull();

          // Dragging the header bar with mouse reorders and suppresses the click.
          dispatchPointer(trigger!, "pointerdown", { clientX: 200, clientY: 130, buttons: 1 });
          dispatchPointer(document, "pointermove", { clientX: 200, clientY: 220, buttons: 1 });
          dispatchPointer(document, "pointerup", { clientX: 200, clientY: 220, buttons: 0 });
          trigger!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          yield* Effect.sleep("30 millis");

          expect(events).toEqual(["reordered:0->1"]);

          // A plain click on the header without dragging still toggles the collapsible.
          const currentTrigger = container.querySelector("[data-slot='collapsible-trigger']");

          currentTrigger!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          yield* Effect.sleep("20 millis");

          expect(events).toEqual(["reordered:0->1", "toggled:t2:true"]);
        }),
      ).pipe(Effect.provide(testServicesLayer)),
    );
  });

  it("cancels a drag on Escape without emitting a reorder", async () => {
    const events: Array<string> = [];

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const { container } = yield* mountHarness((event) => events.push(event));
          const handle = container.querySelector("[data-sortable-handle]");

          dispatchPointer(handle!, "pointerdown", { clientX: 40, clientY: 130, buttons: 1 });
          dispatchPointer(document, "pointermove", { clientX: 40, clientY: 220, buttons: 1 });
          yield* Effect.sleep("20 millis");

          document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
          dispatchPointer(document, "pointerup", { clientX: 40, clientY: 220, buttons: 0 });
          yield* Effect.sleep("30 millis");

          expect(events).toEqual([]);
        }),
      ).pipe(Effect.provide(testServicesLayer)),
    );
  });

  it("supports keyboard reordering with live visual order and status announcements", async () => {
    const events: Array<string> = [];

    await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const { container } = yield* mountHarness((event) => events.push(event));
          const handle = container.querySelector("[data-sortable-handle]");
          const status = container.querySelector("[role='status']");

          expect(handle).not.toBeNull();
          expect(status).not.toBeNull();

          // Pick up first topic via handle click.
          handle!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          yield* Effect.sleep("20 millis");

          expect(handle!.getAttribute("aria-pressed")).toBe("true");
          expect(status!.textContent).toContain("Toto picked up at 1 of 2");

          // Move down with ArrowDown -> visually reorders immediately.
          handle!.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }));
          yield* Effect.sleep("20 millis");

          expect(status!.textContent).toContain("Toto moved to 2 of 2");

          const visualOrder = Array.from(container.querySelectorAll("[data-sortable-item]")).map((el) =>
            el.getAttribute("data-sortable-item"),
          );

          expect(visualOrder).toEqual(["t2", "t1"]);

          // Drop by activating handle again.
          handle!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          yield* Effect.sleep("20 millis");

          expect(events).toEqual(["reordered:0->1"]);
          expect(status!.textContent).toContain("Toto dropped at 2 of 2");
        }),
      ).pipe(Effect.provide(testServicesLayer)),
    );
  });
});
