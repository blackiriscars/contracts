const $ = (id) => document.getElementById(id);
const key = (uid) => "black-iris-contract:draft:" + uid;
export function values() {
  const d = {};
  for (const i of document.querySelectorAll(".data-input")) {
    if (i.type === "radio") {
      if (i.checked) d[i.id] = true;
    } else d[i.id] = i.value;
  }
  return d;
}
export function clientCopy(d) {
  const fields = [
    "nom",
    "prenom",
    "tel",
    "date_naiss",
    "cin",
    "cin_date",
    "adresse",
    "permis",
    "permis_date",
  ];
  return Object.fromEntries(fields.map((k) => [k, d[k] || ""]));
}
export function draftManager() {
  let uid = "",
    editing = false,
    source = "",
    saved = null;
  function clear() {
    saved = null;
    try {
      sessionStorage.removeItem(key(uid));
    } catch {}
    $("resumeBar").hidden = true;
  }
  function save() {
    if (!editing || !uid || $("issue").disabled) return;
    saved = {
      source,
      d: values(),
      stamp: $("agency-stamp").style.display === "block",
      deadline: $("deadline").value,
      duration: $("link-expiry-select").value,
    };
    try {
      sessionStorage.setItem(key(uid), JSON.stringify(saved));
      $("saved").textContent = "Brouillon enregistré dans cet onglet";
    } catch {
      $("saved").textContent =
        "Enregistrement local indisponible. Gardez cet onglet ouvert.";
    }
  }
  function connect(id) {
    if (uid === id) return;
    if (uid) clear();
    uid = id;
    try {
      saved = JSON.parse(sessionStorage.getItem(key(uid)) || "null");
    } catch {
      saved = null;
    }
    $("resumeBar").hidden = !saved;
    if (saved)
      $("resumeName").textContent =
        "Brouillon · " +
        [saved.d.num_contrat, saved.d.nom].filter(Boolean).join(" ");
  }
  function begin(record, mode = "new") {
    if (!uid || editing) return;
    if (
      saved &&
      mode !== "resume" &&
      !confirm("Remplacer le brouillon enregistré dans cet onglet ?")
    )
      return;
    const resume = mode === "resume";
    const original = record?.data().payload;
    source = resume ? saved.source : mode === "edit" ? record.id : "";
    const d = resume
      ? saved.d
      : mode === "edit"
        ? original.d
        : {
            ...(original ? clientCopy(original.d) : {}),
            num_contrat: String(Date.now()).slice(-8),
            rabat_le: new Date().toLocaleDateString("fr-FR"),
          };
    $("dashboard").hidden = true;
    $("admin-panel").style.display = "block";
    $("deadline").value = resume ? saved.deadline : "";
    $("link-expiry-select").value = resume ? saved.duration : "1440";
    $("link-expiry-select").disabled = !!$("deadline").value;
    $("notice").textContent = source
      ? "Modification · Le lien actuel reste actif jusqu’à la création du nouveau lien."
      : "Nouveau contrat";
    $("issue").textContent = source ? "Remplacer le lien" : "Créer le lien";
    window.renderContract({
      version: 5,
      d,
      s: resume ? saved.stamp : mode === "edit" && original.s,
    });
    editing = true;
    save();
    window.scrollTo(0, 0);
  }
  $("resume").onclick = () => begin(null, "resume");
  $("discard").onclick = () => {
    if (confirm("Effacer ce brouillon ?")) clear();
  };
  for (const event of ["input", "change"])
    document.addEventListener(event, (e) => {
      if (e.target.matches(".data-input,#deadline,#link-expiry-select")) save();
    });
  window.addEventListener("contract-change", save);
  window.addEventListener("pagehide", save);
  return {
    connect,
    begin,
    clear,
    source: () => source,
    active: () => editing,
    finish() {
      editing = false;
      clear();
      $("saved").textContent = "";
    },
  };
}
