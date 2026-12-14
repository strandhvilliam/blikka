import * as Schema from "effect/Schema";
import * as Html from "effect/ui/html/Html";
import * as UiSchema from "effect/ui/UiSchema";
import sampleArches from "@/assets/landing/sample-arches.jpg";
import sampleFacade from "@/assets/landing/sample-facade.jpg";
import sampleStreet from "@/assets/landing/sample-street.jpg";
import sampleTram from "@/assets/landing/sample-tram.jpg";
import { IconCheck, IconStar, IconStarFilled } from "@/components/icons.ts";
import { BlikkaMark } from "@/components/Wordmark.ts";
import { m } from "@/paraglide/messages.js";

type RowState = "closed" | "open" | "upcoming";

interface TopicRow {
  readonly num: string;
  readonly name: string;
  readonly time: string;
  readonly count: number;
  readonly pct: number;
  readonly state: RowState;
}

const OrganizerTableFragment = <M>(h: Html.H<M>, handedIn: boolean) => {
  const activeCount = handedIn ? 190 : 189;
  const activePct = Math.round((activeCount / 342) * 100);

  const rows: ReadonlyArray<TopicRow> = [
    { num: "01", name: m.landing_mock_topic_1(), time: "06:00", count: 341, pct: 99, state: "closed" },
    { num: "02", name: m.landing_mock_topic_2(), time: "07:00", count: 338, pct: 98, state: "closed" },
    { num: "03", name: m.landing_mock_topic_3(), time: "08:00", count: 335, pct: 97, state: "closed" },
    {
      num: "04",
      name: m.landing_mock_topic_4(),
      time: "09:00",
      count: activeCount,
      pct: activePct,
      state: "open",
    },
    { num: "05", name: m.landing_mock_topic_5(), time: "10:00", count: 0, pct: 0, state: "upcoming" },
    { num: "06", name: m.landing_mock_topic_6(), time: "11:00", count: 0, pct: 0, state: "upcoming" },
    { num: "07", name: m.landing_mock_topic_7(), time: "12:00", count: 0, pct: 0, state: "upcoming" },
    { num: "08", name: m.landing_mock_topic_8(), time: "13:00", count: 0, pct: 0, state: "upcoming" },
    { num: "09", name: m.landing_mock_topic_9(), time: "14:00", count: 0, pct: 0, state: "upcoming" },
    { num: "10", name: m.landing_mock_topic_10(), time: "15:00", count: 0, pct: 0, state: "upcoming" },
  ];

  return h.div.class("relative min-h-[400px] w-full flex-1").children(
    h.div
      .class(
        "absolute inset-0 flex flex-col overflow-hidden rounded-t-xl border border-b-0 border-border bg-background [mask-image:linear-gradient(to_bottom,black_62%,transparent_100%)]",
      )
      .children(
        h.div
          .class("flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4")
          .children(
            h.div
              .class("flex items-center gap-3")
              .children(
                h.span
                  .class("text-sm font-medium tracking-[-0.01em] text-foreground")
                  .children("Stockholm Fotomaraton"),
                h.span
                  .class("inline-flex items-center gap-1.5 font-mono text-[11px] text-leaf-ink")
                  .children(
                    h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-leaf"),
                    m.landing_mock_live(),
                  ),
              ),
            h.span
              .class("font-mono text-[11px] text-muted-foreground tabular-nums")
              .children(m.landing_mock_participants()),
          ),
        h.div.class("divide-y divide-border").children(
          ...rows.map((row) =>
            h.div
              .key(row.num)
              .class(
                `grid grid-cols-[2rem_1fr_auto] items-center gap-4 px-5 py-4 sm:grid-cols-[2rem_1.2fr_6.5rem_5.5rem] ${
                  row.state === "open" ? "bg-card" : ""
                }`,
              )
              .children(
                h.span.class("font-mono text-xs text-muted-foreground tabular-nums").children(row.num),
                h.div
                  .class("flex min-w-0 items-center gap-2.5")
                  .children(
                    h.span
                      .class(
                        `truncate text-sm font-medium ${
                          row.state === "upcoming" ? "text-muted-foreground" : "text-foreground"
                        }`,
                      )
                      .children(row.name),
                    row.state === "open"
                      ? h.span
                          .class(
                            "inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] tracking-[0.06em] text-safelight-ink uppercase",
                          )
                          .children(
                            h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-safelight"),
                            m.landing_mock_open(),
                          )
                      : null,
                  ),
                h.div
                  .class("hidden items-center sm:flex")
                  .children(
                    h.div
                      .class("h-[3px] w-full overflow-hidden rounded-full bg-border")
                      .children(
                        h.div
                          .class(
                            `h-full rounded-full transition-[width] duration-200 ease-(--ease-snappy) ${
                              row.state === "open" ? "bg-safelight" : "bg-foreground/70"
                            }`,
                          )
                          .style({ width: `${row.pct}%` }),
                      ),
                  ),
                h.span
                  .class("text-right font-mono text-xs text-muted-foreground tabular-nums")
                  .children(
                    ...(row.state === "upcoming"
                      ? [row.time]
                      : [
                          h.span
                            .class(row.state === "open" ? "font-medium text-foreground" : "")
                            .children(String(row.count)),
                          h.span("/342"),
                        ]),
                  ),
              ),
          ),
        ),
      ),
  );
};

