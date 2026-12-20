// Return suggestions only. Never infer an identity from the filename or the invoice.
const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase();
const key = (s) => fold(s).replace(/[^\p{Letter}\d]/gu, "");
const trim = (s) =>
  (s || "").replace(/^[\s:|=._–—-]+|[\s:|=._–—-]+$/gu, "").replace(/\s+/g, " ");
const latin = (s) => trim(s.replace(/[\u0600-\u06FF]+/g, " "));
const wordsKey = (s) =>
  fold(s)
    .split(/[^\p{Letter}\d]+/u)
    .filter(Boolean)
    .sort()
    .join(" ");
const looksLikeName = (s) => {
  const t = fold(s);
  return (
    s.length >= 2 &&
    s.length <= 85 &&
    !/[\d@/<>=]/.test(t) &&
    !/\b(NOM|PRENOMS?|NAME|SURNAME|ROYAUME|MAROC|KINGDOM|MOROCCO|MAROCAINE?|NATIONALE?|CARTE|PERMIS|PASSEPORT|PASSPORT|NEE?|BORN|SEX[EO]?|CIN|CNIE|ADRESSE|RUE|DATE|NAISSANCE|VALIDITE|VALABLE|EXPIRE|CAMSCANNER|SIGNATURE|PERE|MERE|DELIVRE|LIEU|IDENTITE|DRIVING|LICEN[CS]E|CONDU[I1]RE|TYPE)\b/.test(
      t,
    ) &&
    /^[\p{Letter}][\p{Letter} '’.-]+$/u.test(s)
  );
};
const cinPattern = /\b([A-Z]{1,2})[\s.-]*(\d(?:[\s.-]?\d){2,7})\b/g;
const licensePattern = /\b(\d{1,3}\s*[/]\s*\d{4,9}|\d{4,9}\s*[/]\s*\d{1,3})\b/;
const idHeading =
  /\b(?:C\.?\s*I\.?\s*N\.?E?|CNIE|CARTE (?:D['’]|NATIONALE)|IDENTIT[EÉ])\b/i;
const permitHeading =
  /\b(?:PERMIS|DRIVING LICEN[CS]E|DRIVER['’]?S? LICEN[CS]E|CONDU[I1]RE)\b/i;
const passportHeading = /\b(?:PASSE?PORT|PASSPORT NO)\b/i;
const isLabel = (s) =>
  /^(?:NOM|PR[EÉ]NOM|DATE|N[°º]|CIN|ADRESSE|NAISSANCE|LIEU|SEXE|PERMIS|VALABLE|PASSE?PORT|SURNAME|GIVEN NAME|NATIONALIT|FILS |FILLE |N[EÉ]E? |[1-9][a-z]?[.)]|C\.?I\.?N\b|CNIE|AUTORIT|SIGNATURE|[A-Z]{1,2}\s*\d{4,}\b)/i.test(
    s,
  );
function checkDigit(raw, digit) {
  if (!/^[A-Z0-9<]+$/.test(raw) || !/^\d$/.test(digit)) return false;
  const sum = Array.from(raw).reduce(
    (a, c, i) => a + (c === "<" ? 0 : parseInt(c, 36)) * [7, 3, 1][i % 3],
    0,
  );
  return sum % 10 === Number(digit);
}
function mrz(lines, add) {
  const rows = lines.map((s) =>
    fold(s).replace(/\s/g, "").replace(/[«‹]/g, "<"),
  );
  for (const [i, row] of rows.entries()) {
    const passport = /^P[A-Z<][A-Z]{3}[A-Z<]+<</.test(row);
    if (passport || /^[A-Z]+(?:<[A-Z]+)*<<[A-Z<]{3,}/.test(row)) {
      const parts = (passport ? row.slice(5) : row).split(/<{2,}/);
      const name = trim([parts[1], parts[0]].join(" ").replace(/</g, " "));
      if (parts[1] && looksLikeName(name)) add("name", name);
    }
    if (passport) {
      const next = rows[i + 1] || "";
      if (next.length >= 28 && checkDigit(next.slice(0, 9), next[9])) {
        add("id", next.slice(0, 9).replace(/<+$/, ""), "Passeport");
      }
    }
    if (/^[IAC][A-Z<]MAR/.test(row) && checkDigit(row.slice(5, 14), row[14])) {
      const n = row.slice(5, 14).replace(/<+$/, "");
      if (/^[A-Z]{1,2}\d{3,8}$/.test(n)) add("id", n, "CIN");
    }
  }
}

export function extractFields(text) {
  const lines = text
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e]/g, "")
    .split(/\r?\n/)
    .map((s) => trim(s.replace(/(pr[eé]nom|given name)\(s\)/gi, "$1s")))
    .filter((s) => s && !/cam\s*scanner/i.test(s));
  const flat = lines.join(" ");
  const permit = permitHeading.test(flat) || licensePattern.test(flat);
  const passport = passportHeading.test(flat) || /\bP<[A-Z]{3}/.test(flat);
  const card = idHeading.test(flat);
  const result = [];
  function add(field, value, type = "") {
    if (!value || !key(value)) return;
    if (
      result.some(
        (c) =>
          c.field === field && key(c.value) === key(value) && type === c.type,
      )
    )
      return;
    result.push({ field, value, type });
  }
  mrz(lines, add);
  let first = "",
    last = "";
  function saveName() {
    if (first && last) add("name", first + " " + last);
    first = "";
    last = "";
  }
  for (const [i, raw] of lines.entries()) {
    const row = latin(raw) || raw;
    const next = lines[i + 1] || "";
    const following = isLabel(next) ? "" : latin(next) || next;
    const value = (m) => trim(m?.[1]) || following;
    let m;
    if (
      (m = row.match(
        /^(?:nom\s*(?:et|&|\/)\s*pr[eé]noms?|nom complet|full name)\b(.*)$/i,
      ))
    ) {
      const name = value(m);
      if (looksLikeName(name)) add("name", name);
    } else {
      const pair = row.match(/^nom\s*[:=-]?\s*(.+?)\s+pr[eé]noms?\b(.*)$/i);
      const sur = row.match(
        /^(?:(?:1\s*[.)-]?\s*)?(?:nom(?: de famille)?|surname|last name)(?:\s*\/\s*surname)?\b|1\s*[.)]\s*)(.*)$/i,
      );
      const given = row.match(
        /^(?:(?:2\s*[.)-]?\s*)?(?:pr[eé]noms?|given names?|first name)(?:\s*\/\s*given names?)?\b|2\s*[.)]\s*)(.*)$/i,
      );
      if (pair && looksLikeName(trim(pair[1])) && looksLikeName(trim(pair[2])))
        add("name", trim(pair[2]) + " " + trim(pair[1]));
      else if (sur && looksLikeName(value(sur))) {
        if (last) saveName();
        last = value(sur);
      } else if (given && looksLikeName(value(given))) {
        if (first) saveName();
        first = value(given);
      }
      if (first && last) saveName();
    }
    const addr = raw.match(
      /^(?:8\s*[.)]\s*|adresse(?:\s*\/\s*address)?\b|address\b|domicile\b|العنوان)(.*)$/i,
    );
    const registry =
      /état civil|etat civil|acte de naissance|registre|extrait|civil status|numéro d.acte|الحالة المدنية/i;
    const extra =
      /^(?:profession|groupe|fonction|nom|pr[ée]nom|[ée]pou|[ée]tat|fille|fils|t[ée]l|lieu|nationalit|n[°º]|num[ée]ro|autorité|date|province|arrondissement|signe|commune de naissance|[a-zà-ÿ ]{2,28}\s*[:：]|[0-9]{1,2}[.)]\s)/i;
    if (addr && (!/^8/.test(row) || permit)) {
      const parts = [trim(addr[1])].filter(Boolean);
      for (const part of lines.slice(i + 1, i + 4)) {
        if (
          parts.length >= 3 ||
          extra.test(part) ||
          registry.test(part) ||
          isLabel(part) ||
          part.includes("<") ||
          permitHeading.test(part) ||
          idHeading.test(part) ||
          licensePattern.test(part) ||
          /[0-9]{2}[./-][0-9]{2}/.test(part) ||
          /^(?:[A-Z]\s+)?(?:ROYAUME|MAROC|TEST|N°|EXPIR|D[EÉ]LIVR|P[EÈ]RE|M[EÈ]RE|TAILLE|[ÉE]TAT CIVIL|BORN|HEIGHT|VALID)/i.test(
            part,
          )
        )
          break;
        if (parts.length && !/[\p{Letter}]{3}/u.test(part)) break;
        parts.push(part);
      }
      let address = parts.join(" ");
      if (/[A-Za-z]{3}/.test(address)) address = latin(address);
      if (
        address.length >= 5 &&
        /[\p{L}]{3}/u.test(address) &&
        !isLabel(address) &&
        !address.includes("<") &&
        !registry.test(address) &&
        !/\d+\s*[/]\s*\d+\s*[/]|[|<>]|[:：]/.test(address) &&
        address.length <= 145
      )
        add("address", address);
    }
    const line = fold(row);
    if (registry.test(raw) || addr) continue;
    const slash = line.match(licensePattern);
    if (
      slash &&
      (permitHeading.test(flat) ||
        (!card && /^\d{4,9}\s*\/\s*\d{1,3}$/.test(line))) &&
      !/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}\/\d{1,2}\/\d{1,2})/.test(line)
    ) {
      add("permis", slash[1].replace(/\s/g, ""));
    } else if (
      permit &&
      /^(?:5[.)\s]|(?:N[°oº]?\s*(?:DE |DU )?)?PERMIS|LICEN[CS]E N)/i.test(row)
    ) {
      const candidate = line.replace(
        /^(?:5[.)\s]\s*|.*?(?:PERMIS(?: DE CONDUIRE)?|LICEN[CS]E))\s*(?:N[°Oº.]*)?\s*[:=-]?\s*/,
        "",
      );
      const n = trim(candidate) || following;
      if (/^(?=.{5,18}$)(?=.*\d{3})[A-Z0-9-]+$/.test(n)) add("permis", n);
    }
    if (
      row.includes("<") ||
      /DATE|NAISSANCE|ADRESSE|EXPIR|VALID|DELIVR|RUE |TEL\b/.test(line)
    )
      continue;
    const passRow =
      passportHeading.test(line) ||
      (passport &&
        !card &&
        /^(?:DOCUMENT|N[O°º]|NUMBER|[A-Z\d]{6,10}$)/.test(line));
    if (passRow) {
      const n =
        line.match(
          /\b(?=[A-Z0-9]{6,10}\b)(?=[A-Z0-9]*\d{3})[A-Z0-9]+\b/,
        )?.[0] ||
        (passportHeading.test(line) &&
        /^[A-Z0-9]{6,10}$/.test(following) &&
        /\d{3}/.test(following)
          ? following
          : "");
      if (n) add("id", n, "Passeport");
    }
    if (
      !passRow &&
      !slash &&
      (!passport || card || idHeading.test(line)) &&
      !/^(?:5[.)\s]|PERMIS|LICEN[CS]E)/.test(line)
    ) {
      // Ignore unrelated reference and financial numbers on extra pages.
      const standalone =
        /^(?:N[°O.]?\s*[:.-]?\s*)?[A-Z]{1,2}[\s.-]*\d(?:[\s.-]?\d){2,7}$/.test(
          line,
        );
      if (
        !idHeading.test(line) &&
        !standalone &&
        !(card && /\bN[°O.]\s*[:-]?\s*[A-Z]/.test(line))
      )
        continue;
      const clean = line.replace(/C\.?\s*I\.?\s*N\.?E?\b|CNIE\b|N[º°]/g, " ");
      for (const entry of clean.matchAll(cinPattern)) {
        if (
          !["N", "NO", "LE", "DU", "RC", "BP", "NE", "HT", "DH"].includes(
            entry[1],
          )
        )
          add("id", entry[1] + entry[2].replace(/\D/g, ""), "CIN");
      }
    }
  }
  if (
    !first &&
    last &&
    /\s/.test(last) &&
    !result.some((r) => r.field === "name")
  )
    add("name", last);
  // Many Moroccan cards have two consecutive, unlabelled Latin name lines.
  if (
    !result.some((r) => r.field === "name") &&
    (card || permit || result.some((r) => r.type === "CIN"))
  ) {
    for (let i = 0; i < Math.min(10, lines.length - 1); i++) {
      const a = latin(lines[i]),
        b = latin(lines[i + 1]);
      if (
        looksLikeName(a) &&
        looksLikeName(b) &&
        /^[A-ZÀ-Ý]/.test(a) &&
        /^[A-ZÀ-Ý]/.test(b)
      ) {
        add("name", a + " " + b);
        break;
      }
    }
  }
  return result;
}

export function suggestions(pages) {
  const fields = { name: [], address: [], id: [], permis: [] };
  pages.forEach((page, index) => {
    if (!page.include) return;
    for (const c of page.fields) {
      const k = c.field === "name" ? wordsKey(c.value) : key(c.value);
      const existing = fields[c.field].find(
        (x) => x.key === k && x.type === c.type,
      );
      if (!existing) fields[c.field].push({ ...c, key: k, page: index });
      else if (existing.uncertain && !c.uncertain)
        Object.assign(existing, c, { uncertain: false, page: index });
    }
  });
  return fields;
}
