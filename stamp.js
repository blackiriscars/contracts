import { PDFDocument, degrees } from "pdf-lib";
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import worker from "pdfjs-dist/build/pdf.worker.min.mjs?url";
GlobalWorkerOptions.workerSrc = worker;
const el = (id) => document.getElementById(id);
const seal = el("seal"),
  ctx = seal.getContext("2d"),
  page = el("page");
ctx.fillStyle = "#101010ed";
ctx.textAlign = "center";
const lines = [
  "* BLACK IRIS CARS *",
  "RENT CARS",
  "10,Rue Ouarzazat, Hassan - Rabat",
  "GSM:06 61 909 111 / 06 05 313 212",
  "06 02 02 04 02",
];
lines.forEach((line, i) => {
  ctx.font = "bold " + (i === 0 ? 58 : 39) + "px monospace";
  ctx.fillText(line, 420, 60 + i * 53, 815);
});
let doc, pdf, n, drag;
const marks = new Map();
function position() {
  const m = marks.get(n);
  seal.hidden = !m;
  if (!m) return;
  const ratio = ((page.width / page.height) * seal.height) / seal.width;
  m.w = Math.min(m.w, 0.98 / ratio);
  m.h = m.w * ratio;
  m.x = Math.max(0, Math.min(m.x, 1 - m.w));
  m.y = Math.max(0, Math.min(m.y, 1 - m.h));
  Object.assign(seal.style, {
    left: m.x * 100 + "%",
    top: m.y * 100 + "%",
    width: m.w * 100 + "%",
  });
}
function run(fn) {
  return async () => {
    el("editor").inert = true;
    el("file").disabled = true;
    el("message").textContent = "Traitement…";
    try {
      await fn();
      el("message").textContent = "";
    } catch (e) {
      el("message").textContent =
        "Opération impossible. Vérifiez que le fichier est valide et non protégé.";
      console.error(e);
    } finally {
      el("editor").inert = false;
      el("file").disabled = false;
    }
  };
}
async function show(i) {
  const p = await pdf.getPage(i);
  const v = p.getViewport({
    scale:
      2000 /
      Math.max(
        ...["width", "height"].map((k) => p.getViewport({ scale: 1 })[k]),
      ),
  });
  page.width = v.width;
  page.height = v.height;
  await p.render({ canvasContext: page.getContext("2d"), viewport: v }).promise;
  n = i;
  el("count").textContent = i + " / " + pdf.numPages;
  el("prev").disabled = i === 1;
  el("next").disabled = i === pdf.numPages;
  el("size").value = (marks.get(i)?.w ?? 0.3) * 100;
  position();
  el("editor").hidden = false;
}
el("file").onchange = run(async () => {
  el("editor").hidden = true;
  marks.clear();
  const f = el("file").files[0],
    bytes = await f.arrayBuffer();
  if (f.type.startsWith("image/")) {
    doc = await PDFDocument.create();
    const img = await (f.type === "image/png"
      ? doc.embedPng(bytes)
      : doc.embedJpg(bytes));
    doc.addPage([img.width, img.height]).drawImage(img);
  } else doc = await PDFDocument.load(bytes);
  pdf = await getDocument({ data: await doc.save(), isEvalSupported: false })
    .promise;
  await show(1);
});
el("prev").onclick = run(() => show(n - 1));
el("next").onclick = run(() => show(n + 1));
el("place").onclick = () => {
  marks.set(n, { x: 0.35, y: 0.65, w: el("size").value / 100 });
  position();
};
el("remove").onclick = () => {
  marks.delete(n);
  position();
};
el("size").oninput = (e) => {
  if (marks.has(n)) {
    marks.get(n).w = e.target.value / 100;
    position();
  }
};
seal.onpointerdown = (e) => {
  seal.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, ...{ start: { ...marks.get(n) } } };
};
seal.onlostpointercapture = () => (drag = null);
seal.onpointermove = (e) => {
  if (!drag) return;
  const r = page.getBoundingClientRect(),
    m = marks.get(n);
  m.x = drag.start.x + (e.clientX - drag.x) / r.width;
  m.y = drag.start.y + (e.clientY - drag.y) / r.height;
  position();
};
el("save").onclick = run(async () => {
  if (!marks.size) {
    el("place").focus();
    alert("Placez le cachet avant de télécharger.");
    return;
  }
  const out = await PDFDocument.load(await doc.save()),
    img = await out.embedPng(seal.toDataURL());
  for (const [i, m] of marks) {
    const v = (await pdf.getPage(i)).getViewport({ scale: 1 });
    const [x, y] = v.convertToPdfPoint(m.x * v.width, (m.y + m.h) * v.height);
    out.getPage(i - 1).drawImage(img, {
      x,
      y,
      width: m.w * v.width,
      height: m.h * v.height,
      rotate: degrees(v.rotation),
    });
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([await out.save()], { type: "application/pdf" }),
  );
  a.download = "Black-Iris-cachet.pdf";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
});
const drop = el("drop");
drop.ondragover = (e) => {
  e.preventDefault();
  drop.classList.add("over");
};
drop.ondragleave = () => drop.classList.remove("over");
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  if (!el("file").disabled && e.dataTransfer.files.length) {
    el("file").files = e.dataTransfer.files;
    el("file").dispatchEvent(new Event("change"));
  }
};
el("file").addEventListener(
  "change",
  () =>
    (drop.querySelector("strong").textContent =
      el("file").files[0]?.name || "Choisir un fichier"),
);
