import { latin } from "./latin.js";
import { extractFields } from "./client-fields.js";

const asset = (path) => new URL("./vendor/" + path, document.baseURI).href;
const LIMIT = 24;
const side = 2300;
const asJpeg = (canvas) =>
  new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error())),
      "image/jpeg",
      0.92,
    ),
  );
function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
function scaled(w, h) {
  return Math.min(side / Math.max(w, h), Math.sqrt(4000000 / (w * h)));
}
function turn(source, rotation) {
  if (!rotation) return source;
  const { width: w, height: h } = source;
  const dest = rotation % 180 ? canvas(h, w) : canvas(w, h);
  const ctx = dest.getContext("2d");
  ctx.translate(dest.width / 2, dest.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(source, -w / 2, -h / 2);
  return dest;
}
function release(c) {
  c.height = c.width = 0;
}

async function imagePage(file) {
  const img = await createImageBitmap(file);
  try {
    const factor = Math.min(scaled(img.width, img.height), 2);
    const c = canvas(img.width * factor, img.height * factor);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally {
    img.close();
  }
}

async function pdfPage(page) {
  const unit = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: scaled(unit.width, unit.height) });
  const c = canvas(viewport.width, viewport.height);
  await page.render({ canvasContext: c.getContext("2d"), viewport }).promise;
  const layer = await page.getTextContent().catch(() => ({ items: [] }));
  // CamScanner sometimes already includes searchable lines. Keep line breaks
  // and only rely on this layer when it yields several usable client fields.
  const words = [];
  let text = "",
    y;
  for (const item of layer.items) {
    if (!item.str) continue;
    const current = item.transform[5];
    if (
      !viewport.rotation &&
      !item.transform[1] &&
      item.dir === "ltr" &&
      item.width > 0
    ) {
      const [left, baseline] = viewport.convertToViewportPoint(
        item.transform[4],
        current,
      );
      const width = item.width * viewport.scale;
      const ctx = c.getContext("2d");
      ctx.font = "50px sans-serif";
      const total = ctx.measureText(item.str).width || 1;
      for (const m of item.str.matchAll(/\S+/g)) {
        const px = ctx.measureText(item.str.slice(0, m.index)).width;
        const w = ctx.measureText(m[0]).width;
        words.push({
          value: m[0],
          x: (left + ((px + w / 2) * width) / total) / c.width,
          y: (baseline - item.height * viewport.scale * 0.36) / c.height,
        });
      }
    }
    if (
      y !== undefined &&
      Math.abs(current - y) > Math.max(2, item.height * 0.65)
    )
      text += "\n";
    text += item.str + (item.hasEOL ? "\n" : " ");
    y = current;
  }
  page.cleanup();
  return { c, text, words };
}

// Separate stacked cards or side-by-side cards across a substantial empty
// strip of paper. Do not assume that the front of a card comes first.
function regions(c) {
  const { width: w, height: h } = c;
  const horizontal = w > h;
  const size = horizontal ? w : h,
    span = horizontal ? h : w;
  const ink = new Uint32Array(size);
  const data = c.getContext("2d").getImageData(0, 0, w, h).data;
  for (let a = 0; a < size; a++) {
    for (let b = 0; b < span; b += 4) {
      const i = (horizontal ? b * w + a : a * w + b) * 4;
      if (data[i] + data[i + 1] + data[i + 2] < 540) ink[a]++;
    }
  }
  const active = (i) => ink[i] > span * 0.002;
  let split = 0,
    longest = size * 0.053,
    begin = 0;
  for (let i = 0; i < size; i++) {
    if (!active(i)) continue;
    const middle = (begin + i) / 2;
    if (i - begin > longest && middle > size * 0.2 && middle < size * 0.8) {
      split = Math.floor(middle);
      longest = i - begin;
    }
    begin = i + 1;
  }
  if (
    !split ||
    [ink.slice(0, split), ink.slice(split)].some(
      (values) => values.filter((x) => x > span * 0.005).length < size * 0.066,
    )
  )
    return [c];
  return [
    [0, split],
    [split, size - split],
  ].map(([start, len]) => {
    const out = horizontal ? canvas(len, h) : canvas(w, len);
    out
      .getContext("2d")
      .drawImage(c, horizontal ? -start : 0, horizontal ? 0 : -start);
    return out;
  });
}

