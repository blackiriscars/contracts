// Keep French accents, line boundaries and useful document punctuation.
export function latin(value) {
  return String(value ?? "")
    .normalize("NFC")
    .replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[^\p{Script=Latin}\d \n\t.,:;/()#º°'’+<>&–—-]/gu, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => /[\p{Script=Latin}\d]/u.test(line))
    .join("\n");
}
export function clean(key, value) {
  const s = latin(value).replace(/\s+/g, " ").trim();
  if (key === "name" || key === "prenom")
    return s
      .replace(/[^\p{Script=Latin} '’.-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLocaleUpperCase("fr");
  if (key === "id" || key === "permis")
    return s
      .toUpperCase()
      .replace(
        /^(?:C[.]?I[.]?N[.]?E?|PASSEPORT|PERMIS(?: DE CONDUIRE)?)\s*[: ]+/,
        "",
      )
      .replace(/[^A-Z0-9/-]/g, "");
  if (key.includes("date")) {
    const m = s.match(/\b(\d{1,4})[ ./-](\d{1,2})[ ./-](\d{1,4})\b/);
    if (m) {
      const [day, month, year] =
        m[1].length === 4 ? [m[3], m[2], m[1]] : m.slice(1);
      if (year.length === 4 && day.length <= 2)
        return day.padStart(2, "0") + "/" + month.padStart(2, "0") + "/" + year;
    }
  }
  return s;
}
export function suspect(key, s) {
  if (!s) return true;
  if (key.includes("date")) {
    const [d, m, y] = s.split("/").map(Number),
      v = new Date(y, m - 1, d);
    return (
      !/^\d{2}\/\d{2}\/\d{4}$/.test(s) ||
      v.getFullYear() !== y ||
      v.getMonth() !== m - 1 ||
      v.getDate() !== d ||
      v > Date.now()
    );
  }
  if (["permis", "id"].includes(key))
    return !/\d{3}/.test(s) || s.length < 5 || s.length > 18;
  if (key === "address") return s.length < 8 || !/[a-z]{3}/i.test(s);
  if (key === "tel") return s.replace(/\D/g, "").length < 9;
  return s.length < 2;
}
