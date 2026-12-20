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
