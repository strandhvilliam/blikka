import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import { makeTabs } from "effect/ui/kit";
import * as UiSchema from "effect/ui/UiSchema";
import eventByCamera from "@/assets/landing/event-bycamera.jpg";
import eventFotomaraton from "@/assets/landing/event-fotomaraton.jpg";
import eventFujikina from "@/assets/landing/event-fujikina.jpg";
import { IconArrowRight } from "@/components/icons.ts";
import { m } from "@/paraglide/messages.js";

const StoryKeySchema = Schema.Literals(["fotomaraton", "bycamera", "fujikina"]);

type StoryKey = typeof StoryKeySchema.Type;

const storyOrder: ReadonlyArray<StoryKey> = StoryKeySchema.literals;
const storyTabs = storyOrder.map((value) => ({ value }));
const StoryTabs = makeTabs({ value: StoryKeySchema });

const StoriesMessage = UiSchema.TaggedEnum({
  SelectedStory: { story: StoryKeySchema },
  AdvancedStory: {},
});

interface StoryContent {
  readonly tab: string;
  readonly quote: string;
  readonly body: string;
  readonly byline: string;
  readonly src: string;
  readonly width: number;
  readonly height: number;
}

export const LandingStoriesSection = Html.component({
  name: "LandingStoriesSection",
  model: Schema.Struct({
    selected: StoryKeySchema,
  }),
  message: StoriesMessage,
}).make({
  init: () => ({ selected: "fotomaraton" }),
  update: {
    SelectedStory: ($, { story }) => $.evolve({ selected: story }),
    AdvancedStory: ($) => {
      const nextIndex = (storyOrder.indexOf($.model.selected) + 1) % storyOrder.length;
      const next = storyOrder[nextIndex];

      return next ? $.evolve({ selected: next }) : $.model;
    },
  },
  view: (h, model) => {
    const stories: Record<StoryKey, StoryContent> = {
      fotomaraton: {
        tab: m.landing_story_fotomaraton_tab(),
        quote: m.landing_story_fotomaraton_quote(),
        body: m.landing_story_fotomaraton_body(),
        byline: m.landing_story_fotomaraton_byline(),
        src: eventFotomaraton,
        width: 1100,
        height: 618,
      },
      bycamera: {
        tab: m.landing_story_bycamera_tab(),
        quote: m.landing_story_bycamera_quote(),
        body: m.landing_story_bycamera_body(),
        byline: m.landing_story_bycamera_byline(),
        src: eventByCamera,
        width: 1100,
        height: 733,
      },
      fujikina: {
        tab: m.landing_story_fujikina_tab(),
        quote: m.landing_story_fujikina_quote(),
        body: m.landing_story_fujikina_body(),
        byline: m.landing_story_fujikina_byline(),
        src: eventFujikina,
        width: 1100,
        height: 1100,
      },
    };

    return h.section
      .attr("id", "stories")
      .class("px-6 py-24 sm:px-10 lg:px-16 lg:py-32 xl:px-24")
      .children(
        h.div.class("mx-auto max-w-6xl").children(
          StoryTabs(h, {
            key: "landing-stories-tabs",
            props: { value: model.selected, tabs: storyTabs },
            onEmit: {
              Selected: ({ value }) => StoriesMessage.SelectedStory({ story: value }),
            },
            view: (tabs) =>
              tabs.root(h.div.attr("data-slot", "tabs")).children(
                h.div
                  .class("flex flex-col justify-between gap-6 border-b border-border pb-9 lg:flex-row lg:items-end")
                  .children(
                    h.h2
                      .class(
                        "max-w-[24ch] text-[clamp(1.65rem,2.8vw,2.45rem)] leading-[1.1] font-normal tracking-[-0.03em] text-balance text-foreground lg:min-h-[5.5rem]",
                      )
                      .children(stories[model.selected].quote),
                    tabs
                      .list(
                        h.div
                          .attr("data-slot", "tabs-list")
                          .attr("aria-label", m.landing_stories_label())
                          .class(
                            "flex shrink-0 flex-wrap items-center gap-2 border-0 sm:flex-nowrap sm:gap-1.5 sm:rounded-full sm:bg-muted sm:p-1",
                          ),
                      )
                      .children(
                        ...storyOrder.map((key, index) => {
                          let tab = tabs.tab({
                            element: h.button
                              .key(key)
                              .attr("data-slot", "tabs-tab")
                              .class(
                                "inline-flex cursor-pointer items-center gap-2 rounded-full border border-transparent bg-muted px-3.5 py-2 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-selected:border-border data-selected:bg-card data-selected:text-foreground data-selected:shadow-xs sm:border-transparent sm:bg-transparent sm:px-4",
                              ),
                            value: key,
                          });

                          if (key === model.selected) {
                            tab = tab.attr("data-selected", "");
                          }

                          return tab.children(
                            h.span.class("font-mono text-[10px] opacity-65 tabular-nums").children(`0${index + 1}`),
                            h.span(stories[key].tab),
                          );
                        }),
                      ),
                  ),
                h.div.class("mt-10 grid").children(
                  ...storyOrder.map((key) => {
                    const story = stories[key];

                    return tabs
                      .panel({
                        element: h.div
                          .key(key)
                          .attr("data-slot", "tabs-panel")
                          .attr("data-landing-story-panel", "")
                          .class("col-start-1 row-start-1"),
                        value: key,
                      })
                      ?.children(
                        h.div.class("overflow-hidden rounded-xl border border-border/70 bg-muted").children(
                          h.div.class("aspect-[16/9] max-h-[480px] w-full overflow-hidden").children(
                            h.img
                              .attrs({
                                src: story.src,
                                width: String(story.width),
                                height: String(story.height),
                                alt: story.tab,
                              })
                              .class("size-full object-cover object-center"),
                          ),
                        ),
                        h.div
                          .class("mt-8 flex min-h-[6.5rem] flex-col justify-between gap-6 sm:flex-row sm:items-end")
                          .children(
                            h.div
                              .class("max-w-2xl")
                              .children(
                                h.p
                                  .class("text-base leading-relaxed text-foreground sm:text-[17px]")
                                  .children(story.body),
                                h.p
                                  .class("mt-3 font-mono text-[11px] text-muted-foreground tabular-nums")
                                  .children(story.byline),
                              ),
                            h.button
                              .attr("type", "button")
                              .on("click", StoriesMessage.AdvancedStory())
                              .class(
                                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-sm py-1 font-mono text-[11px] tracking-[0.08em] text-muted-foreground uppercase transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                              )
                              .children(m.landing_stories_next(), IconArrowRight(h, { size: 13 })),
                          ),
                      );
                  }),
                ),
              ),
          }),
        ),
      );
  },
});
