import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import * as http from "node:http";
import * as https from "node:https";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const TEMPLATE_PATH = join(__dirname, "template.typ");

const PORT = Number(process.env.PORT || "8080");
const LOOPBACK_HOST = process.env.LOOPBACK_HOST || "host.docker.localhost";
const PHOTO_CONCURRENCY = 4;

const isLoopbackHost = (hostname) =>
  hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1" || hostname === "[::1]";

const requestUrl = (method, rawUrl, body, headers = {}) =>
  new Promise((resolve, reject) => {
    const parsed = new URL(rawUrl);
    const useHttps = parsed.protocol === "https:";
    const transport = useHttps ? https : http;
    const connectHost = isLoopbackHost(parsed.hostname) ? LOOPBACK_HOST : parsed.hostname;
    const port = parsed.port ? Number(parsed.port) : useHttps ? 443 : 80;

    const requestHeaders = {
      host: parsed.host,
      ...headers,
    };

    if (body) {
      requestHeaders["content-length"] = String(body.byteLength);
    }

    const req = transport.request(
      {
        hostname: connectHost,
        port,
        method,
        path: `${parsed.pathname}${parsed.search}`,
        headers: requestHeaders,
        timeout: 60_000,
      },
      (res) => {
        const chunks = [];

        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const buffer = Buffer.concat(chunks);
          const status = res.statusCode ?? 0;

          if (status < 200 || status >= 300) {
            reject(
              new Error(`${method} ${parsed.pathname} failed with ${status}: ${buffer.toString("utf8").slice(0, 300)}`),
            );

            return;
          }

          resolve(buffer);
        });
      },
    );

    req.on("timeout", () => {
      req.destroy(new Error(`${method} ${parsed.pathname} timed out`));
    });
    req.on("error", reject);

    if (body) {
      req.write(body);
    }

    req.end();
  });

const mapWithConcurrency = async (items, limit, worker) => {
  const results = Array.from({ length: items.length });
  let nextIndex = 0;

  const runWorker = async () => {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current], current);
    }
  };

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, runWorker));

  return results;
};

const sharpPositionFor = (anchor) => {
  if (anchor === "top") {
    return "top";
  }

  if (anchor === "bottom") {
    return "bottom";
  }

  return "centre";
};

const alignOffsetX = (align, slack) => {
  if (align === "left") {
    return 0;
  }

  if (align === "right") {
    return slack;
  }

  return slack * 0.5;
};

const alignOffsetY = (align, slack) => {
  if (align === "top") {
    return 0;
  }

  if (align === "bottom") {
    return slack;
  }

  return slack * 0.5;
};

