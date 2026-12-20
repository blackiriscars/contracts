import { clean, latin, suspect } from "./latin.js";
import "./client-import.css";
import { parse } from "./extract.js";
import { suggestions } from "./client-fields.js";

const byId = (id) => document.getElementById(id);
const picker = byId("scan-files"),
  message = byId("progress");
let second = false;
const labels = {
  name: "Nom",
  prenom: "Prénom",
  date_naiss: "Date de naissance",
  tel: "Téléphone",
  address: "Adresse",
  id: "Pièce d’identité",
  cin_date: "Pièce délivrée le",
  permis: "N° de permis",
  permis_date: "Permis délivré le",
};
const allKeys = Object.keys(labels);
let keys = allKeys;
const binding = {
  name: "nom",
  prenom: "prenom",
  address: "adresse",
  id: "cin",
  date_naiss: "date_naiss",
  tel: "tel",
  cin_date: "cin_date",
  permis: "permis",
  permis_date: "permis_date",
};
function candidates(pages) {
  const fields = suggestions(pages);
  for (const k of allKeys) fields[k] ??= [];
  for (const [page, p] of pages.entries()) {
    if (!p.include) continue;
    const parsed = parse(p.text);
    for (const key of keys) {
      let value = parsed[binding[key]];
      if (key === "name" && value)
        fields.name = fields.name.filter((c) => c.page !== page);
      if (!value || fields[key].some((c) => c.page === page)) continue;
      fields[key].push({ value, page });
    }
  }
  for (const k of keys) {
    fields[k] = fields[k]
      .map((c) => {
        const value = clean(k, c.value);
        return {
          ...c,
          value,
          uncertain:
            c.uncertain || pages[c.page].confidence < 78 || suspect(k, value),
        };
      })
      .filter((c) => c.value)
      .sort((a, b) => Number(a.uncertain) - Number(b.uncertain));
  }
  for (const k of keys)
    fields[k] = fields[k].filter(
      (c, i, list) =>
        list.findIndex(
          (x) => x.value.toLowerCase() === c.value.toLowerCase(),
        ) === i,
    );
  return fields;
}
const field = (key) => byId("review-" + key);
const dialog = document.createElement("dialog");
dialog.id = "client-review";
dialog.setAttribute("aria-labelledby", "review-title");
const icon = (path, size = 18) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  path +
  '"/></svg>';
const cross = icon("M6 6l12 12M18 6L6 18");
const lock = icon("M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3", 15);