const engines = new WeakMap();
function openReader(signal, progress) {
  if (!engines.has(signal)) {
    const engine = loadReader(signal, progress);
    engines.set(signal, engine);
    engine.catch(() => engines.delete(signal));
  }
  return engines.get(signal);
}
async function loadReader(signal, progress) {
  const { default: T } = await import(
    /* @vite-ignore */ asset("ocr/tesseract.min.js")
  );
  signal.throwIfAborted();
  let failed;
  const failure = new Promise((_, reject) => {
    failed = () => reject(new Error("ocr"));
  });
  const loading = T.createWorker(["fra", "eng"], T.OEM.LSTM_ONLY, {
    workerPath: asset("ocr/worker.min.js"),
    corePath: asset("ocr/"),
    langPath: asset("ocr/"),
    workerBlobURL: false,
    cacheMethod: "write",
    errorHandler: failed,
    logger: (event) => {
      if (event.status === "recognizing text" && !signal.aborted)
        progress(Math.round(event.progress * 100));
    },
  });
  loading
    .then((reader) => {
      if (signal.aborted) reader.terminate();
    })
    .catch(() => {});
  const reader = await Promise.race([loading, failure]);
  signal.throwIfAborted();
  const stop = () => {
    reader.terminate();
    failed();
  };
  signal.addEventListener("abort", stop, { once: true });
  return {
    async read(c, block = false) {
      const result = await Promise.race([
        reader.recognize(
          c,
          {
            tessedit_pageseg_mode: block
              ? T.PSM.SINGLE_BLOCK
              : T.PSM.SPARSE_TEXT,
            user_defined_dpi: "300",
          },
          { text: true, blocks: true },
        ),
        failure,
      ]);
      return result.data;
    },
  };
}

function reliableText(blocks, fallback) {
  const lines = (blocks || []).flatMap((block) =>
    block.paragraphs.flatMap((p) => p.lines),
  );
  if (!lines.length) return latin(fallback);
  return latin(
    lines
      .map((line) =>
        line.words
          .filter(
            (w) =>
              w.confidence >= 52 ||
              (/^\d+$/.test(w.text) && w.confidence >= 30),
          )
          .map((w) => w.text)
          .join(" "),
      )
      .join("\n"),
  );
}
async function recognize(c, reader, signal) {
  // Try other orientations only on weak reads. A scan may contain two
  // different orientations, so this runs separately on each detected card.
  let best;
  for (const angle of c.height > c.width ? [0, 90, 270] : [0, 180]) {
    signal.throwIfAborted();
    const frame = turn(c, angle);
    const scale = Math.min(1, 1450 / Math.max(frame.width, frame.height));
    const turned = canvas(frame.width * scale, frame.height * scale);
    const context = turned.getContext("2d");
    context.filter = "grayscale(1) contrast(1.26)";
    context.drawImage(frame, 0, 0, turned.width, turned.height);
    if (frame !== c) release(frame);
    const { text: raw, confidence, blocks } = await reader.read(turned);
    const text = reliableText(blocks, raw);
    release(turned);
    const fields = extractFields(text);
    // OCR confidence is a hint for review, never an identity check.
    const weakWords = (blocks ?? [])
      .flatMap((block) =>
        block.paragraphs.flatMap((paragraph) =>
          paragraph.lines.flatMap((line) => line.words),
        ),
      )
      .filter((word) => word.confidence < 70)
      .map((word) => word.text.toUpperCase().replace(/[^\p{L}\d]/gu, ""))
      .filter((word) => word.length >= 2);
    for (const f of fields) {
      const normalized = f.value.toUpperCase().replace(/[^\p{L}\d]/gu, "");
      f.uncertain =
        confidence < 70 || weakWords.some((word) => normalized.includes(word));
    }
    const headings = (
      text.match(
        /ROYAUME|MAROC|ADRESSE|DRIVING|IDENTIT|PERMIS|PASSE?PORT|NATIONALE|PR[EÉ]NOM|BIRTH|SURNAM/gi,
      ) || []
    ).length;
    const score =
      confidence +
      Math.min(headings, 4) * 14 +
      new Set(fields.map((f) => f.field)).size * 40;
    if (!best || best.score < score)
      best = { text, fields, score, angle, confidence };
    if (
      (fields.length && (headings || confidence > 60)) ||
      headings >= 2 ||
      (confidence >= 84 && text.trim().length > 16)
    )
      break;
  }
  return best;
}

