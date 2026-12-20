#let data = json(sys.inputs.data)

// 1 px at 300 DPI = 72 / 300 pt = 0.24 pt exactly.
#let px(n) = n * 0.24pt

#let sans-text-font = ("Inter", "DejaVu Sans")
#let sans-display-font = ("Inter Display", "Inter", "DejaVu Sans")
#let mono-font-for(w) = if w == 400 or w == 600 or w == 700 {
  ("Martian Mono Std Rg", "Martian Mono Std", "JetBrains Mono", "DejaVu Sans Mono")
} else {
  ("Martian Mono Std", "Martian Mono Std Rg", "JetBrains Mono", "DejaVu Sans Mono")
}
#let label-font = if data.labelFontFamily == "mono" {
  mono-font-for(data.labelFontWeight)
} else if data.labelFontSize >= 48 {
  sans-display-font
} else {
  sans-text-font
}
#let reference-font = if data.referenceFontFamily == "mono" {
  mono-font-for(data.referenceFontWeight)
} else {
  sans-display-font
}
#let paper-fill = rgb(data.palette.fill)
#let mat-fill = rgb(data.palette.mat)
#let mat-border = rgb(data.palette.matBorder)
#let caption-ink = rgb(data.palette.caption)
#let muted-ink = rgb(data.palette.mutedCaption)
#let ref-ink = rgb(data.palette.reference)

#set page(
  width: px(data.sheetWidth),
  height: px(data.sheetHeight),
  margin: 0pt,
  fill: paper-fill,
)

#set text(font: label-font, fill: caption-ink)

#let sponsors = data.at("sponsors", default: ())

#let render-sponsor-logo(sponsor, max-w, max-h) = {
  if sponsor.at("needsLightPlate", default: false) {
    box(
      width: max-w,
      height: max-h,
      inset: (x: 4pt, y: 2.5pt),
      radius: 3pt,
      fill: rgb("#f6f5f2"),
    )[
      #align(center + horizon)[
        #image(sponsor.imagePath, width: 100%, height: 100%, fit: "contain")
      ]
    ]
  } else {
    box(width: max-w, height: max-h)[
      #align(center + horizon)[
        #image(sponsor.imagePath, width: 100%, height: 100%, fit: "contain")
      ]
    ]
  }
}

#for (page-idx, page-data) in data.pages.enumerate() {
  for item in page-data.cells {
    if data.fitMode == "mat" {
      place(
        top + left,
        dx: px(item.frameRect.x),
        dy: px(item.frameRect.y),
        box(
          width: px(item.frameRect.w),
          height: px(item.frameRect.h),
          fill: mat-fill,
          stroke: 0.5pt + mat-border,
          radius: px(item.outerRadius),
        ),
      )
    }

    if item.imagePath != none {
      place(
        top + left,
        dx: px(item.imageLeft),
        dy: px(item.imageTop),
        box(
          width: px(item.imageWidth),
          height: px(item.imageHeight),
          radius: px(item.imageRadius),
          clip: true,
        )[
          #image(item.imagePath, width: 100%, height: 100%)
        ],
      )
    }

    if item.label != none and item.captionRect != none {
      place(
        top + left,
        dx: px(item.captionRect.x),
        dy: px(item.captionRect.y),
        box(width: px(item.captionRect.w), height: px(item.captionRect.h + 8), clip: false)[
          #set text(
            font: label-font,
            size: px(data.labelFontSize),
            weight: data.labelFontWeight,
            fill: if item.imagePath != none { caption-ink } else { muted-ink },
          )
          #item.label
        ],
      )
    }
  }

  let sponsor-cell = page-data.at("sponsorCell", default: none)
  if sponsor-cell != none and sponsors.len() > 0 {
    let cell-cols = if sponsors.len() <= 1 { 1 } else if sponsors.len() <= 4 { 2 } else { 3 }
    let cell-rows = calc.ceil(sponsors.len() / cell-cols)
    let pad = px(calc.min(sponsor-cell.w, sponsor-cell.h) * 0.08)
    let inner-w = px(sponsor-cell.w) - pad * 2
    let inner-h = px(sponsor-cell.h) - pad * 2
    let cell-gap = pad * 0.65
    let item-w = (inner-w - cell-gap * (cell-cols - 1)) / cell-cols
    let item-h = (inner-h - cell-gap * (cell-rows - 1)) / cell-rows

    place(
      top + left,
      dx: px(sponsor-cell.x),
      dy: px(sponsor-cell.y),
      box(width: px(sponsor-cell.w), height: px(sponsor-cell.h), inset: pad)[
        #align(center + horizon)[
          #grid(
            columns: cell-cols,
            gutter: cell-gap,
            align: center + horizon,
            ..sponsors.map((s) => render-sponsor-logo(s, item-w, item-h)),
          )
        ]
      ],
    )
  }

  let sponsor-footer = page-data.at("sponsorFooter", default: none)
  if sponsor-footer != none and sponsors.len() > 0 {
    let footer-h = px(sponsor-footer.h)
    let footer-w = px(sponsor-footer.w)
    let logo-gap = footer-h * 0.45
    let max-logo-w = calc.min(footer-h * 3.4, (footer-w - logo-gap * (sponsors.len() - 1)) / sponsors.len())

    place(
      top + left,
      dx: px(sponsor-footer.x),
      dy: px(sponsor-footer.y),
      box(width: footer-w, height: footer-h)[
        #align(left + horizon)[
          #stack(
            dir: ltr,
            spacing: logo-gap,
            ..sponsors.map((s) => render-sponsor-logo(s, max-logo-w, footer-h * 0.86)),
          )
        ]
      ],
    )
  }

  for note in page-data.footnotes {
    place(
      top + left,
      dx: px(note.left),
      dy: px(note.top),
      text(
        font: label-font,
        size: px(data.labelFontSize),
        weight: data.labelFontWeight,
        fill: caption-ink,
      )[#note.text],
    )
  }

  if data.reference != "" {
    place(
      bottom + right,
      dx: -px(data.referenceRightInset),
      dy: -px(data.referenceBottomInset),
      text(
        font: reference-font,
        size: px(data.referenceFontSize),
        weight: data.referenceFontWeight,
        tracking: -0.01em,
        bottom-edge: "descender",
        fill: ref-ink,
      )[#data.reference],
    )
  }

  if page-idx < data.pages.len() - 1 {
    pagebreak()
  }
}