// Keep the review UI and document images outside the printable invoice tree.
dialog.innerHTML = `
<header>
 <div><small>PARTICULIER</small><h2 id="review-title">Lecture des documents</h2></div>
 <button type="button" id="review-close" aria-label="Fermer">${cross}</button>
</header>
<section id="review-progress" role="status">
 <div id="review-spinner"></div><strong id="review-status"></strong>
 <p id="review-help">Le premier chargement peut prendre un moment.</p>
 <button type="button" id="review-retry" hidden>Choisir un autre fichier</button>
</section>
<div id="review-main" hidden>
 <section class="review-source" aria-label="Documents du client">
  <div class="review-tools">
   <button type="button" id="review-prev" aria-label="Document précédent">${icon("M15 6l-6 6 6 6")}</button>
   <span id="review-index"></span>
   <button type="button" id="review-next" aria-label="Document suivant">${icon("M9 6l6 6-6 6")}</button>
   <button type="button" id="review-text-button">Texte</button>
   <button type="button" id="review-rotate" title="Tourner" aria-label="Tourner le document">${icon("M20 11a8 8 0 1 0-2 6M20 4v7h-7")}</button>
   <button type="button" id="review-zoom" title="Zoom" aria-label="Agrandir le document">${icon("M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14m5 12 5 5M8 11h6M11 8v6")}</button>
  </div>
  <div id="review-viewer">
    <div id="review-paper"><img id="review-image" alt="Document en cours de vérification" draggable="false"><i id="review-zone" hidden></i></div>
    <pre id="review-text" dir="auto" hidden></pre>
  </div>
  <div id="review-pages" aria-label="Aperçus"></div>
 </section>
 <section id="review-fields">
   <div id="review-busy" role="status"></div><p id="review-guide" role="status"></p>
   <p id="review-tip">Comparez les champs au document avant de confirmer.</p>
   <div id="review-selection" hidden></div>
   <form id="review-form" autocomplete="off" onsubmit="return false">
   ${keys
     .map(
       (key) => `<div class="review-line">
     <div><label for="review-${key}">${labels[key]}</label>
     <span id="review-note-${key}"></span></div>
     <div>${key === "id" ? '<select id="review-type" aria-label="Type de pièce"><option>CIN</option><option>Passeport</option></select>' : ""}
     <input type="text" id="review-${key}" dir="auto" spellcheck="false" placeholder="À compléter">
     <button type="button" class="choose-zone" data-target="${key}" title="Encadrer sur le document" aria-label="Encadrer · ${labels[key]}">${icon("M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m4-3h8")}</button></div>
     <div class="review-options" id="choices-${key}"></div>
   </div>`,
     )
     .join("")}
   </form>
   <p class="review-replace">Vérifiez chaque valeur. Les champs vides ne remplacent pas vos données.</p>
 </section>
</div>
<footer>
 <span>${lock} Lecture locale · Aucun envoi</span>
 <button type="button" id="review-cancel">Annuler</button>
 <button type="button" id="review-apply" hidden>Confirmer et remplir ${icon("M5 12l4 4L19 6", 16)}</button>
</footer>`;
document.body.appendChild(dialog);
let session = null;
function finish() {
  if (!session) return;
  session.abort.abort();
  resetZone();
  field("busy").textContent = "";
  for (const p of session.pages) URL.revokeObjectURL(p.url);
  session = null;
  for (const key of allKeys) {
    field(key).value = "";
    byId("choices-" + key).replaceChildren();
    byId("review-note-" + key).replaceChildren();
  }
  field("image").removeAttribute("src");
  field("fields").scrollTop = 0;
  field("text").textContent = "";
  field("selection").replaceChildren();
  field("pages").replaceChildren();
  picker.value = "";
  dialog.close();
}
field("close").onclick = field("cancel").onclick = finish;
dialog.oncancel = (e) => {
  e.preventDefault();
  finish();
};
window.addEventListener("pagehide", finish);
field("retry").onclick = () => {
  finish();
  picker.click();
};

function apply() {
  const values = Object.fromEntries(
    keys.map((k) => [k, clean(k, field(k).value)]),
  );
  if (!session?.ready || field("apply").disabled) return;
  const changes = second
    ? {
        nom_2: [values.name, values.prenom].filter(Boolean).join(" "),
        permis_2: values.permis,
        permis_date_2: values.permis_date,
      }
    : Object.fromEntries(keys.map((k) => [binding[k], values[k]]));
  for (const [key, val] of Object.entries(changes))
    if (val) byId(key).value = val;
  window.syncFields();
  window.dispatchEvent(new Event("contract-change"));
  message.textContent =
    (second ? "2ᵉ conducteur" : "Locataire") +
    " · Informations importées. Vérifiez les champs.";
  finish();
}
field("apply").onclick = apply;
// Match the preview to the rotated paper, including while scrolling a zoomed image.
function sizePreview() {
  const img = field("image"),
    box = field("viewer"),
    paper = field("paper");
  if (!session?.ready || !img.naturalWidth || session.text || !box.clientWidth)
    return;
  const sideways = session.pages[session.index].rotation % 180 !== 0;
  const w = sideways ? img.naturalHeight : img.naturalWidth;
  const h = sideways ? img.naturalWidth : img.naturalHeight;
  const factor = session.zoom
    ? (1.85 * box.clientWidth) / w
    : Math.min(box.clientWidth / w, box.clientHeight / h);
  paper.style.width = Math.floor(w * factor) + "px";
  paper.style.height = Math.floor(h * factor) + "px";
  img.style.width = Math.floor(img.naturalWidth * factor) + "px";
  img.style.height = Math.floor(img.naturalHeight * factor) + "px";
}
field("image").onload = sizePreview;
new ResizeObserver(sizePreview).observe(field("viewer"));
function setView() {
  const { pages, index, zoom, text } = session;
  const p = pages[index];
  field("index").textContent = index + 1 + " / " + pages.length;
  field("prev").disabled = !index;
  field("next").disabled = index === pages.length - 1;
  field("paper").hidden = text;
  field("text").hidden = !text;
  field("text-button").textContent = text ? "Image" : "Texte";
  field("rotate").disabled = field("zoom").disabled = text;
  field("zoom").setAttribute("aria-pressed", String(zoom));
  field("viewer").classList.toggle("enlarged", zoom);
  field("image").src = p.url;
  field("image").style.transform = "rotate(" + p.rotation + "deg)";
  field("text").textContent = p.text.trim() || "Aucun texte détecté.";
  sizePreview();
  field("viewer").scrollTo(0, 0);
  Array.from(field("pages").children).forEach((b, i) =>
    b.setAttribute("aria-current", String(i === index)),
  );
  field("pages").children[index].scrollIntoView({
    block: "nearest",
    inline: "nearest",
  });
}
function showPage(index) {
  if (session.reading) return;
  resetZone();
  Object.assign(session, { index, zoom: false, text: false });
  setView();
}
field("prev").onclick = () => showPage(session.index - 1);
field("next").onclick = () => showPage(session.index + 1);
field("text-button").onclick = () => {
  session.text = !session.text;
  setView();
};
field("rotate").onclick = () => {
  session.pages[session.index].rotated = true;
  session.pages[session.index].rotation += 90;
  setView();
};
field("zoom").onclick = field("image").onclick = () => {
  session.zoom = !session.zoom;
  setView();
};

