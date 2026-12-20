import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as Command from "effect/ui/Command";
import { Toaster } from "effect/ui/kit";

let toastSeq = 0;

export class PostToast extends Command.Service<PostToast>()("ui/PostToast", {
  args: {
    title: Schema.String,
    description: Schema.UndefinedOr(Schema.String),
    type: Schema.UndefinedOr(Schema.Literals(["success", "error", "info", "loading"])),
    id: Schema.UndefinedOr(Schema.String),
  },
  success: Schema.Void,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const toaster = yield* Toaster;

      return ({ title, description, type, id }) => {
        const toastId = id ?? `toast-${++toastSeq}`;
        const isError = type === "error";

        if (isError && description !== undefined) {
          return toaster.add({ id: toastId, title, description, type, priority: "high", timeout: 6000 });
        }

        if (isError) {
          return toaster.add({ id: toastId, title, type, priority: "high", timeout: 6000 });
        }

        if (description !== undefined && type !== undefined) {
          return toaster.add({ id: toastId, title, description, type });
        }

        if (description !== undefined) {
          return toaster.add({ id: toastId, title, description });
        }

        if (type !== undefined) {
          return toaster.add({ id: toastId, title, type });
        }

        return toaster.add({ id: toastId, title });
      };
    }),
  );
}

export class CopyText extends Command.Service<CopyText>()("ui/CopyText", {
  args: {
    text: Schema.String,
    toastTitle: Schema.UndefinedOr(Schema.String),
    errorTitle: Schema.UndefinedOr(Schema.String),
  },
  success: Schema.Boolean,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const toaster = yield* Toaster;

      return ({ text, toastTitle, errorTitle }) =>
        Effect.tryPromise({
          try: async () => {
            await navigator.clipboard.writeText(text);

            return true;
          },
          catch: () => false,
        }).pipe(
          Effect.orElseSucceed(() => false),
          Effect.tap((copied) => {
            if (copied && toastTitle) {
              return toaster.add({ id: `copy-${++toastSeq}`, title: toastTitle, type: "success" });
            }

            if (!copied && errorTitle) {
              return toaster.add({
                id: `copy-${++toastSeq}`,
                title: errorTitle,
                type: "error",
                priority: "high",
                timeout: 6000,
              });
            }

            return Effect.void;
          }),
        );
    }),
  );
}

export const toastInfo = (title: string, description?: string) =>
  PostToast.make({ title, description, type: "info", id: undefined }).pipe(Command.asNoop);

export const toastSuccess = (title: string, description?: string) =>
  PostToast.make({ title, description, type: "success", id: undefined }).pipe(Command.asNoop);

export const toastError = (title: string, description?: string) =>
  PostToast.make({ title, description, type: "error", id: undefined }).pipe(Command.asNoop);

export const copyWithToast = (text: string, toastTitle = "Copied to clipboard", errorTitle = "Could not copy") =>
  CopyText.make({ text, toastTitle, errorTitle }).pipe(Command.asNoop);

export const UiCommandsLayer = Layer.mergeAll(PostToast.layer, CopyText.layer);
