const fold = (s) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const date =
  /\b(?:[0-3]?\d[./ -][01]?\d[./ -](?:19|20)\d\d|(?:19|20)\d\d[./-][01]?\d[./-][0-3]?\d)\b/;
const patterns = [
  [
    "permis_date",
    /^(?:4\s*a|(?:permis|licen[cs]e) delivre le|date de delivrance du permis)/,
  ],
  [
    "date_naiss",
    /^(?:3|date (?:et lieu )?de naissance|ne(?:e|\(e\))?(?: le)?|naissance|date of birth|birth date|dob)/,
  ],
  [
    "cin_date",
    /^(?:date de delivrance|delivre(?:e)? le|date of issue|issue date|cin delivre le)/,
  ],
  ["tel", /^(?:tel(?:ephone)?|portable|gsm|mobile|phone)/],
  ["adresse", /^(?:8|adresse(?: au maroc)?|address|domicile)/],
  ["prenom", /^(?:2|pre[ -]?noms?|given names?|first names?|forenames?)/],
  ["nom", /^(?:1|nom(?: de famille)?|surname|last name|family name)/],
  [
    "cin",
    /^(?:(?:numero de |n[°oº]\s*)?(?:c[. ]?i[. ]?n[. ]?e?|passeport|passport|carte nationale|identity card)(?:\s*(?:n[°oº]|number|num[eé]ro))?)/,
  ],
  [
    "permis",
    /^(?:5|(?:numero de |n[°oº]\s*)?(?:permis(?: de conduire)?|(?:driving |driver.s )?licen[cs]e)(?:\s*(?:n[°oº]|number|numero))?)/,
  ],
];
function matchLabel(line) {
  const norm = fold(line);
  for (const [key, re] of patterns) {
    const hit = norm.match(re);
    if (!hit) continue;
    const rest = line.slice(hit[0].length);
    if (rest && !/^[\s:;./°º)-]/.test(rest)) continue;
    if (/^\d$/.test(hit[0]) && /^\d[./]\d/.test(norm)) continue;
    return [key, rest.replace(/^[\s:;./°º)-]+/, "").trim()];
  }
}
function birth(code) {
  const year = +code.slice(0, 2),
    month = +code.slice(2, 4),
    day = +code.slice(4);
  const yyyy =
    year > new Date().getFullYear() % 100 ? 1900 + year : 2000 + year;
  if (month > 0 && month <= 12 && day > 0 && day <= 31)
    return [code.slice(4), code.slice(2, 4), yyyy].join("/");
}
export function parse(text) {
  const result = {};
  const lines = text
    .replace(/\r/g, "\n")
    .replace(/[|]/g, "\n")
    .replace(
      /\s+(?=(?:pr[ée]nom|nom|cin|adresse|permis|t[ée]l|date de naissance)\s*:)/gi,
      "\n",
    )
    .split("\n")
    .map((s) => s.trim().replace(/\s+/g, " "))
    .filter(Boolean);
  let license = false;
  const put = (key, value) => {
    if (value && !result[key]) result[key] = value.trim();
  };
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i],
      norm = fold(raw);
    if (/permis de conduire|driving licen/.test(norm)) license = true;
    if (/carte nationale|passport|passeport|carte d.identite/.test(norm))
      license = false;
    const found = matchLabel(raw);
    if (!found) continue;
    let [key, v] = found;
    if (key === "cin_date" && license) key = "permis_date";
    if (!v && lines[i + 1] && !matchLabel(lines[i + 1])) v = lines[i + 1];
    v = v
      .replace(
        /^[./ ]*(?:surname|given names?|first name|date of birth|adresse|address|nom|prénom|n[°ºo])[\s:.-]+/i,
        "",
      )
      .trim();
    if (!v || v.includes("<<")) continue;
    if (key.includes("date")) v = v.match(date)?.[0];
    if (key === "nom" || key === "prenom") {
      v = v
        .replace(/[^\p{L}' -]/gu, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (
        !v ||
        /maroc|royaume|national|kingdom|driving|holder|surname|given name/i.test(
          v,
        )
      )
        continue;
    }
    if (["permis", "cin"].includes(key)) {
      v = v.match(/\b(?=[A-Z0-9/ -]*\d)[A-Z]{0,3}[- ]?\d[\dA-Z/-]{2,}\b/i)?.[0];
    }
    if (key === "tel") v = v.match(/(?:\+?\d[\d .()-]{7,}\d)/)?.[0];
    if (
      key === "adresse" &&
      lines[i + 1] &&
      lines[i + 1] !== v &&
      !matchLabel(lines[i + 1]) &&
      /^(?:residence|appt|lot|rue|quartier|hay |immeuble|rabat|casablanca|marrakech|temara|tanger|agadir|fes)\b/i.test(
        fold(lines[i + 1]),
      )
    )
      v += " " + lines[i + 1];
    put(key, v);
  }
  const compact = text.toUpperCase().replace(/[ \t\r]/g, "");
  const passport = compact.match(
    /P<[A-Z]{3}([A-Z<]+?)<<([A-Z<]+)\n+([A-Z0-9<]{9})\d[A-Z]{3}(\d{6})/,
  );
  const card = compact.match(
    /I[<D][A-Z]{3}([A-Z0-9<]{9})[^\n]*\n+(\d{6})[^\n]*\n+([A-Z<]+?)<<([A-Z<]+)/,
  );
  const clean = (v) => v.replace(/<+/g, " ").trim();
  if (passport || card) {
    const [last, first, id, dob] = passport
      ? passport.slice(1)
      : [card[3], card[4], card[1], card[2]];
    put("nom", clean(last));
    put("prenom", clean(first));
    put("cin", clean(id));
    put("date_naiss", birth(dob));
  }
  for (const line of lines) {
    if (/^[A-Z]{1,2}\s?\d{4,8}$/.test(line) && !license) put("cin", line);
    if (/^(?:\+212|0)[567](?:[ .-]?\d){8}$/.test(line)) put("tel", line);
  }
  return result;
}
