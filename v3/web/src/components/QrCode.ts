import type * as Html from "effect/ui/html/Html";
import { encode } from "uqr";

export type QrCodeProps = {
  readonly value: string;
  readonly size?: number | undefined;
  readonly level?: "L" | "M" | "Q" | "H" | undefined;
  readonly bgColor?: string | undefined;
  readonly fgColor?: string | undefined;
  readonly class?: string | undefined;
  readonly title?: string | undefined;
};

export const QrCode = <M>(h: Html.H<M>, props: QrCodeProps) => {
  const { data, size: matrixSize } = encode(props.value, { ecc: props.level ?? "M" });
  const px = String(props.size ?? 128);
  const bg = props.bgColor ?? "#ffffff";
  const fg = props.fgColor ?? "#000000";

  const segments: Array<string> = [];

  for (let y = 0; y < matrixSize; y += 1) {
    const row = data[y]!;

    for (let x = 0; x < matrixSize; x += 1) {
      if (row[x]) {
        segments.push(`M${x},${y}h1v1h-1z`);
      }
    }
  }

  let el = h.svg.attrs({
    xmlns: "http://www.w3.org/2000/svg",
    width: px,
    height: px,
    viewBox: `0 0 ${matrixSize} ${matrixSize}`,
    "shape-rendering": "crispEdges",
    role: "img",
    "aria-label": props.title ?? "QR code",
  });

  if (props.class) {
    el = el.class(props.class);
  }

  return el.children(
    h.rect.attrs({ width: String(matrixSize), height: String(matrixSize), fill: bg }),
    h.path.attrs({ d: segments.join(""), fill: fg }),
  );
};
