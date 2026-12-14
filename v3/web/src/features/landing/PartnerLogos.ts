import type * as Html from "effect/ui/html/Html";
import stockholmFotomaratonLogo from "@/assets/landing/stockholm-fotomaraton.png";
import { m } from "@/paraglide/messages.js";

// Official Fujifilm corporate wordmark rendered in currentColor for light/dark monochrome parity.
const FujifilmWordmark = <M>(h: Html.H<M>, className = "h-[11px] w-auto") =>
  h.svg
    .class(className)
    .attrs({
      "aria-label": "Fujifilm",
      viewBox: "0 0 1028.9351 171.233",
      fill: "currentColor",
    })
    .children(
      h.g
        .attr("transform", "matrix(2.0661355,0,0,2.0661355,0,-4.1323115)")
        .children(
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,379.3486,2.01011)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 0,-14.77 c 0,-0.96 0.474,-1.453 1.44,-1.502 0.012,-0.001 4.867,-0.001 4.867,-0.001 l 0,-1.657 c 0,-0.185 -0.1,-0.315 -0.306,-0.315 l -7.879,0 c -2.434,0 -2.794,1.34 -2.794,2.557 l 0,14.684 c 0,0.693 0.264,1.021 1.083,1.003 L 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,339.47168,2.01011)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 0.001,-17.283 c 0,-0.769 -0.326,-0.962 -0.98,-0.962 l -3.697,0 0,17.291 c 0,0.57 0.218,0.953 1.047,0.953 L 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,0,13.05386)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 c 0,1.391 0.003,2.517 2.288,2.517 l 10.044,0 0,-1.756 c 0,-0.125 -0.059,-0.238 -0.234,-0.238 L 6.079,0.525 C 5.27,0.525 4.863,0.137 4.863,-0.679 l 0,-4.633 7.082,0 10e-4,-1.84 c 0,-0.163 -0.102,-0.249 -0.262,-0.249 l -6.821,0 0,-7.351 C 4.848,-15.461 4.494,-15.743 3.716,-15.729 L 0,-15.729 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,86.0146,2.00221)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 0,-13.907 c 0,-1.194 0.169,-2.031 1.007,-2.515 1.123,-0.65 3.025,-0.66 4.17,-0.018 0.783,0.437 1.082,1.139 1.082,2.529 l 0,12.984 C 6.259,-0.343 6.482,0 7.298,0 l 3.635,0 10e-4,-13.496 c 0,-3.135 -1.974,-4.421 -3.719,-4.898 -2.322,-0.633 -5.849,-0.643 -8.04,0.015 -2.618,0.788 -3.841,2.338 -3.844,4.882 l -0.002,12.56 C -4.671,-0.331 -4.453,0 -3.756,0 L 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,474.26296,2.01451)")
            .children(
              h.path.attr(
                "d",
                "M 0,0 C -0.922,0 -1.448,-0.43 -1.656,-1.253 L -4.633,-13.834 -4.714,-13.832 -7.789,0 -11.993,0 c -0.811,0 -1.066,-0.417 -1.066,-1.061 l 0,-17.183 1.776,0 c 0.286,0 0.404,0.142 0.404,0.433 l 0,14.407 0.281,0 3.801,-14.84 2.489,0 c 0.938,0 1.287,0.385 1.518,1.312 l 3.412,13.528 0.276,0 -0.001,-14.84 3.321,0.005 c 0.815,0 1.187,0.313 1.187,1.114 l 0,17.126 L 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,231.57952,45.55406)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 -4.674,0 0,-8.33 3.696,0 c 0.651,0 0.979,0.191 0.979,0.962 C 0.001,-7.368 0,-3.805 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,230.38322,29.92143)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 c 0.164,0.133 0.26,0.233 0.272,0.519 l 0,5.835 -3.629,0 c -0.817,0 -1.044,-0.399 -1.044,-0.967 l 0,-8.834 L 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,160.01264,75.79827)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 c 2.03,0.287 2.705,1.493 2.705,3.271 l 0,12.54 c 0,0.75 0.406,0.993 0.93,0.993 l 3.744,0 0,-11.857 C 7.379,2.031 6.765,0.558 5.038,-0.685 4.139,-1.33 2.567,-2.066 -0.839,-2.066 c -1.95,0 -2.817,0.11 -2.934,0.137 -0.165,0.038 -0.232,0.139 -0.232,0.282 l 0,1.531 C -3.204,-0.139 -1.37,-0.195 0,0",
              ),
            ),
          h.g
            .attr("transform", "matrix(4.3916816,0,0,-4.3916816,262.67744,2.00221)")
            .children(
              h.path.attr(
                "d",
                "m 0,0 c -2.283,0 -2.284,-1.126 -2.284,-2.517 l 0,-4.701 c 0,-0.097 -0.042,-0.136 -0.086,-0.179 l -3.197,-2.519 3.283,0 0,-8.329 3.714,0 c 0.778,-0.015 1.132,0.268 1.145,0.976 l 0,7.351 6.821,0 c 0.16,0 0.263,0.087 0.263,0.249 l 0,1.841 -7.084,0 0,4.633 c 0,0.815 0.408,1.204 1.216,1.204 l 6.021,-0.002 c 0.173,0 0.234,0.112 0.234,0.237 L 10.046,0 0,0",
              ),
            ),
        ),
    );

