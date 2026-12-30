// A table comes out of a PDF as one line of words: "Labour Parts 1 Before 1 January 2025 30 days 6 months". The words and the figures are on the page, and a model
// still put "6 months" under Labour (measured 2026-12-30, question M11). Code can count the columns: as many column names as each row has figures side by side.
import { datesIn, repairDates } from "./labels.ts";
import type { Chunk } from "./types.ts";

const VALUE = "(?:\\d+ (?:business |working )?(?:day|week|month|year|hour)s?|[$€£]\\d[\\d,.]*\\d|[$€£]\\d)";
const SIDE_BY_SIDE = new RegExp(`${VALUE}(?: ${VALUE})+(?![\\w-])`, "g"), ONE = new RegExp(VALUE, "g");
export type Row = { /** The words of the row before its figures. */ name: string; cells: { column: string; value: string }[]; from: number; to: number };

/** The rows that have two figures or more side by side, each figure with the name of its column. A row whose column names cannot be told is left out: nothing is guessed. */
export function rowsOf(pageText: string): Row[] {
  const text = pageText.replace(/\s+/g, " ").trim(), rows: Row[] = [];
  let names: string[] = [], end = 0;
  for (const m of text.matchAll(SIDE_BY_SIDE)) {
    const values = m[0].match(ONE)!, before = text.slice(end, m.index), sameTable = names.length === values.length && !/[.!?:](?: |$)/.test(before);
    let name = before;
    if (!sameTable) {
      // The names are words with a capital letter side by side, exactly one for each figure, then the row's own words: "... completed Labour Parts 1 Before". With more
      // of them in a run ("Visit Home Business Weekday visit") nobody can tell where the names end, so the table is left alone.
      const line = before.split(/[.!?:] /).at(-1)!, heads = [...line.matchAll(new RegExp(`(?<!\\p{Lu}\\p{Ll}* |[\\p{L}\\p{N}-])\\p{Lu}\\p{Ll}+(?: \\p{Lu}\\p{Ll}+){${values.length - 1}}(?= [\\p{Ll}\\d(])`, "gu"))].at(-1);
      names = heads ? heads[0].split(" ") : [];
      name = heads ? line.slice(heads.index + heads[0].length) : "";
    }
    end = m.index + m[0].length;
    if (names.length === values.length && name.trim()) rows.push({ name: name.trim(), cells: values.map((value, i) => ({ column: names[i]!, value })), from: end - m[0].length - name.trim().length - 1, to: end });
  }
  return rows;
}
const inWords = (r: Row) => r.cells.map((c) => `${c.column} ${c.value}`).join(", ");

/** The rows whose own dates hold for the day of the repair in the question (for every one of them, when it names more), for the model to read with their column names. */
export function rowsForTheDate(question: string, chunks: Chunk[], today: Date): string[] {
  const asked = repairDates(question, today);
  if (asked.length === 0) return [];
  return chunks.flatMap((c) => rowsOf(c.text).filter((r) => datesIn(r.name, today).some((d) => asked.every((a) => a.from !== "0000" && a.from >= d.from && a.until <= d.until))).map((r) => `${c.id}: "${r.name} ${r.cells.map((x) => x.value).join(" ")}" means ${inWords(r)}`));
}

