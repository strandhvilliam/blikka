import { IconArrowRight } from "@tabler/icons-react";
import { useState } from "react";
import eventByCamera from "@/assets/landing/event-bycamera.jpg";
import eventFotomaraton from "@/assets/landing/event-fotomaraton.jpg";
import eventFujikina from "@/assets/landing/event-fujikina.jpg";
import { m } from "@/paraglide/messages.js";

type StoryKey = "fotomaraton" | "bycamera" | "fujikina";

const storyOrder: readonly StoryKey[] = ["fotomaraton", "bycamera", "fujikina"];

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
    }
  > = {
    fotomaraton: {
      tab: m.landing_story_fotomaraton_tab(),
      quote: m.landing_story_fotomaraton_quote(),
      body: m.landing_story_fotomaraton_body(),
      byline: m.landing_story_fotomaraton_byline(),
      src: eventFotomaraton,
    },
    bycamera: {
      tab: m.landing_story_bycamera_tab(),
      quote: m.landing_story_bycamera_quote(),
      body: m.landing_story_bycamera_body(),
      byline: m.landing_story_bycamera_byline(),
      src: eventByCamera,
    },
    fujikina: {
      tab: m.landing_story_fujikina_tab(),
      quote: m.landing_story_fujikina_quote(),
      body: m.landing_story_fujikina_body(),
      byline: m.landing_story_fujikina_byline(),
      src: eventFujikina,
    },
  };

  const active = stories[selected];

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
        <div className="flex flex-col justify-between gap-6 border-b border-border pb-9 lg:flex-row lg:items-end">
          <h2 className="max-w-[24ch] text-[clamp(1.65rem,2.8vw,2.45rem)] leading-[1.1] font-normal tracking-[-0.03em] text-balance text-foreground lg:min-h-[5.5rem]">
            {active.quote}
          </h2>

          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-1.5 sm:rounded-full sm:bg-muted sm:p-1">
            {storyOrder.map((key, index) => {
              const item = stories[key];
              const isActive = key === selected;

              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setSelected(key);
                  }}
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium whitespace-nowrap transition-colors sm:border-transparent sm:px-4 ${
                    isActive
                      ? "border-border bg-card text-foreground shadow-xs"
                      : "border-transparent bg-muted text-muted-foreground hover:text-foreground sm:bg-transparent"
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-65 tabular-nums">0{index + 1}</span>
                  <span>{item.tab}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10 overflow-hidden rounded-xl border border-border/70 bg-muted">
          <div className="aspect-[16/9] max-h-[480px] w-full overflow-hidden">
            <img src={active.src} alt={active.tab} className="size-full object-cover object-center grayscale" />
          </div>
        </div>

        <div className="mt-8 flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <blockquote className="max-w-2xl">
            <p className="text-base leading-relaxed text-foreground sm:text-[17px]">{active.body}</p>
            <footer className="mt-3 font-mono text-[11px] text-muted-foreground tabular-nums">{active.byline}</footer>
          </blockquote>

          <button
            type="button"
            onClick={advance}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 font-mono text-[11px] tracking-[0.08em] text-muted-foreground uppercase transition-colors hover:text-foreground"
          >
            {m.landing_stories_next()}
            <IconArrowRight aria-hidden size={13} />
          </button>
        </div>
      </div>
    </section>
  );
}
