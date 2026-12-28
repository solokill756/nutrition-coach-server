/**
 * Name search that ignores case, Vietnamese accents, hiragana vs katakana and full vs half width.
 * The column is folded in SQL and the typed words here, step for step the same way.
 * Only built-in functions are used (normalize() needs PostgreSQL 13 and a UTF8 database), so no extension.
 */

const range = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => String.fromCharCode(first + i)).join("");

/** đ is a letter of its own that Unicode does not split, unlike the other Vietnamese letters. */
const D_STROKE = "đĐ";
/** The accent marks of Latin letters. The voiced marks of kana are outside this range and stay. */
const LATIN_MARKS = range(0x0300, 0x036f);
/** Hiragana and its two iteration marks; katakana is 0x60 further on. */
const HIRAGANA = range(0x3041, 0x3096) + range(0x309d, 0x309e);
const KATAKANA = Array.from(HIRAGANA, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)).join("");

/** More words than a food name has; each one costs a pass over the table. */
const MAX_WORDS = 12;

const marks = new RegExp(`[${LATIN_MARKS}]`, "g");
const hiragana = new RegExp(`[${HIRAGANA}]`, "g");

/** NFKD splits off accents and turns full-width letters and half-width katakana into the usual ones. */
export function foldText(text: string): string {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[đĐ]/g, "d")
    .replace(marks, "")
    .normalize("NFC")
    .replace(hiragana, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60));
}

/** `foldText` as an SQL expression on `column`. translate() drops the characters that have no partner. */
export function foldSql(column: string): string {
  const latin = `translate(lower(normalize(${column}, NFKD)), '${D_STROKE}${LATIN_MARKS}', 'dd')`;
  return `translate(normalize(${latin}, NFC), '${HIRAGANA}', '${KATAKANA}')`;
}

/**
 * For a query that is not blank: `where` asks for every typed word, in any order; `rank` is 0 for the name
 * as typed (accents count, case does not), 1 for a name that starts with the query, 2 for the rest.
 * The words are compared with strpos(), so %, _ and \ mean nothing special.
 */
export function nameSearch(column: string, query: string) {
  const typed = query.trim().replace(/\s+/g, " ");
  const all = foldText(typed).split(/\s+/).filter(Boolean);
  const words = [...new Set(all)].slice(0, MAX_WORDS);
  const folded = foldSql(column);

  const params: Record<string, string> = { nameExact: typed, namePhrase: all.join(" ") };
  words.forEach((word, i) => (params[`nameWord${i}`] = word));

  const asStored = (value: string) => `lower(normalize(${value}, NFC))`;
  const exact = `${asStored(column)} = ${asStored(":nameExact")}`;
  const startsWith = `strpos(${folded}, :namePhrase) = 1`;

  return {
    where: words.map((_, i) => `strpos(${folded}, :nameWord${i}) > 0`).join(" AND "),
    rank: `CASE WHEN ${exact} THEN 0 WHEN ${startsWith} THEN 1 ELSE 2 END`,
    /** For picking one food: a name with the query as typed, accents included, comes before the others. */
    pickRank:
      `CASE WHEN ${exact} THEN 0 WHEN strpos(${asStored(column)}, ${asStored(":nameExact")}) > 0 THEN 1 ` +
      `WHEN ${startsWith} THEN 2 ELSE 3 END`,
    params,
  };
}