const StockholmFotomaratonMark = <M>(h: Html.H<M>) =>
  h.span
    .class("inline-flex items-center gap-2.5 select-none")
    .attr("aria-label", "Stockholm Fotomaraton")
    .children(
      h.img
        .attrs({
          src: stockholmFotomaratonLogo,
          width: "256",
          height: "256",
          alt: "",
          "aria-hidden": "true",
        })
        .class("size-8 shrink-0 rounded-full object-contain opacity-90 ring-1 ring-foreground/15"),
      h.span
        .class("flex flex-col leading-[1.12]")
        .children(
          h.span.class("text-[11px] font-medium tracking-[0.04em] opacity-70 uppercase").children("Stockholm"),
          h.span.class("text-[13.5px] font-semibold tracking-[-0.015em]").children("Fotomaraton"),
        ),
    );

// Stand-in monochrome wordmark for Sthlm by Camera until an official vector asset is added.
const SthlmByCameraMark = <M>(h: Html.H<M>) =>
  h.span
    .class("inline-flex items-center gap-2.5 select-none")
    .attr("aria-label", "Sthlm by Camera")
    .children(
      h.svg
        .class("h-6 w-6 shrink-0")
        .attrs({
          "aria-hidden": "true",
          viewBox: "0 0 24 24",
          fill: "none",
        })
        .children(
          h.path.attrs({
            d: "M3 8V5.5A2.5 2.5 0 0 1 5.5 3H8M16 3h2.5A2.5 2.5 0 0 1 21 5.5V8M21 16v2.5a2.5 2.5 0 0 1-2.5 2.5H16M8 21H5.5A2.5 2.5 0 0 1 3 18.5V16",
            stroke: "currentColor",
            "stroke-width": "2",
            "stroke-linecap": "square",
          }),
          h.circle.attrs({ cx: "12", cy: "12", r: "3.2", fill: "currentColor" }),
        ),
      h.span
        .class("flex flex-col leading-[1.1]")
        .children(
          h.span.class("text-[14.5px] font-bold tracking-[-0.03em]").children("sthlm"),
          h.span.class("text-[11px] font-medium tracking-[0.02em] opacity-70").children("by camera"),
        ),
    );

const FujikinaMark = <M>(h: Html.H<M>) =>
  h.span
    .class("inline-flex flex-col items-start gap-1.5 select-none")
    .attr("aria-label", "FUJIKINA by Fujifilm")
    .children(
      h.span.class("text-[15px] leading-none font-bold tracking-[0.18em] uppercase").children("FUJIKINA"),
      h.span
        .class("inline-flex items-center gap-1.5")
        .children(
          h.span.class("text-[10.5px] leading-none font-medium opacity-65").children("by"),
          FujifilmWordmark(h),
        ),
    );

export const PartnerLogoRow = <M>(h: Html.H<M>) =>
  h.div
    .attr("data-landing-enter", "actions")
    .attr("aria-label", m.landing_logos_label())
    .class("flex max-w-lg flex-wrap items-center justify-between gap-x-8 gap-y-5 text-foreground/85")
    .children(StockholmFotomaratonMark(h), SthlmByCameraMark(h), FujikinaMark(h));
