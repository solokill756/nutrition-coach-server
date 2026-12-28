/**
 * Name search that ignores case, Vietnamese accents, hiragana vs katakana and full vs half width.
 * The column is folded in SQL and the typed words here, step for step the same way.
 * Only built-in functions are used (normalize() needs PostgreSQL 13 and a UTF8 database), so no extension.
 */

const range = (first: number, last: number) =>
  Array.from({ length: last - first + 1 }, (_, i) => String.fromCharCode(first + i)).join("");

/** đ is a letter of its own that Unicode does not split, unlike the other Vietnamese letters. */
const D_STROKE = "đĐ";
/**
 * The accent marks of Vietnamese, European and romanised Japanese names: grave, acute, circumflex, tilde, macron,
 * breve, dot above, diaeresis, hook above, ring, double acute, caron, horn, dot below, cedilla, ogonek.
 * The voiced marks of kana are not among them and stay.
 */
const LATIN_MARKS = String.fromCharCode(
  0x300, 0x301, 0x302, 0x303, 0x304, 0x306, 0x307, 0x308, 0x309, 0x30a, 0x30b, 0x30c, 0x31b, 0x323, 0x327, 0x328,
);
/** Hiragana and its two iteration marks; katakana is 0x60 further on. */
const HIRAGANA = range(0x3041, 0x3096) + range(0x309d, 0x309e);
const KATAKANA = Array.from(HIRAGANA, (c) => String.fromCharCode(c.charCodeAt(0) + 0x60)).join("");

/** Between the words of a name, after NFKD made the full-width ones ASCII. */
const SEPARATORS = '|()[],;:/.-+&"%、・「」';
/** The five tone marks after or before the second vowel of "hoà" and "hòa", which are the same word. */
const TONE_LAST = /([ou])([aey])([\u0300\u0301\u0303\u0309\u0323])/;
const TONE_FIRST = /([ou])([\u0300\u0301\u0303\u0309\u0323])([aey])/;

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

/** Accents count and case does not; composed and decomposed letters are the same. */
const asStored = (value: string) => value.normalize("NFC").toLowerCase();
const asStoredSql = (value: string) => `lower(normalize(${value}, NFC))`;

/** With its accents, in lower case and with a space for whatever stands between words. */
const spaced = (text: string) =>
  Array.from(text.normalize("NFKD").toLowerCase().normalize("NFC"), (c) => (SEPARATORS.includes(c) ? " " : c)).join("");
/** Đ is named because lower() leaves it in a database with the C locale. */
const spacedSql = (value: string) =>
  `translate(normalize(lower(normalize(${value}, NFKD)), NFC), 'Đ${SEPARATORS}', 'đ${" ".repeat(SEPARATORS.length)}')`;

/** The word with its tone mark on the other vowel, if it can stand there. */
function otherSpelling(word: string): string | null {
  const split = word.normalize("NFD");
  const other = split.replace(TONE_LAST.test(split) ? TONE_LAST : TONE_FIRST, "$1$3$2");
  return other === split ? null : other;
}

/** One letter is too little to search by, but one kanji is a whole word: 卵, 鮭, 塩. */
export const isNameToSearch = (name: string): boolean => name.trim().length > 1 || /\p{Script=Han}/u.test(name);

const tidy = (query: string) => query.trim().replace(/\s+/g, " ");

/**
 * Conditions on a name column and, if given, a column with more names of the same thing between bars: |rice|gohan|.
 * That column may be null.
 */
function nameSql(column: string, names?: string) {
  const all = names ? `concat_ws(' ', ${column}, ${names})` : column;
  const either = (onColumn: string, onNames: (sql: string) => string, fold: (sql: string) => string) =>
    names ? `(${onColumn} OR ${onNames(fold(names))})` : onColumn;
  const exact = asStoredSql(":nameExact");
  return {
    all,
    /** The whole name as typed. */
    isName: either(`${asStoredSql(column)} = ${exact}`, (sql) => `strpos(${sql}, '|' || ${exact} || '|') > 0`, asStoredSql),
    /** As typed, somewhere in it. */
    hasPhrase: `strpos(${asStoredSql(all)}, ${exact}) > 0`,
    /** At the start of a name; `fold` and `phrase` say whether accents count. */
    startsWith: (fold: (sql: string) => string, phrase: string) =>
      either(`strpos(${fold(column)}, ${phrase}) = 1`, (sql) => `strpos(${sql}, '|' || ${phrase}) > 0`, fold),
  };
}

