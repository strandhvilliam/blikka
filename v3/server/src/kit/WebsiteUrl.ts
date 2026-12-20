import * as Context from "effect/Context";

export const WebsiteUrl = Context.Reference<string>("blikka/kit/WebsiteUrl", {
  defaultValue: () => "https://blikka.test",
});