export class ScanError extends Error {}
export async function scan(files, signal, report, add, onRead, chosen) {
  let reader,
    count = 0,
    status = "";
  const say = (message) => {
    status = message;
    report(message);
  };
  const pages = [];
  async function processPage(c, text = "", words = []) {
    try {
      text = latin(text);
      const nativeFields = extractFields(text);
      const sections = nativeFields.length ? [c] : regions(c);
      for (const section of sections) {
        signal.throwIfAborted();
        const item = {
          image: await asJpeg(section),
          text,
          fields: nativeFields,
          words: section === c ? words : [],
          done: nativeFields.length > 0 || text.length > 95,
        };
        pages.push(item);
        add(item);
        if (section !== c) release(section);
      }
    } finally {
      release(c);
    }
  }
  try {
    for (const file of files) {
      signal.throwIfAborted();
      if (count >= LIMIT)
        throw new ScanError("Sélectionnez au maximum 24 pages par client.");
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        say("Ouverture du PDF…");
        const pdfjs = await import(/* @vite-ignore */ asset("pdf/pdf.min.js"));
        pdfjs.GlobalWorkerOptions.workerSrc = asset("pdf/pdf.worker.min.js");
        const bytes = new Uint8Array(await file.arrayBuffer());
        signal.throwIfAborted();
        const task = pdfjs.getDocument({
          data: bytes,
          isEvalSupported: false,
          disableFontFace: true,
          standardFontDataUrl: asset("pdf/standard_fonts/"),
          wasmUrl: asset("pdf/wasm/"),
          verbosity: 0,
          maxImageSize: 50000000,
        });
        const cancel = () => task.destroy().catch(() => {});
        signal.addEventListener("abort", cancel, { once: true });
        try {
          const doc = await task.promise;
          if (count + doc.numPages > LIMIT)
            throw new ScanError("Sélectionnez au maximum 24 pages par client.");
          for (let n = 1; n <= doc.numPages; n++) {
            signal.throwIfAborted();
            say("PDF · page " + n + " sur " + doc.numPages);
            const { c, text, words } = await pdfPage(await doc.getPage(n));
            count++;
            await processPage(c, text, words);
          }
        } catch (e) {
          if (e.name === "PasswordException")
            throw new ScanError(
              "Ce PDF est protégé. Choisissez une copie sans mot de passe.",
            );
          if (e.name === "InvalidPDFException")
            throw new ScanError(
              "PDF illisible. Essayez un nouvel export CamScanner ou des photos.",
            );
          throw e;
        } finally {
          signal.removeEventListener("abort", cancel);
          if (!signal.aborted) await task.destroy();
        }
      } else {
        count++;
        say("Ouverture de la photo…");
        await processPage(await imagePage(file));
      }
    }
    signal.throwIfAborted();
    onRead();
    const queue = pages.map((page, i) => i).filter((i) => !pages[i].done);
    if (!queue.length) return;
    say("Préparation du lecteur…");
    reader = await openReader(signal, (p) => report(status + " · " + p + " %"));
    while (queue.length) {
      signal.throwIfAborted();
      const priority = queue.indexOf(chosen());
      const [i] = queue.splice(Math.max(0, priority), 1);
      say("Lecture du document " + (i + 1) + " / " + pages.length);
      const c = await imagePage(pages[i].image);
      try {
        const best = await recognize(c, reader, signal);
        signal.throwIfAborted();
        const fields = [...pages[i].fields, ...best.fields];
        onRead(i, {
          text: [pages[i].text, best.text].filter(Boolean).join("\n"),
          fields,
          angle: best.angle,
          confidence: best.confidence,
        });
      } finally {
        release(c);
      }
    }
  } finally {
    // The import dialog owns the worker until it closes.
  }
}

// A targeted selection uses a single high-contrast pass, including small print.
export async function regionText(image, angle, rect, signal, task) {
  const src = await imagePage(image);
  const rotated = turn(src, angle % 360);
  const w = rotated.width * rect.w,
    h = rotated.height * rect.h;
  const scale = Math.min(
    5,
    2400 / Math.max(w, h),
    Math.max(1, 1100 / w, 90 / h),
  );
  const crop = canvas(w * scale + 26, h * scale + 26);
  const ctx = crop.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, crop.width, crop.height);
  ctx.filter = "grayscale(1) contrast(1.5)";
  ctx.drawImage(
    rotated,
    rotated.width * rect.x,
    rotated.height * rect.y,
    w,
    h,
    13,
    13,
    w * scale,
    h * scale,
  );
  release(src);
  if (rotated !== src) release(rotated);
  try {
    const engine = await openReader(signal, () => {});
    const result = await engine.read(crop, true);
    const words = (result.blocks || []).flatMap((b) =>
      b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)),
    );

    const text =
      task === "address"
        ? reliableText(result.blocks, result.text)
        : latin(result.text);
    return {
      text,
      uncertain: result.confidence < 78 || words.some((w) => w.confidence < 65),
    };
  } finally {
    release(crop);
  }
}