function validate() {
  const hasData = keys.some((k) => field(k).value.trim());
  field("apply").disabled =
    session.loading ||
    session.reading ||
    !session.pages.some((p) => p.include) ||
    !hasData;
}
function annotate(key, candidate) {
  const note = byId("review-note-" + key);
  note.replaceChildren();
  const value = field(key).value.trim();
  note.className = value ? "" : "missing";
  if (candidate) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent =
      (candidate.uncertain ? "À vérifier · doc. " : "Voir doc. ") +
      (candidate.page + 1);
    if (candidate.uncertain) b.classList.add("uncertain");
    b.onclick = () => showPage(candidate.page);
    note.append(b);
  } else {
    note.textContent = value
      ? "Modifié"
      : session.pending.has(key)
        ? "Choisir ou corriger"
        : "À compléter";
  }
  validate();
}
for (const k of keys)
  field(k).oninput = () => {
    session.manual.add(k);
    annotate(k);
  };
for (const k of keys)
  field(k).onblur = () => {
    if (!session?.ready || !session.manual.has(k)) return;
    field(k).value = clean(k, field(k).value);
    validate();
  };
field("type").onchange = () => {
  session.manual.add("id");
  annotate("id");
};
function choose(key, c) {
  field(key).value = c?.value || "";
  if (key === "id") field("type").value = c?.type || "CIN";
  annotate(key, c);
}
function populate() {
  const fields = candidates(session.pages);
  session.pending = new Set(keys.filter((k) => fields[k].length > 1));
  for (const k of keys) {
    const choices = fields[k];
    const list = byId("choices-" + k);
    list.replaceChildren();
    const weak = choices[0]?.uncertain;
    if (!session.manual.has(k) && session.readingKey !== k)
      choose(
        k,
        choices.length > 1 ? { ...choices[0], uncertain: true } : choices[0],
      );
    if (choices.length > 1 || weak)
      for (const c of choices) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = (c.type ? c.type + " · " : "") + c.value;
        b.onclick = () => {
          session.manual.add(k);
          choose(k, c);
          showPage(c.page);
        };
        list.append(b);
      }
  }
  const mixed = session.pending.size > 0;
  const none = keys.every((k) => !fields[k].length);
  field("tip").className = mixed || none ? "notice" : "";
  field("tip").textContent = mixed
    ? "Toutes les pages ont été regroupées. Vérifiez les variantes proposées pour chaque champ."
    : session.loading
      ? "Vous pouvez déjà corriger les champs ou encadrer une zone."
      : none
        ? "Aucune information reconnue. Consultez le document et complétez les champs à la main."
        : "Vérifiez les champs ou cliquez sur l’icône à droite pour encadrer une zone.";
  validate();
}
function review() {
  session.ready = true;
  const { pages } = session;

  field("pages").replaceChildren();
  field("selection").replaceChildren();
  field("selection").hidden = true;
  pages.forEach((p, i) => {
    const view = document.createElement("button");
    view.type = "button";
    view.title = "Document " + (i + 1);
    view.setAttribute("aria-label", view.title);
    const thumb = new Image();
    thumb.src = p.url;
    thumb.alt = "";
    view.append(thumb);
    view.onclick = () => showPage(i);
    field("pages").append(view);
  });
  field("title").textContent = "Vérifier les informations";
  field("progress").hidden = true;
  field("main").hidden = field("apply").hidden = false;
  dialog.classList.add("ready");
  populate();
  if (session.index === undefined) showPage(0);
  else setView();
}
async function start(files) {
  if (!files.length || session) return;
  if (byId("issue").disabled || !byId("actions").getClientRects().length)
    return;
  keys = second ? ["name", "prenom", "permis", "permis_date"] : allKeys;
  for (const k of allKeys)
    field(k).closest(".review-line").hidden = !keys.includes(k);
  dialog.querySelector("header small").textContent = second
    ? "2ᵉ CONDUCTEUR"
    : "LOCATAIRE";
  const abort = new AbortController();
  session = { pages: [], abort, manual: new Set(), loading: true };
  dialog.classList.remove("ready");
  field("title").textContent = "Lecture des documents";
  field("main").hidden = field("apply").hidden = field("retry").hidden = true;
  field("progress").hidden = field("spinner").hidden = false;
  field("help").textContent = "Le premier chargement peut prendre un moment.";
  const report = (s) => {
    if (!abort.signal.aborted)
      field(session.ready ? "busy" : "status").textContent = s;
  };
  report("Préparation…");
  dialog.showModal();
  dialog.scrollTop = 0;
  let error =
    "Lecture impossible. Réessayez avec un PDF ou une photo plus nette.";
  try {
    if (
      files.some(
        (f) =>
          !["application/pdf", "image/jpeg", "image/png"].includes(f.type) &&
          !/\.(pdf|jpe?g|png)$/i.test(f.name),
      )
    ) {
      error = "Choisissez des fichiers PDF, JPG ou PNG.";
      throw new Error();
    }
    if (files.reduce((sum, f) => sum + f.size, 0) > 100 * 1024 * 1024) {
      error = "Sélectionnez moins de 100 Mo de documents à la fois.";
      throw new Error();
    }
    const { scan, ScanError } = await import("./scanner.js");
    await scan(
      files,
      abort.signal,
      report,
      (p) => {
        if (!abort.signal.aborted)
          session.pages.push({
            image: p.image,
            words: p.words,
            text: p.text,
            fields: p.fields,
            url: URL.createObjectURL(p.image),
            include: true,
            rotation: 0,
          });
      },
      (i, result) => {
        if (abort.signal.aborted) return;
        if (i === undefined) {
          review();
          return;
        }
        const page = session.pages[i];
        Object.assign(page, {
          text: result.text,
          fields: result.fields,
          confidence: result.confidence,
        });
        if (!page.rotated) page.rotation = result.angle;
        if (i === session.index && !session.drag) setView();
        populate();
      },
      () => session?.index,
    ).catch((e) => {
      if (e instanceof ScanError) error = e.message;
      throw e;
    });
    if (abort.signal.aborted) return;
    if (!session.pages.length) throw new Error();
    session.loading = false;
    field("busy").textContent = "";
    review();
  } catch {
    if (!abort.signal.aborted && session.ready) {
      session.loading = false;
      field("busy").textContent = "Lecture partielle. Vérifiez les documents.";
      review();
      return;
    }
    if (abort.signal.aborted) return;
    abort.abort();
    dialog.classList.remove("ready");
    field("main").hidden = field("apply").hidden = true;
    field("progress").hidden = false;
    field("title").textContent = "Import interrompu";
    field("spinner").hidden = true;
    field("status").textContent = error;
    field("help").textContent = "Le contrat reste inchangé.";
    field("retry").hidden = false;
  }
}
picker.onchange = () => {
  const files = Array.from(picker.files);
  picker.value = "";
  start(files);
};
for (const n of [1, 2]) {
  const drop = byId("import" + n);
  drop.onclick = () => {
    second = n === 2;
    picker.click();
  };
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add("over");
  };
  drop.ondragleave = () => drop.classList.remove("over");
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    second = n === 2;
    start(Array.from(e.dataTransfer.files));
  };
}
window.addEventListener("paste", (e) => {
  if (
    !byId("actions").getClientRects().length ||
    session ||
    !e.clipboardData?.files.length
  )
    return;
  e.preventDefault();
  second =
    document.activeElement === byId("import2") ||
    document.activeElement?.id.endsWith("_2");
  start(Array.from(e.clipboardData.files));
});
const paper = field("paper"),
  zone = field("zone");