const StreetPhoneFragment = <M>(h: Html.H<M>, handedIn: boolean, onToggle: M) =>
  h.div
    .class(
      "mx-auto w-full max-w-[308px] overflow-hidden rounded-t-[40px] border-[6px] border-b-0 border-[#1d1d1b] bg-muted shadow-[0_24px_60px_-24px_rgb(0_0_0/0.35),0_0_0_1px_rgb(0_0_0/0.08)] dark:border-[#2e2d29] dark:shadow-[0_24px_60px_-24px_rgb(0_0_0/0.75),0_0_0_1px_rgb(255_255_255/0.08)]",
    )
    .children(
      h.div.class("flex items-center justify-between bg-background px-5 pt-3 pb-2").children(
        h.span.class("font-mono text-[10px] font-semibold text-foreground tabular-nums").children("09:14"),
        h.span.attr("aria-hidden", "true").class("h-4 w-16 rounded-full bg-[#151515]"),
        h.div
          .attr("aria-hidden", "true")
          .class("flex items-center gap-1.5 text-foreground")
          .children(
            h.span
              .class("inline-flex items-end gap-[1.5px]")
              .children(
                h.span.class("h-1 w-[2px] rounded-full bg-current"),
                h.span.class("h-1.5 w-[2px] rounded-full bg-current"),
                h.span.class("h-2 w-[2px] rounded-full bg-current"),
                h.span.class("h-2.5 w-[2px] rounded-full bg-current"),
              ),
            h.span
              .class("inline-flex h-2.5 w-4.5 items-center rounded-[3px] border border-current p-[1.5px]")
              .children(h.span.class("h-full w-3 rounded-[1px] bg-current")),
          ),
      ),
      h.div
        .class("border-b border-border bg-background px-3.5 pb-2.5")
        .children(
          h.div
            .class(
              "flex items-center justify-center rounded-lg bg-muted/80 py-1 font-mono text-[10px] text-muted-foreground",
            )
            .children("blikka.app/e/stockholm"),
        ),
      h.div.class("flex flex-col gap-3 px-3.5 pt-3 pb-5").children(
        h.div
          .class("flex items-center justify-between")
          .children(
            h.div
              .class("flex items-center gap-1.5 text-foreground")
              .children(
                BlikkaMark(h, { class: "h-3" }),
                h.span.class("text-[11px] font-medium tracking-[-0.01em]").children("Stockholm Fotomaraton"),
              ),
            h.span
              .class(
                "rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground tabular-nums",
              )
              .children("#042"),
          ),
        h.div
          .class("flex flex-col gap-0.5 px-0.5")
          .children(
            h.div
              .class(
                "flex items-center justify-between font-mono text-[9.5px] tracking-[0.1em] text-muted-foreground uppercase",
              )
              .children(
                h.span
                  .class("inline-flex items-center gap-1.5")
                  .children(
                    h.span.attr("aria-hidden", "true").class("size-1.5 rounded-full bg-safelight"),
                    m.landing_mock_topic_tag(),
                  ),
                h.span.class("tabular-nums").children(m.landing_mock_left()),
              ),
            h.div
              .class("flex items-baseline justify-between gap-2")
              .children(
                h.span
                  .class("text-[20px] leading-tight font-semibold tracking-[-0.025em] text-foreground")
                  .children(m.landing_mock_topic_4()),
                h.span
                  .class("font-mono text-[19px] leading-none tracking-tight text-foreground tabular-nums")
                  .children("04", h.span.class("text-muted-foreground").children("/24")),
              ),
          ),
        h.div
          .class(
            "relative aspect-[5/4] w-full overflow-hidden rounded-2xl bg-[#181715] shadow-[0_1px_2px_rgb(0_0_0/0.06),0_10px_24px_-12px_rgb(0_0_0/0.14)] ring-1 ring-foreground/[0.07]",
          )
          .children(
            h.img
              .attrs({
                src: sampleTram,
                width: "900",
                height: "1350",
                alt: m.landing_mock_topic_4(),
              })
              .class("size-full object-cover object-center"),
            h.div
              .class("absolute inset-x-2.5 bottom-2.5 flex items-center justify-between")
              .children(
                h.span
                  .class(
                    "rounded-full bg-black/65 px-2 py-0.5 font-mono text-[9px] text-white/95 tabular-nums backdrop-blur-md",
                  )
                  .children("f/8 · 1/500 · ISO 200"),
                handedIn
                  ? h.span
                      .class(
                        "inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 font-mono text-[9px] text-white backdrop-blur-md",
                      )
                      .children(IconCheck(h, { size: 10 }), m.landing_mock_uploaded())
                  : null,
              ),
          ),
        h.button
          .attr("type", "button")
          .on("click", onToggle)
          .class(
            `flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-[background-color,border-color,color,transform,filter] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] ${
              handedIn
                ? "border border-border bg-card text-foreground"
                : "bg-gradient-to-b from-[#cc4029] to-[#b92f1e] text-white shadow-[inset_0_0_1px_1px_rgb(255_255_255/0.14),0_1px_2px_rgb(110_20_0/0.16)] [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-105"
            }`,
          )
          .children(
            ...(handedIn
              ? [IconCheck(h, { size: 14, class: "text-leaf-ink" }), m.landing_mock_uploaded()]
              : [m.landing_mock_upload()]),
          ),
      ),
    );

