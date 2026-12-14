import * as Atom from "effect/reactivity/Atom";
import * as Schema from "effect/Schema";
import * as UiAtom from "effect/ui/UiAtom";

export const nowAtom = Atom.make<number>(Date.now()).pipe(Atom.keepAlive);

export const NowShared = UiAtom.share(nowAtom, {
  name: "Now",
  schema: Schema.Number,
});

export const isDesktopAtom = Atom.make<boolean>(true).pipe(Atom.keepAlive);

export const IsDesktopShared = UiAtom.share(isDesktopAtom, {
  name: "IsDesktop",
  schema: Schema.Boolean,
});
