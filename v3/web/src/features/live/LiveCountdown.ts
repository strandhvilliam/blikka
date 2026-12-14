import * as Effect from "effect/Effect";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import type * as Html from "effect/ui/html/Html";
import * as Subscription from "effect/ui/Subscription";
import { toChildren, type UiChildren } from "@/components/ui/types.ts";

const HOUR_MS = 60 * 60 * 1000;

// setTimeout fires at once for a wait longer than this.
const LONGEST_TIMEOUT_MS = 2 ** 31 - 1;

// Returns ms left once under an hour, or null before.
export const countdownLeft = (at: string, nowMs: number): number | null => {
  const left = Date.parse(at) - nowMs;

  return left > HOUR_MS ? null : left;
};

// Subscribes to tick once per second while `at` is within an hour, and notifies `onDue` when `at` arrives.
export const countdownSubscription = <TickMsg, DueMsg>(
  name: string,
  at: string,
  handlers: {
    readonly onTick: (nowMs: number) => TickMsg;
    readonly onDue: () => DueMsg;
  },
): Subscription.Subscription<TickMsg | DueMsg> =>
  Subscription.make(name, at, (targetIso) =>
    Stream.callback<TickMsg | DueMsg>((queue) =>
      Effect.gen(function* () {
        const targetMs = Date.parse(targetIso);

        if (Number.isNaN(targetMs)) {
          return;
        }

        let tickTimer: number | null = null;
        let dueTimer: number | null = null;

        const scheduleTick = () => {
          const left = targetMs - Date.now();

          if (left <= 0) {
            return;
          }

          const delay = left > HOUR_MS ? Math.min(left - HOUR_MS, LONGEST_TIMEOUT_MS) : 1000;

          tickTimer = window.setTimeout(() => {
            tickTimer = null;
            Queue.offerUnsafe(queue, handlers.onTick(Date.now()));
            scheduleTick();
          }, delay);
        };

        const scheduleDue = () => {
          const left = targetMs - Date.now();

          if (left <= 0) {
            return;
          }

          const delay = Math.min(left, LONGEST_TIMEOUT_MS);

          dueTimer = window.setTimeout(() => {
            dueTimer = null;

            if (targetMs - Date.now() > 0) {
              scheduleDue();
            } else {
              Queue.offerUnsafe(queue, handlers.onTick(Date.now()));
              Queue.offerUnsafe(queue, handlers.onDue());
            }
          }, delay);
        };

        scheduleTick();
        scheduleDue();

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (tickTimer !== null) {
              window.clearTimeout(tickTimer);
            }

            if (dueTimer !== null) {
              window.clearTimeout(dueTimer);
            }
          }),
        );
      }),
    ),
  );

// Fires `onDue` once when `at` arrives in the future.
export const refetchAtSubscription = <Msg>(
  name: string,
  at: string,
  onDue: () => Msg,
): Subscription.Subscription<Msg> =>
  Subscription.make(name, at, (targetIso) =>
    Stream.callback<Msg>((queue) =>
      Effect.gen(function* () {
        const targetMs = Date.parse(targetIso);

        if (Number.isNaN(targetMs)) {
          return;
        }

        let timer: number | null = null;

        const schedule = () => {
          const left = targetMs - Date.now();

          if (left <= 0) {
            return;
          }

          timer = window.setTimeout(
            () => {
              timer = null;

              if (targetMs - Date.now() > 0) {
                schedule();
              } else {
                Queue.offerUnsafe(queue, onDue());
              }
            },
            Math.min(left, LONGEST_TIMEOUT_MS),
          );
        };

        schedule();

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (timer !== null) {
              window.clearTimeout(timer);
            }
          }),
        );
      }),
    ),
  );

export const Time = <M>(
  h: Html.H<M>,
  opts: {
    readonly at: string;
    readonly class?: string | undefined;
    readonly children: UiChildren<M>;
  },
) =>
  h.time
    .attr("datetime", opts.at)
    .class(`font-mono tabular-nums ${opts.class ?? ""}`)
    .children(...toChildren(opts.children));

export const Big = <M>(h: Html.H<M>, children: UiChildren<M>) =>
  h.span
    .class("font-mono text-[3rem] leading-none font-semibold tracking-tighter tabular-nums")
    .children(...toChildren(children));
