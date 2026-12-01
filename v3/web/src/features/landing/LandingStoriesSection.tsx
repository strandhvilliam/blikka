import { IconArrowRight } from "@tabler/icons-react";
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { useState } from "react";
import eventByCamera from "@/assets/landing/event-bycamera.jpg";
import eventFotomaraton from "@/assets/landing/event-fotomaraton.jpg";
import eventFujikina from "@/assets/landing/event-fujikina.jpg";
import { m } from "@/paraglide/messages.js";

type StoryKey = "fotomaraton" | "bycamera" | "fujikina";

const storyOrder: readonly StoryKey[] = ["fotomaraton", "bycamera", "fujikina"];

const isStoryKey = (value: string | null): value is StoryKey =>
  value === "fotomaraton" || value === "bycamera" || value === "fujikina";

export function LandingStoriesSection() {
  const [selected, setSelected] = useState<StoryKey>("fotomaraton");

  const stories: Record<
    StoryKey,
    {
      readonly tab: string;
      readonly quote: string;
      readonly body: string;
      readonly byline: string;
      readonly src: string;
      readonly width: number;
      readonly height: number;
    }
  > = {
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

  const advance = () => {
    const nextIndex = (storyOrder.indexOf(selected) + 1) % storyOrder.length;
    const next = storyOrder[nextIndex];

    if (next) {
      setSelected(next);
    }
  };

  return (
    <section id="stories" className="px-6 py-24 sm:px-10 lg:px-16 lg:py-32 xl:px-24">
      <div className="mx-auto max-w-6xl">
        <Tabs
          value={selected}
          onValueChange={(next) => {
            if (isStoryKey(next)) {
              setSelected(next);
            }
          }}
        >
          <div className="flex flex-col justify-between gap-6 border-b border-border pb-9 lg:flex-row lg:items-end">
            <h2 className="max-w-[24ch] text-[clamp(1.65rem,2.8vw,2.45rem)] leading-[1.1] font-normal tracking-[-0.03em] text-balance text-foreground lg:min-h-[5.5rem]">
              {stories[selected].quote}
            </h2>

            <TabsList
              aria-label={m.landing_stories_label()}
              className="flex shrink-0 flex-wrap items-center gap-2 border-0 sm:flex-nowrap sm:gap-1.5 sm:rounded-full sm:bg-muted sm:p-1"
            >
              {storyOrder.map((key, index) => (
                <TabsTab
                  key={key}
                  value={key}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-transparent bg-muted px-3.5 py-2 text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-selected:border-border data-selected:bg-card data-selected:text-foreground data-selected:shadow-xs sm:border-transparent sm:bg-transparent sm:px-4"
                >
                  <span className="font-mono text-[10px] opacity-65 tabular-nums">0{index + 1}</span>
                  <span>{stories[key].tab}</span>
                </TabsTab>
              ))}
            </TabsList>
          </div>

          <div className="mt-10 grid">
            {storyOrder.map((key) => {
              const story = stories[key];

              return (
                <TabsPanel key={key} value={key} data-landing-story-panel className="col-start-1 row-start-1">
                  <div className="overflow-hidden rounded-xl border border-border/70 bg-muted">
                    <div className="aspect-[16/9] max-h-[480px] w-full overflow-hidden">
                      <img
                        src={story.src}
                        width={story.width}
                        height={story.height}
                        alt={story.tab}
                        className="size-full object-cover object-center"
                      />
                    </div>
                  </div>

                  <div className="mt-8 flex min-h-[6.5rem] flex-col justify-between gap-6 sm:flex-row sm:items-end">
                    <div className="max-w-2xl">
                      <p className="text-base leading-relaxed text-foreground sm:text-[17px]">{story.body}</p>
                      <p className="mt-3 font-mono text-[11px] text-muted-foreground tabular-nums">{story.byline}</p>
                    </div>

                    <button
                      type="button"
                      onClick={advance}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-sm py-1 font-mono text-[11px] tracking-[0.08em] text-muted-foreground uppercase transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {m.landing_stories_next()}
                      <IconArrowRight aria-hidden size={13} />
                    </button>
                  </div>
                </TabsPanel>
              );
            })}
          </div>
        </Tabs>
      </div>
    </section>
  );
}