function hasAccents(text: string): boolean {
  const split = text.normalize("NFD");
  return /[đĐ]/.test(split) || split.search(marks) >= 0;
}

/**
 * For picking one food without a person looking: only a name holding the whole query, accents included.
 * `rank` puts the exact name first, then names that start with the query. See `nameSql` for `names`.
 */
export function phraseSearch(column: string, names: string, query: string) {
  const typed = tidy(query);
  const { isName, hasPhrase, startsWith } = nameSql(column, names);
  return {
    where: hasPhrase,
    rank: `CASE WHEN ${isName} THEN 0 WHEN ${startsWith(asStoredSql, asStoredSql(":nameExact"))} THEN 1 ELSE 2 END`,
    params: { nameExact: typed },
    isExact: (name: string, otherNames: string | null) =>
      asStored(name) === asStored(typed) || asStored(otherNames ?? "").includes(`|${asStored(typed)}|`),
  };
}

/**
 * For a list, and a query that is not blank: `where` asks for every typed word, in any order. A typed word with accents
 * has to be a word of the name (the last one may still be unfinished), with the same accents or with none at all:
 * "phở" finds "Phở bò" and "Pho bo", but not "phô mai". `rank` puts first the exact name, then, if the query has
 * accents, names holding it with them (whole words first), then names holding all its words with them, then names that
 * start with it.
 * The words are compared with strpos(), so %, _ and \ mean nothing special.
 * See `nameSql` for `names`.
 */
export function nameSearch(column: string, query: string, names?: string) {
  const typed = tidy(query);
  const all = foldText(typed).split(/\s+/).filter(Boolean);
  const words = [...new Set(all)].slice(0, MAX_WORDS);
  const { all: searched, isName, hasPhrase, startsWith } = nameSql(column, names);
  const folded = foldSql(searched);

  const params: Record<string, string> = { nameExact: typed, namePhrase: all.join(" ") };
  words.forEach((word, i) => (params[`nameWord${i}`] = word));

  const conditions = words.map((_, i) => `strpos(${folded}, :nameWord${i}) > 0`);
  const ranks = [isName];
  const typedWords = typed.split(" ").filter((word) => spaced(foldText(word)).trim()).slice(0, MAX_WORDS);
  if (hasAccents(typed) && typedWords.length > 0) {
    const name = `' ' || ${spacedSql(searched)} || ' '`;
    const has = (param: string, word: string, end: string) => {
      params[param] = ` ${spaced(word)}${end}`;
      return `strpos(${name}, :${param}) > 0`;
    };
    const asTyped = typedWords.map((word, i) => {
      const end = i === typedWords.length - 1 ? "" : " ";
      const other = otherSpelling(word);
      const same = has(`nameTyped${i}`, word, end);
      return other ? `(${same} OR ${has(`nameOther${i}`, other, end)})` : same;
    });
    typedWords.forEach((word, i) => {
      if (hasAccents(word)) conditions.push(`(${asTyped[i]} OR ${has(`nameBare${i}`, foldText(word), " ")})`);
    });
    ranks.push(has("nameTyped", typed, " "), hasPhrase, asTyped.join(" AND "));
  }
  ranks.push(startsWith(foldSql, ":namePhrase"));

  return {
    // A lone accent mark folds to nothing and names no food.
    where: conditions.join(" AND ") || "1 = 0",
    rank: `CASE ${ranks.map((when, i) => `WHEN ${when} THEN ${i}`).join(" ")} ELSE ${ranks.length} END`,
    params,
  };
}
