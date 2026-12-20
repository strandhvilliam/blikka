import * as Context from "effect/Context";
import type * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import type { RenderContactSheetRequest, RenderContactSheetResponse } from "./schemas.ts";

export class ContactSheetRenderError extends Schema.TaggedError<ContactSheetRenderError>()("ContactSheetRenderError", {
  message: Schema.String,
}) {}

export class ContactSheetRenderer extends Context.Service<
  ContactSheetRenderer,
  {
    readonly render: (
      request: RenderContactSheetRequest,
    ) => Effect.Effect<RenderContactSheetResponse, ContactSheetRenderError>;
  }
>()("blikka/contactSheets/ContactSheetRenderer") {
  static readonly fake = (
    render: (request: RenderContactSheetRequest) => Effect.Effect<RenderContactSheetResponse, ContactSheetRenderError>,
  ) => Layer.succeed(ContactSheetRenderer, ContactSheetRenderer.of({ render }));
}
