import { initializeApp } from "firebase/app";
import {
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
} from "firebase/auth";
import {
  getFirestore,
  doc,
  collection,
  getDoc,
  onSnapshot,
  updateDoc,
  deleteDoc,
  setDoc,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import html2canvas from "html2canvas";
window.exportPages = async () => {
  const { PDFDocument, PageSizes } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  for (const sheet of document.querySelectorAll("#pdf-wrapper .a4-page")) {
    const canvas = await html2canvas(sheet, {
      scale: 2,
      windowWidth: 1000,
      logging: false,
      backgroundColor: "#fff",
    });
    const image = await pdf.embedJpg(canvas.toDataURL("image/jpeg", 0.96));
    const page = pdf.addPage(PageSizes.A4);
    const scale = Math.min(
      page.getWidth() / image.width,
      page.getHeight() / image.height,
    );
    page.drawImage(image, {
      x: (page.getWidth() - image.width * scale) / 2,
      y: page.getHeight() - image.height * scale,
      width: image.width * scale,
      height: image.height * scale,
    });
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([await pdf.save()], { type: "application/pdf" }),
  );
  link.download =
    "Contrat_Black_Iris_Cars_" +
    document.getElementById("num_contrat").value +
    ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
};
const $ = (id) => document.getElementById(id);
const notice = (t) => ($("notice").textContent = t);
const id = location.hash.slice(1);
const url = (k) => location.origin + location.pathname + "#" + k;
let records = [];
function show(ink) {
  $("final-signature-img").src = ink;
  $("final-signature-img").style.display = "block";
  $("client-signature-btn").style.display = "none";
  $("download").hidden = false;
  $("client-panel").querySelector("div").textContent =
    "Contrat signé et enregistré. Vous pouvez télécharger votre copie.";
}
function openContract(data) {
  $("desk").hidden = true;
  document.body.classList.add("client-mode");
  $("client-panel").style.display = "block";
  window.renderContract(data.payload);
  document.querySelectorAll(".data-input").forEach((i) => {
    i.readOnly = true;
    i.disabled = i.type === "radio" || i.tagName === "SELECT";
  });
  if (data.signature) show(data.signature);
  window.scrollTo(0, 0);
}
function fit() {
  if (!document.body.classList.contains("pdf-mode"))
    $("pdf-wrapper").style.zoom = Math.min(1, (innerWidth - 40) / 795);
}
window.addEventListener("resize", fit);
fit();
function draw() {
  const rows = $("rows");
  rows.replaceChildren();
  let totals = { "En attente": 0, Signés: 0, Expirés: 0, Révoqués: 0 };
  for (const r of records) {
    const d = r.data(),
      v = d.payload.d;
    const state =
      d.status === "signed"
        ? "Signés"
        : d.status === "revoked"
          ? "Révoqués"
          : d.expires.toMillis() <= Date.now()
            ? "Expirés"
            : "En attente";
    totals[state]++;
    const title = [v.num_contrat, v.nom, v.prenom, v.immatriculation].join(" ");
    if (!title.toLowerCase().includes($("search").value.toLowerCase()))
      continue;
    const row = document.createElement("article"),
      label = document.createElement("span");
    const who = document.createElement("strong"),
      when = document.createElement("small");
    who.textContent = [v.nom, v.prenom].filter(Boolean).join(" ");
    when.textContent = [
      "Nº " + v.num_contrat,
      v.immatriculation,
      (d.signedAt ? "Signé le " : "Échéance ") +
        (d.signedAt || d.expires).toDate().toLocaleString("fr-FR"),
    ]
      .filter(Boolean)
      .join("  ·  ");
    label.append(who, when);
    const badge = document.createElement("b");
    badge.textContent =
      { Signés: "Signé", Expirés: "Expiré", Révoqués: "Révoqué" }[state] ||
      state;
    row.append(label, badge);
    function button(text, fn) {
      const b = document.createElement("button");
      b.textContent = text;
      b.onclick = fn;
      row.append(b);
    }
    if (state === "En attente") {
      button("Copier le lien", async () => {
        await navigator.clipboard.writeText(url(r.id));
        notice("Lien copié");
      });
      button("Révoquer", () => {
        if (confirm("Désactiver ce lien ?"))
          updateDoc(r.ref, { status: "revoked" }).catch(() =>
            notice("Actualisez la page."),
          );
      });
    }
    if (!d.signature)
      button("Consulter", () => {
        openContract(d);
        $("client-signature-btn").style.display = "none";
        $("download").hidden = false;
        $("client-panel").querySelector("div").textContent =
          "Aperçu • " + state;
      });
    if (d.signature) button("Voir le PDF", () => openContract(d));
    if (d.status === "signed") {
      button("Supprimer", async (e) => {
        const target = e.currentTarget;
        if (
          !confirm(
            "Supprimer définitivement le contrat signé " +
              title +
              " ? La signature sera aussi supprimée. Téléchargez une copie avant de continuer si nécessaire.",
          )
        )
          return;
        target.disabled = true;
        try {
          await deleteDoc(r.ref);
          notice("Contrat supprimé.");
        } catch (err) {
          target.disabled = false;
          alert(
            err.code === "permission-denied"
              ? "Suppression refusée. Vérifiez la règle de suppression dans Firestore."
              : "Suppression impossible. Vérifiez votre connexion.",
          );
        }
      });
    }
    rows.append(row);
  }
  $("stats").replaceChildren(
    ...Object.entries(totals).map(([name, n]) => {
      const card = document.createElement("div"),
        count = document.createElement("b");
      count.textContent = n;
      card.append(count, name);
      return card;
    }),
  );
  if (!rows.children.length) rows.textContent = "Aucun contrat trouvé";
}
async function start() {
  const app = initializeApp({
    apiKey: "AIzaSyC2dVDb3HtvZ-DLFxCGu6z31LbiTdfmwos",
    authDomain: "black-iris-contract.firebaseapp.com",
    projectId: "black-iris-contract",
    storageBucket: "black-iris-contract.firebasestorage.app",
    messagingSenderId: "300994246402",
    appId: "1:300994246402:web:e4fe68b5c9d48a52edf41b",
  });
  const db = getFirestore(app),
    auth = getAuth(app),
    contracts = collection(db, "contracts");
  if (id) {
    const ref = doc(contracts, id),
      snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status !== "pending") throw Error();
    openContract(snap.data());
    window.submitInk = async (signature) => {
      try {
        await updateDoc(ref, {
          signature,
          status: "signed",
          signedAt: serverTimestamp(),
        });
        window.closeSignatureModal();
        show(signature);
      } catch {
        alert(
          "Signature non enregistrée. Vérifiez la connexion et la validité du lien.",
        );
      }
    };
    return;
  }
  $("login").onclick = () =>
    signInWithPopup(auth, new GoogleAuthProvider()).catch(() =>
      notice("Connexion impossible"),
    );
  $("logout").onclick = async () => {
    await signOut(auth);
    location.reload();
  };
  let stop;
  onAuthStateChanged(auth, (user) => {
    stop?.();
    if (!user) {
      if (records.length || !$("dashboard").hidden) {
        location.reload();
        return;
      }
      $("login").hidden = false;
      notice(
        "Connectez-vous avec le compte Google de l’agence pour accéder à vos contrats.",
      );
      return;
    }
    $("login").hidden = true;
    stop = onSnapshot(
      contracts,
      (s) => {
        $("dashboard").hidden = false;
        notice("Historique des contrats");
        records = s.docs.sort((a, b) => b.data().created - a.data().created);
        draw();
      },
      () => {
        notice("Accès refusé. Utilisez le compte autorisé.");
        $("login").hidden = false;
      },
    );
  });
  $("search").oninput = draw;
  setInterval(draw, 30000);
  $("create").onclick = () => {
    $("dashboard").hidden = true;
    $("admin-panel").style.display = "block";
    $("pdf-wrapper").style.display = "flex";
    $("num_contrat").value = String(Date.now()).slice(-8);
    notice("Nouveau contrat");
    $("rabat_le").value = new Date().toLocaleDateString("fr-FR");
    window.syncFields();
  };
  $("deadline").onchange = () =>
    ($("link-expiry-select").disabled = !!$("deadline").value);
  $("issue").onclick = async () => {
    const d = {};
    for (const i of document.querySelectorAll(".data-input")) {
      if (i.type === "radio") {
        if (i.checked) d[i.id] = true;
      } else d[i.id] = i.value;
    }
    const end = $("deadline").value
      ? Date.parse($("deadline").value)
      : Date.now() + 60000 * Number($("link-expiry-select").value);
    if (!d.num_contrat.trim()) return alert("Numéro de contrat requis");
    if (!d.nom.trim() || !(end > Date.now()))
      return alert("Nom et expiration future requis");
    const stamp = $("agency-stamp").style;
    $("issue").disabled = true;
    try {
      const ref = doc(contracts);
      await setDoc(ref, {
        created: Date.now(),
        expires: Timestamp.fromMillis(end),
        status: "pending",
        payload: {
          version: 4,
          d,
          s: stamp.display === "block",
          t: stamp.top,
          l: stamp.left,
          sc: currentStampScale,
        },
      });
      $("actions").style.display = "none";
      $("issue").parentElement.style.display = "none";
      $("progress").textContent =
        "Contrat enregistré. Les champs sont verrouillés.";
      $("client-signature-btn").style.display = "none";
      $("short-link-result").value = url(ref.id);
      $("link-result-container").style.display = "block";
      document
        .querySelectorAll(".data-input")
        .forEach((i) => (i.disabled = true));
    } catch {
      alert("Contrat non enregistré");
      $("issue").disabled = false;
    }
  };
}
start().catch(() =>
  notice("Ce lien est expiré, déjà utilisé ou indisponible."),
);

for (const i of [1, 2]) {
  $("import" + i).onclick = () => {
    const pick = document.createElement("input");
    pick.type = "file";
    pick.accept = "image/*,application/pdf";
    pick.onchange = async () => {
      const f = pick.files[0];
      if (!f) return;
      const buttons = ["import1", "import2", "issue"].map($);
      buttons.forEach((b) => (b.disabled = true));
      try {
        const { importDriver } = await import("./reader.js");
        await importDriver(f, i === 2);
      } catch {
        $("progress").textContent = "Module indisponible. Rechargez la page.";
      } finally {
        buttons.forEach((b) => (b.disabled = false));
      }
    };
    pick.click();
  };
}
$("copy").onclick = async () => {
  $("short-link-result").select();
  try {
    await navigator.clipboard.writeText($("short-link-result").value);
    $("copy").textContent = "Copié";
  } catch {
    document.execCommand("copy");
  }
};
$("stamp").onclick = () => {
  const style = $("agency-stamp").style;
  style.display = style.display === "block" ? "none" : "block";
};