const judgingEntries = [
  { id: "018", src: sampleStreet, width: 900, height: 1350 },
  { id: "042", src: sampleArches, width: 900, height: 1928 },
  { id: "109", src: sampleFacade, width: 900, height: 1350 },
];

const stars = [1, 2, 3, 4, 5];

const LightJudgingFragment = <M>(
  h: Html.H<M>,
  ratings: ReadonlyArray<number>,
  onRate: (entryIndex: number, star: number) => M,
) =>
  h.div.class("w-full overflow-hidden rounded-xl border border-border bg-background").children(
    h.div
      .class("flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4 font-mono text-[11px]")
      .children(
        h.span.class("tracking-[0.06em] text-foreground uppercase").children(m.landing_mock_round()),
        h.span.class("text-muted-foreground").children(m.landing_mock_blind()),
      ),
    h.div.class("grid grid-cols-1 gap-5 p-5 sm:grid-cols-3").children(
      ...judgingEntries.map((entry, entryIndex) => {
        const score = ratings[entryIndex] ?? 0;

        return h.div
          .key(entry.id)
          .class("flex flex-col gap-2.5")
          .children(
            h.div.class("aspect-[4/3] w-full overflow-hidden rounded-lg border border-border/60 bg-muted").children(
              h.img
                .attrs({
                  src: entry.src,
                  width: String(entry.width),
                  height: String(entry.height),
                  alt: `${m.landing_mock_entry()} ${entry.id}`,
                })
                .class("size-full object-cover"),
            ),
            h.div.class("flex items-center justify-between font-mono text-[11px] tabular-nums").children(
              h.span.class("text-muted-foreground").children(`${m.landing_mock_entry()} ${entry.id}`),
              h.div.class("-me-1 flex items-center").children(
                ...stars.map((star) =>
                  h.button
                    .key(String(star))
                    .attr("type", "button")
                    .attr("aria-label", `${m.landing_mock_entry()} ${entry.id}: ${star}`)
                    .attr("aria-pressed", star === score ? "true" : "false")
                    .on("click", onRate(entryIndex, star))
                    .class(
                      "cursor-pointer rounded-sm p-1 text-golden-hour transition-transform duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring active:scale-90 [@media(hover:hover)_and_(pointer:fine)]:hover:scale-110",
                    )
                    .children(
                      star <= score
                        ? IconStarFilled(h, { size: 13 })
                        : IconStar(h, { size: 13, class: "text-muted-foreground/45" }),
                    ),
                ),
              ),
            ),
          );
      }),
    ),
  );