const flat = (t: string) => t.replace(/\s+/g, " ").trim(), literal = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const SPELT = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
/** The ways a sentence may write a figure of the page: "6 months", "a 6-month warranty", "six months"; and twelve months are a year. */
function written(value: string): RegExp {
  const m = /^(\d+) (?:business |working )?(day|week|month|year|hour)s?$/.exec(value);
  if (!m) return new RegExp(`${literal(value)}(?![\\d]|[.,]\\d)`);
  const n = Number(m[1]), as = (k: number, unit: string) => `(?:${[String(k), SPELT[k], ...(k === 1 ? ["an?"] : [])].filter(Boolean).join("|")})[ -](?:business |working )?${unit}s?`;
  return new RegExp(`(?<![\\d.,])\\b(?:${[as(n, m[2]!), ...(m[2] === "month" && n % 12 === 0 ? [as(n / 12, "year")] : [])].join("|")})\\b`, "i");
}
const DENIED = /\b(?:not|never|no|no longer)\b|n['’]t\b/i;
/** The few words that may stand between a name and its figure when a sentence plainly gives the one to the other: "labour is covered for 6 months", "6 months of cover for labour". Anything else
 *  ("parts are covered now because the 90 days are up", "after 30 days only parts") is not read: a list of exceptions was tried first and never ended. */
const LINK = "(?:is|are|was|were|has|had|have|be|covered|cover|coverage|warranty|warranties|guarantee|guaranteed|period|lasts?|lasted|runs?|ran|gets?|got|comes?|came|for|of|on|at|a|an|the|full|up to|we|you|fitted|work)";
const given = (column: string, value: string) => new RegExp(`(?<![\\p{L}\\p{N}])${column}(?![\\p{L}\\p{N}])[:=]?(?: ${LINK})*[:=]? ${value}(?! (?:longer|more|extra|later|further)\\b)|${value}(?: (?:warranty|cover|coverage|guarantee|is|was))*(?: (?:for|on|of))+(?: (?:the|our|your|all))* ${column}(?![\\p{L}\\p{N}])|${value} ${column} (?:warranty|cover|guarantee)`, "iu");

/**
 * What a sentence puts under the wrong column of the rows it quotes, or null. Each piece of the sentence that plainly gives one figure to one column is looked at, and it is wrong only
 * when no quoted row, and no other quote, gives that figure to that column: a right answer that is refused is lost to the visitor, so whatever is unclear passes.
 */
export function wrongColumn(said: string, quotes: { quote: string; pageText: string }[]): string | null {
  const rows: Row[] = [], others: string[] = [];
  for (const { quote, pageText } of quotes) {
    const text = flat(pageText), q = flat(quote), at = text.toLowerCase().indexOf(q.toLowerCase()), hit = at < 0 ? [] : rowsOf(pageText).filter((r) => r.from < at + q.length && r.to > at);
    if (hit.length > 0) rows.push(...hit); else others.push(q);
  }
  if (rows.length === 0) return null;
  const cells = rows.flatMap((r) => r.cells), distinct = (l: string[]) => [...new Set(l)];
  const columns = distinct(cells.map((c) => c.column)), values = distinct(cells.map((c) => c.value));
  const asWritten = (column: string) => literal(column).replace(/^Labour$/, "Labou?r"), named = (t: string, column: string) => new RegExp(`(?<![\\p{L}\\p{N}])${asWritten(column)}(?![\\p{L}\\p{N}])`, "iu").test(t);
  // "Labour and parts are covered for 12 months" gives one figure to both names: it is not a figure for the one that stands last.
  const either = `(?:${columns.map(asWritten).join("|")})`, both = new RegExp(`(?<![\\p{L}\\p{N}])${either}(?:,? (?:and|or|&) |, | ?/ ?)(?:the |our |your )?${either}(?![\\p{L}\\p{N}])`, "giu");
  const pieces = said.replace(/["“”]/g, "").replace(both, "both").split(/[,;\n]|\. |\b(?:and|but|while|whereas|with)\b/).map((piece) => ({ piece, columns: columns.filter((c) => named(piece, c)), values: values.filter((v) => written(v).test(piece)) }));
  // "Labour and parts 30 days and 6 months": the names stand together and so do the figures, and that order is not read here.
  if (pieces.some((p) => p.columns.length > 0 && p.values.length === 0) && pieces.some((p) => p.values.length > 0 && p.columns.length === 0)) return null;
  for (const p of pieces) {
    if (p.columns.length !== 1 || p.values.length !== 1 || DENIED.test(p.piece) || !given(asWritten(p.columns[0]!), written(p.values[0]!).source).test(p.piece)) continue;
    const [column, value] = [p.columns[0]!, p.values[0]!];
    if (cells.some((c) => c.column === column && c.value === value) || others.some((q) => written(value).test(q))) continue;
    return `it puts a figure under the wrong column: ${distinct(rows.map((r) => `"${r.name}" means ${inWords(r)}`)).join("; ")}`;
  }
  return null;
}