const renderContactSheet = async (payload) => {
  const { config, palette, layout } = payload;
  const reference = config.show_reference && payload.reference ? String(payload.reference).trim() : "";
  const frames = Array.isArray(payload.frames) ? payload.frames : [];
  const rawSponsors = Array.isArray(payload.sponsors) ? payload.sponsors : [];
  const pageCount = Math.max(1, layout.pages.length);
  const jobDir = join(tmpdir(), `blikka-contact-sheet-${randomUUID()}`);

  await mkdir(jobDir, { recursive: true });

  try {
    const preparedSponsors = (
      await mapWithConcurrency(rawSponsors, PHOTO_CONCURRENCY, async (sponsor, index) => {
        if (!sponsor?.logoUrl) {
          return null;
        }

        const rawBytes = await requestUrl("GET", sponsor.logoUrl);

        if (sponsor.contentType === "image/svg+xml") {
          const filename = `sponsor-${String(index + 1).padStart(2, "0")}.svg`;
          await writeFile(join(jobDir, filename), rawBytes);

          return {
            name: sponsor.name,
            imagePath: filename,
            needsLightPlate: Boolean(sponsor.needsLightPlate),
          };
        }

        const isJpeg = sponsor.contentType === "image/jpeg";
        const filename = `sponsor-${String(index + 1).padStart(2, "0")}.${isJpeg ? "jpg" : "png"}`;
        const imagePath = join(jobDir, filename);

        const pipeline = sharp(rawBytes, { failOn: "none", limitInputPixels: 40_000_000 })
          .rotate()
          .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
          .toColorspace("srgb");

        if (isJpeg) {
          await pipeline.jpeg({ quality: 92, chromaSubsampling: "4:4:4", mozjpeg: true }).toFile(imagePath);
        } else {
          await pipeline.png({ compressionLevel: 6 }).toFile(imagePath);
        }

        return {
          name: sponsor.name,
          imagePath: filename,
          needsLightPlate: Boolean(sponsor.needsLightPlate),
        };
      })
    ).filter((item) => item !== null);

    let renderedFrames = 0;
    const pages = [];

    for (let pageIndex = 0; pageIndex < layout.pages.length; pageIndex += 1) {
      const page = layout.pages[pageIndex];

      const preparedCells = await mapWithConcurrency(page.cells, PHOTO_CONCURRENCY, async (cell, cellIndex) => {
        const frame = frames[cell.frameIndex];
        const box = cell.imageBox;
        const targetW = Math.max(16, Math.round(box.w));
        const targetH = Math.max(16, Math.round(box.h));
        const outerRadius = Math.min(config.corner_radius, Math.min(cell.frameRect.w, cell.frameRect.h) * 0.5);

        const imageRadius =
          config.fit_mode === "mat"
            ? Math.min(outerRadius * 0.5, Math.min(box.w, box.h) * 0.5)
            : Math.min(config.corner_radius, Math.min(box.w, box.h) * 0.5);

        if (!frame?.photoUrl) {
          return {
            frameRect: cell.frameRect,
            outerRadius,
            imageRadius,
            imageLeft: box.x,
            imageTop: box.y,
            imageWidth: 0,
            imageHeight: 0,
            imagePath: null,
            captionRect: cell.captionRect,
            label: cell.label,
          };
        }

        const rawBytes = await requestUrl("GET", frame.photoUrl);
        const imageFilename = `p${pageIndex + 1}-f${String(cellIndex + 1).padStart(3, "0")}.jpg`;
        const imagePath = join(jobDir, imageFilename);

        const bgHex = config.fit_mode === "mat" ? palette.mat : palette.fill;

        const resizeOpts =
          config.fit_mode === "fill"
            ? {
                fit: "cover",
                position: sharpPositionFor(config.crop_anchor),
                withoutEnlargement: false,
                background: bgHex,
              }
            : {
                fit: "inside",
                withoutEnlargement: false,
                background: bgHex,
              };

        const info = await sharp(rawBytes, { failOn: "none", limitInputPixels: 120_000_000 })
          .rotate()
          .resize(targetW, targetH, resizeOpts)
          .toColorspace("srgb")
          .withIccProfile("srgb")
          .jpeg({
            quality: 92,
            chromaSubsampling: "4:4:4",
            mozjpeg: true,
          })
          .toFile(imagePath);

        renderedFrames += 1;

        const placedW = config.fit_mode === "fill" ? box.w : info.width;
        const placedH = config.fit_mode === "fill" ? box.h : info.height;
        const imageLeft = box.x + alignOffsetX(config.fit_align_x ?? "center", box.w - placedW);
        const imageTop = box.y + alignOffsetY(config.fit_align_y ?? "center", box.h - placedH);

        return {
          frameRect: cell.frameRect,
          outerRadius,
          imageRadius: Math.min(imageRadius, Math.min(placedW, placedH) * 0.5),
          imageLeft,
          imageTop,
          imageWidth: placedW,
          imageHeight: placedH,
          imagePath: imageFilename,
          captionRect: cell.captionRect,
          label: cell.label,
        };
      });

      pages.push({
        cells: preparedCells,
        footnotes: page.footnotes,
        sponsorCell: page.sponsorCell ?? null,
        sponsorFooter: page.sponsorFooter ?? null,
      });
    }

    const dataPath = join(jobDir, "data.json");
    const pdfPath = join(jobDir, "contact-sheet.pdf");
    const templateCopyPath = join(jobDir, "template.typ");

    const templateSource = await readFile(TEMPLATE_PATH, "utf8");
    await writeFile(templateCopyPath, templateSource, "utf8");

    await writeFile(
      dataPath,
      JSON.stringify({
        sheetWidth: layout.sheetWidth,
        sheetHeight: layout.sheetHeight,
        fitMode: config.fit_mode,
        labelFontFamily: config.label_font_family ?? "sans",
        labelFontWeight: config.label_font_weight ?? 500,
        referenceFontFamily: config.reference_font_family ?? "sans",
        referenceFontWeight: config.reference_font_weight ?? 700,
        palette,
        labelFontSize: layout.labelFontSize,
        reference,
        referenceFontSize: layout.referenceFontSize,
        referenceRightInset: layout.referenceRightInset,
        referenceBottomInset: layout.referenceBottomInset,
        sponsors: preparedSponsors,
        pages,
      }),
      "utf8",
    );

    await execFileAsync(
      "typst",
      [
        "compile",
        "--root",
        jobDir,
        "--font-path",
        "/usr/share/fonts",
        "--input",
        "data=data.json",
        templateCopyPath,
        pdfPath,
      ],
      { timeout: 60_000 },
    );

    const pdfBytes = await readFile(pdfPath);

    if (payload.output?.pdfUploadUrl) {
      await requestUrl("PUT", payload.output.pdfUploadUrl, pdfBytes, {
        "content-type": "application/pdf",
      });

      return {
        mode: "uploaded",
        byteSize: pdfBytes.byteLength,
        pageCount,
        renderedFrames,
      };
    }

    return {
      mode: "inline",
      pdfBytes,
      byteSize: pdfBytes.byteLength,
      pageCount,
      renderedFrames,
    };
  } finally {
    await rm(jobDir, { recursive: true, force: true });
  }
};

const readJsonBody = (req) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;

    req.on("data", (chunk) => {
      total += chunk.byteLength;

      if (total > 10 * 1024 * 1024) {
        reject(new Error("Request body too large"));
        req.destroy();

        return;
      }

      chunks.push(chunk);
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch (error) {
        reject(error);
      }
    });

    req.on("error", reject);
  });

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true }));

      return;
    }

    if (req.method === "POST" && req.url === "/render") {
      const payload = await readJsonBody(req);
      const result = await renderContactSheet(payload);

      if (result.mode === "inline") {
        res.writeHead(200, {
          "content-type": "application/pdf",
          "x-page-count": String(result.pageCount),
          "x-rendered-frames": String(result.renderedFrames),
        });
        res.end(result.pdfBytes);

        return;
      }

      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({
          ok: true,
          byteSize: result.byteSize,
          pageCount: result.pageCount,
          renderedFrames: result.renderedFrames,
        }),
      );

      return;
    }

    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Not found" }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[contact-sheet-renderer] error:", message);
    res.writeHead(500, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: message }));
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[contact-sheet-renderer] listening on :${PORT}`);
});
