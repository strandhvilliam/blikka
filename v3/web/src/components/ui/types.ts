import type * as View from "effect/ui/View";

export type UiChild<M, R = never> = View.Input<M, R>;

export type UiChildren<M, R = never> = UiChild<M, R> | ReadonlyArray<UiChild<M, R>>;

export const toChildren = <M, R = never>(children: UiChildren<M, R>): ReadonlyArray<UiChild<M, R>> =>
  // SAFETY: ReadonlyArray is an Array at runtime; narrowing distinguishes single child from child array.
  Array.isArray(children) ? (children as ReadonlyArray<UiChild<M, R>>) : [children as UiChild<M, R>];

export const ariaBool = (value: boolean): "true" | "false" => (value ? "true" : "false");