const ProductMessage = UiSchema.TaggedEnum({
  ToggledHandIn: {},
  RatedEntry: { entryIndex: Schema.Number, star: Schema.Number },
});

export const LandingProductSection = Html.component({
  name: "LandingProductSection",
  model: Schema.Struct({
    handedIn: Schema.Boolean,
    ratings: Schema.Array(Schema.Number),
  }),
  message: ProductMessage,
}).make({
  init: () => ({ handedIn: false, ratings: [5, 4, 4] }),
  update: {
    ToggledHandIn: ($) => $.evolve({ handedIn: !$.model.handedIn }),
    RatedEntry: ($, { entryIndex, star }) =>
      $.evolve({
        ratings: $.model.ratings.map((value, idx) => (idx === entryIndex ? star : value)),
      }),
  },
  view: (h, model) =>
    h.section
      .attr("id", "how-it-works")
      .class("overflow-hidden rounded-2xl border border-border bg-card")
      .children(
        h.div
          .class("px-6 py-14 sm:px-10 lg:px-16 lg:py-20 xl:px-24")
          .children(
            h.h2
              .class(
                "max-w-[20ch] text-[clamp(1.85rem,3.2vw,2.85rem)] leading-[1.06] font-normal tracking-[-0.032em] text-balance text-foreground",
              )
              .children(m.landing_product_title()),
            h.p
              .class("mt-5 max-w-[48ch] text-base leading-relaxed text-muted-foreground sm:text-[17px]")
              .children(m.landing_product_body()),
          ),
        h.div
          .class(
            "grid grid-cols-1 divide-y divide-border border-t border-border lg:grid-cols-[1.24fr_0.76fr] lg:divide-x lg:divide-y-0",
          )
          .children(
            h.div
              .class("flex flex-col gap-10 px-6 pt-12 sm:px-10 lg:px-16 lg:pt-14 xl:ps-24 xl:pe-16")
              .children(
                h.p
                  .class("min-h-[2.75rem] max-w-[38ch] text-sm leading-relaxed text-muted-foreground sm:text-[15px]")
                  .children(m.landing_product_desk_caption()),
                OrganizerTableFragment(h, model.handedIn),
              ),
            h.div
              .class("flex flex-col gap-10 bg-muted/30 px-6 pt-12 sm:px-10 lg:px-10 lg:pt-14")
              .children(
                h.p
                  .class("min-h-[2.75rem] max-w-[32ch] text-sm leading-relaxed text-muted-foreground sm:text-[15px]")
                  .children(m.landing_product_street_caption()),
                StreetPhoneFragment(h, model.handedIn, ProductMessage.ToggledHandIn()),
              ),
          ),
        h.div
          .class(
            "grid grid-cols-1 items-center gap-12 border-t border-border bg-background/55 px-6 py-16 sm:px-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:px-16 lg:py-24 xl:px-24",
          )
          .children(
            h.div
              .class("max-w-md")
              .children(
                h.h3
                  .class(
                    "text-[clamp(1.5rem,2.6vw,2.25rem)] leading-[1.1] font-normal tracking-[-0.028em] text-balance text-foreground",
                  )
                  .children(m.landing_product_judge_title()),
                h.p
                  .class("mt-5 text-base leading-relaxed text-muted-foreground")
                  .children(m.landing_product_judge_body()),
              ),
            LightJudgingFragment(h, model.ratings, (entryIndex, star) =>
              ProductMessage.RatedEntry({ entryIndex, star }),
            ),
          ),
      ),
});