function resetZone(message = "") {
  session.target = null;
  session.drag = null;
  paper.classList.remove("selecting");
  zone.hidden = true;
  field("guide").textContent = message;
  for (const b of dialog.querySelectorAll(".choose-zone"))
    b.setAttribute("aria-pressed", "false");
}
for (const b of dialog.querySelectorAll(".choose-zone"))
  b.onclick = () => {
    if (session.reading) return;
    const k = b.dataset.target;
    if (session.target === k) return resetZone();
    resetZone(
      "Encadrez " + labels[k].toLowerCase() + " sur l’image, sans le libellé.",
    );
    session.target = k;
    session.text = false;
    setView();
    paper.classList.add("selecting");
    if (innerWidth <= 780) field("viewer").scrollIntoView({ block: "center" });
    b.setAttribute("aria-pressed", "true");
  };
function point(e) {
  const r = paper.getBoundingClientRect();
  const unit = (x) => Math.max(0, Math.min(x, 1));
  return {
    x: unit((e.clientX - r.x) / r.width),
    y: unit((e.clientY - r.y) / r.height),
  };
}
paper.onpointerdown = (e) => {
  if (!session.target || session.reading) return;
  e.preventDefault();
  paper.setPointerCapture(e.pointerId);
  session.drag = point(e);
  session.pages[session.index].rotated = true;
};
paper.onpointermove = (e) => {
  if (!session?.drag) return;
  const a = session.drag,
    b = point(e);
  const r = {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
  Object.assign(zone.style, {
    left: r.x * 100 + "%",
    top: r.y * 100 + "%",
    width: r.w * 100 + "%",
    height: r.h * 100 + "%",
  });
  zone.hidden = false;
  return r;
};
paper.onpointercancel = () => resetZone();
paper.addEventListener(
  "click",
  (e) => {
    if (session.target || session.reading) e.stopPropagation();
  },
  true,
);
paper.onpointerup = async (e) => {
  if (!session?.drag) return;
  const rect = paper.onpointermove(e),
    job = session,
    k = job.target;
  job.drag = null;
  if (rect.w < 0.025 || rect.h < 0.012) {
    zone.hidden = true;
    return;
  }
  const p = job.pages[job.index];
  job.reading = true;
  job.readingKey = k;
  validate();
  field("guide").textContent = "Lecture de la sélection…";
  const prior = field(k).value;
  try {
    const { regionText } = await import("./scanner.js");
    const native = latin(
      p.words
        .filter((word) => {
          let { x, y } = word;
          for (let i = 0; i < p.rotation % 360; i += 90) [x, y] = [1 - y, x];
          return (
            x >= rect.x &&
            x <= rect.x + rect.w &&
            y >= rect.y &&
            y <= rect.y + rect.h
          );
        })
        .map((w) => w.value)
        .join(" "),
    );
    const result = native
      ? { text: native, uncertain: false }
      : await regionText(p.image, p.rotation, rect, job.abort.signal, k);
    const text = clean(k, result.text);
    if (job !== session) return;
    if (!text)
      return resetZone(
        "Zone illisible. Resserrez le cadre ou saisissez le texte.",
      );
    if (prior === field(k).value) {
      job.manual.add(k);
      field(k).value = text;
      annotate(k, {
        page: job.index,
        uncertain: result.uncertain || suspect(k, text),
      });
    }
    resetZone(
      result.uncertain
        ? "Vérifiez le texte sélectionné. Certains mots peu lisibles peuvent manquer."
        : "Vérifiez le texte sélectionné.",
    );
  } catch {
    if (job === session)
      resetZone("Lecture impossible. Corrigez le champ à la main.");
  } finally {
    if (session === job) {
      if (innerWidth <= 780) field(k).scrollIntoView({ block: "center" });
      job.reading = false;
      job.readingKey = null;
      validate();
    }
  }
};
