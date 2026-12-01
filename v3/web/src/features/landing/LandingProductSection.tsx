import { IconCheck, IconStar, IconStarFilled } from "@tabler/icons-react";
import { useState } from "react";
import sampleArches from "@/assets/landing/sample-arches.jpg";
import sampleFacade from "@/assets/landing/sample-facade.jpg";
import sampleStreet from "@/assets/landing/sample-street.jpg";
import sampleTram from "@/assets/landing/sample-tram.jpg";
import { BlikkaMark } from "@/components/Wordmark.tsx";
import { m } from "@/paraglide/messages.js";

function OrganizerTableFragment({ handedIn }: { handedIn: boolean }) {
  const activeCount = handedIn ? 190 : 189;
  const activePct = Math.round((activeCount / 342) * 100);

  const rows = [
    { num: "01", name: m.landing_mock_topic_1(), time: "06:00", count: 341, pct: 99, state: "closed" as const },
    { num: "02", name: m.landing_mock_topic_2(), time: "07:00", count: 338, pct: 98, state: "closed" as const },
    { num: "03", name: m.landing_mock_topic_3(), time: "08:00", count: 335, pct: 97, state: "closed" as const },
    {
      num: "04",
      name: m.landing_mock_topic_4(),
      time: "09:00",
      count: activeCount,
      pct: activePct,
      state: "open" as const,
    },
    { num: "05", name: m.landing_mock_topic_5(), time: "10:00", count: 0, pct: 0, state: "upcoming" as const },
    { num: "06", name: m.landing_mock_topic_6(), time: "11:00", count: 0, pct: 0, state: "upcoming" as const },
    { num: "07", name: m.landing_mock_topic_7(), time: "12:00", count: 0, pct: 0, state: "upcoming" as const },
    { num: "08", name: m.landing_mock_topic_8(), time: "13:00", count: 0, pct: 0, state: "upcoming" as const },
    { num: "09", name: m.landing_mock_topic_9(), time: "14:00", count: 0, pct: 0, state: "upcoming" as const },
    { num: "10", name: m.landing_mock_topic_10(), time: "15:00", count: 0, pct: 0, state: "upcoming" as const },
  ];

  return (
    <div className="relative min-h-[400px] w-full flex-1">
      <div className="absolute inset-0 flex flex-col overflow-hidden rounded-t-xl border border-b-0 border-border bg-background [mask-image:linear-gradient(to_bottom,black_62%,transparent_100%)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium tracking-[-0.01em] text-foreground">Stockholm Fotomaraton</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-leaf-ink">
              <span aria-hidden className="size-1.5 rounded-full bg-leaf" />
              {m.landing_mock_live()}
            </span>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
            {m.landing_mock_participants()}
          </span>
        </div>

        <div className="divide-y divide-border">
          {rows.map((row) => (
            <div
              key={row.num}
              className={`grid grid-cols-[2rem_1fr_auto] items-center gap-4 px-5 py-4 sm:grid-cols-[2rem_1.2fr_6.5rem_5.5rem] ${
                row.state === "open" ? "bg-card" : ""
              }`}
            >
              <span className="font-mono text-xs text-muted-foreground tabular-nums">{row.num}</span>

              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`truncate text-sm font-medium ${
                    row.state === "upcoming" ? "text-muted-foreground" : "text-foreground"
                  }`}
                >
                  {row.name}
                </span>
                {row.state === "open" ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[10px] tracking-[0.06em] text-safelight-ink uppercase">
                    <span aria-hidden className="size-1.5 rounded-full bg-safelight" />
                    {m.landing_mock_open()}
                  </span>
                ) : null}
              </div>

              <div className="hidden items-center sm:flex">
                <div className="h-[3px] w-full overflow-hidden rounded-full bg-border">
                  <div
                    className={`h-full rounded-full transition-[width] duration-200 ease-(--ease-snappy) ${
                      row.state === "open" ? "bg-safelight" : "bg-foreground/70"
                    }`}
                    style={{ width: `${row.pct}%` }}
                  />
                </div>
              </div>

              <span className="text-right font-mono text-xs text-muted-foreground tabular-nums">
                {row.state === "upcoming" ? (
                  row.time
                ) : (
                  <>
                    <span className={row.state === "open" ? "font-medium text-foreground" : ""}>{row.count}</span>
                    <span>/342</span>
                  </>
                )}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function StreetPhoneFragment({ handedIn, onToggle }: { handedIn: boolean; onToggle: () => void }) {
  return (
    <div className="mx-auto w-full max-w-[308px] overflow-hidden rounded-t-[40px] border-[6px] border-b-0 border-[#1d1d1b] bg-muted shadow-[0_24px_60px_-24px_rgb(0_0_0/0.35),0_0_0_1px_rgb(0_0_0/0.08)] dark:border-[#2e2d29] dark:shadow-[0_24px_60px_-24px_rgb(0_0_0/0.75),0_0_0_1px_rgb(255_255_255/0.08)]">
      <div className="flex items-center justify-between bg-background px-5 pt-3 pb-2">
        <span className="font-mono text-[10px] font-semibold text-foreground tabular-nums">09:14</span>
        <span aria-hidden className="h-4 w-16 rounded-full bg-[#151515]" />
        <div aria-hidden className="flex items-center gap-1.5 text-foreground">
          <span className="inline-flex items-end gap-[1.5px]">
            <span className="h-1 w-[2px] rounded-full bg-current" />
            <span className="h-1.5 w-[2px] rounded-full bg-current" />
            <span className="h-2 w-[2px] rounded-full bg-current" />
            <span className="h-2.5 w-[2px] rounded-full bg-current" />
          </span>
          <span className="inline-flex h-2.5 w-4.5 items-center rounded-[3px] border border-current p-[1.5px]">
            <span className="h-full w-3 rounded-[1px] bg-current" />
          </span>
        </div>
      </div>

      <div className="border-b border-border bg-background px-3.5 pb-2.5">
        <div className="flex items-center justify-center rounded-lg bg-muted/80 py-1 font-mono text-[10px] text-muted-foreground">
          blikka.app/e/stockholm
        </div>
      </div>

      <div className="flex flex-col gap-3 px-3.5 pt-3 pb-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-foreground">
            <BlikkaMark className="h-3" />
            <span className="text-[11px] font-medium tracking-[-0.01em]">Stockholm Fotomaraton</span>
          </div>
          <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground tabular-nums">
            #042
          </span>
        </div>

        <div className="flex flex-col gap-0.5 px-0.5">
          <div className="flex items-center justify-between font-mono text-[9.5px] tracking-[0.1em] text-muted-foreground uppercase">
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-1.5 rounded-full bg-safelight" />
              {m.landing_mock_topic_tag()}
            </span>
            <span className="tabular-nums">{m.landing_mock_left()}</span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[20px] leading-tight font-semibold tracking-[-0.025em] text-foreground">
              {m.landing_mock_topic_4()}
            </span>
            <span className="font-mono text-[19px] leading-none tracking-tight text-foreground tabular-nums">
              04<span className="text-muted-foreground">/24</span>
            </span>
          </div>
        </div>

        <div className="relative aspect-[5/4] w-full overflow-hidden rounded-2xl bg-[#181715] shadow-[0_1px_2px_rgb(0_0_0/0.06),0_10px_24px_-12px_rgb(0_0_0/0.14)] ring-1 ring-foreground/[0.07]">
          <img
            src={sampleTram}
            width={900}
            height={1350}
            alt={m.landing_mock_topic_4()}
            className="size-full object-cover object-center"
          />
          <div className="absolute inset-x-2.5 bottom-2.5 flex items-center justify-between">
            <span className="rounded-full bg-black/65 px-2 py-0.5 font-mono text-[9px] text-white/95 tabular-nums backdrop-blur-md">
              f/8 · 1/500 · ISO 200
            </span>
            {handedIn ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 font-mono text-[9px] text-white backdrop-blur-md">
                <IconCheck aria-hidden size={10} />
                {m.landing_mock_uploaded()}
              </span>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          onClick={onToggle}
          className={`flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-[background-color,border-color,color,transform,filter] duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.97] ${
            handedIn
              ? "border border-border bg-card text-foreground"
              : "bg-gradient-to-b from-[#cc4029] to-[#b92f1e] text-white shadow-[inset_0_0_1px_1px_rgb(255_255_255/0.14),0_1px_2px_rgb(110_20_0/0.16)] [@media(hover:hover)_and_(pointer:fine)]:hover:brightness-105"
          }`}
        >
          {handedIn ? (
            <>
              <IconCheck aria-hidden size={14} className="text-leaf-ink" />
              {m.landing_mock_uploaded()}
            </>
          ) : (
            m.landing_mock_upload()
          )}
        </button>
      </div>
    </div>
  );
}

function LightJudgingFragment() {
  const [ratings, setRatings] = useState<readonly number[]>([5, 4, 4]);

  const entries = [
    { id: "018", src: sampleStreet, width: 900, height: 1350 },
    { id: "042", src: sampleArches, width: 900, height: 1928 },
    { id: "109", src: sampleFacade, width: 900, height: 1350 },
  ];

  return (
    <div className="w-full overflow-hidden rounded-xl border border-border bg-background">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4 font-mono text-[11px]">
        <span className="tracking-[0.06em] text-foreground uppercase">{m.landing_mock_round()}</span>
        <span className="text-muted-foreground">{m.landing_mock_blind()}</span>
      </div>

      <div className="grid grid-cols-1 gap-5 p-5 sm:grid-cols-3">
        {entries.map((entry, entryIndex) => {
          const score = ratings[entryIndex] ?? 0;

          return (
            <div key={entry.id} className="flex flex-col gap-2.5">
              <div className="aspect-[4/3] w-full overflow-hidden rounded-lg border border-border/60 bg-muted">
                <img
                  src={entry.src}
                  width={entry.width}
                  height={entry.height}
                  alt={`${m.landing_mock_entry()} ${entry.id}`}
                  className="size-full object-cover"
                />
              </div>

              <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                <span className="text-muted-foreground">
                  {m.landing_mock_entry()} {entry.id}
                </span>

                <div className="-me-1 flex items-center">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${m.landing_mock_entry()} ${entry.id}: ${star}`}
                      aria-pressed={star === score}
                      onClick={() => {
                        setRatings((prev) => prev.map((value, idx) => (idx === entryIndex ? star : value)));
                      }}
                      className="cursor-pointer rounded-sm p-1 text-golden-hour transition-transform duration-150 ease-(--ease-snappy) focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring active:scale-90 [@media(hover:hover)_and_(pointer:fine)]:hover:scale-110"
                    >
                      {star <= score ? (
                        <IconStarFilled aria-hidden size={13} />
                      ) : (
                        <IconStar aria-hidden size={13} className="text-muted-foreground/45" />
                      )}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function LandingProductSection() {
  const [handedIn, setHandedIn] = useState(false);

  return (
    <section id="how-it-works" className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="px-6 py-14 sm:px-10 lg:px-16 lg:py-20 xl:px-24">
        <h2 className="max-w-[20ch] text-[clamp(1.85rem,3.2vw,2.85rem)] leading-[1.06] font-normal tracking-[-0.032em] text-balance text-foreground">
          {m.landing_product_title()}
        </h2>
        <p className="mt-5 max-w-[48ch] text-base leading-relaxed text-muted-foreground sm:text-[17px]">
          {m.landing_product_body()}
        </p>
      </div>

      <div className="grid grid-cols-1 divide-y divide-border border-t border-border lg:grid-cols-[1.24fr_0.76fr] lg:divide-x lg:divide-y-0">
        <div className="flex flex-col gap-10 px-6 pt-12 sm:px-10 lg:px-16 lg:pt-14 xl:ps-24 xl:pe-16">
          <p className="min-h-[2.75rem] max-w-[38ch] text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {m.landing_product_desk_caption()}
          </p>
          <OrganizerTableFragment handedIn={handedIn} />
        </div>

        <div className="flex flex-col gap-10 bg-muted/30 px-6 pt-12 sm:px-10 lg:px-10 lg:pt-14">
          <p className="min-h-[2.75rem] max-w-[32ch] text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {m.landing_product_street_caption()}
          </p>
          <StreetPhoneFragment
            handedIn={handedIn}
            onToggle={() => {
              setHandedIn((prev) => !prev);
            }}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-12 border-t border-border bg-background/55 px-6 py-16 sm:px-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:px-16 lg:py-24 xl:px-24">
        <div className="max-w-md">
          <h3 className="text-[clamp(1.5rem,2.6vw,2.25rem)] leading-[1.1] font-normal tracking-[-0.028em] text-balance text-foreground">
            {m.landing_product_judge_title()}
          </h3>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">{m.landing_product_judge_body()}</p>
        </div>

        <LightJudgingFragment />
      </div>
    </section>
  );
}
