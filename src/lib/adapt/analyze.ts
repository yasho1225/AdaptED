/**
 * Deterministic analysis of an original assignment. Runs on both client and
 * server: it powers the Barrier Lens, the before/after metrics, the question
 * inventory the AI must preserve, and the offline engine.
 */
import type { Barrier, NeedId, TextMetrics } from "./types";

export interface ParsedQuestion {
  /** Label as written in the original ("1", "2b", "Q3"), normalized */
  label: string;
  text: string;
  choices: string[];
  /** Only introduces the lettered questions after it ("3." before "3a" and "3b"), so it has no answer of its own. */
  stem?: boolean;
  /** Place in `parts` of the part it stands in. */
  part?: number;
  /** Answered with a letter from the part's options, or with true or false. */
  kind?: "match" | "truefalse";
}

/** A headed part of the worksheet: "Part A: Vocabulary", or just "Vocabulary" above some questions. */
export interface ParsedPart {
  heading: string;
  /** "A" for "Part A" or "Part 1"; nothing for a plain heading. */
  letter?: string;
  directions: string[];
  /** The second column of a matching exercise: "A. makes energy for the cell" */
  options?: string[];
}

export interface ParsedAssignment {
  title: string | null;
  passages: string[];
  /** Directions for the whole worksheet; those of one part stand in `parts`. */
  directions: string[];
  parts: ParsedPart[];
  questions: ParsedQuestion[];
}

/** Verbs that ask the student to make something, so an assignment with no numbers still has a task in it. */
const TASK_WORDS = "\\b(explain|describe|write|compare|contrast|summarize|analyze|discuss|solve|calculate|find|draw|create|design|define|list|identify|argue|evaluate|research|complete)\\b";
const TASK = new RegExp(TASK_WORDS, "i");
/** "1. …", "2) …", "Q3 …", "Question 4: …", "#5 …". Without a dot, only a Q or # makes a number a label. */
const QUESTION_LINE = /^\s*(?:(?:(?:Q(?:uestion)?|Problem|Exercise)\.?\s*#?|#)\s*(\d{1,2})(?:\s*[.):\-–—]+\s*|\s+)|\(?(\d{1,2})\s*[.):](?:\s+|(?=[A-Za-z_])))(.*\S)\s*$/i;
/** The label alone on its line, with the question under it. */
const LONE_LABEL = /^\s*(?:(?:Q(?:uestion)?|Problem|Exercise)\.?\s*#?\s*\d{1,2}\s*[.):]?|\d{1,2}\s*[.)])\s*$/i;
/** "BONUS: …", "Extra credit - …", "Challenge question: …" */
const BONUS_LINE = /^\s*(bonus|extra credit|challenge|extension)(?:\s+(?:question|problem|task))?\s*(?:\([^)]*\)\s*)?[:.\-–—]\s*(.+)$/i;
/** "Part A: Vocabulary", "Section 2" */
const PART_LINE = /^\s*(?:part|section)\s+([A-H]|\d|I{1,3}|IV|V)\b\s*[:.\-–—]*\s*(.*)$/i;
/** A line after a finished question that gives the class something else to do, rather than carrying the question on. */
const NEW_TASK = /^\W*(answer|read|do|due|finish|study|bring|turn in|hand in|remember|don'?t forget|homework|extra credit|bonus|note|reminder)\b/i;
/** "II. Questions", "III. Map: Label England". Capitals only, so "i." stays a list. */
const ROMAN_LINE = /^\s*(I{1,3}|IV|VI{0,3}|IX|X)[.:)]\s+(\S.*)$/;
/** "Materials:", "Procedure:", "Analysis:" on a line of its own. */
const COLON_HEADING = /^(?!\s*(?:directions?|instructions?|task|to do)\b)\s*[A-Z][\w'&,/ -]{1,40}:\s*$/i;
/** Parts whose numbered lines are things to do, not questions to answer. */
const STEPS_PART = /\b(procedure|steps|methods?|materials|what to do|how to)\b/i;
/** A line that starts a different exercise, even right under a question. */
const NEW_EXERCISE = /^(on the back|add|match|put|order|number|arrange|sort|shade|sketch|rewrite|fix|tell me|label|circle|underline|fill in|complete|choose the|write (?:a|an|the letter|true)|draw)\b/i;
/** Verbs of an exercise that stands alone. Wider than TASK, for lines already known to be instructions. */
const EXERCISE = new RegExp(`${TASK_WORDS.slice(0, -3)}|label|put|order|number|arrange|sort|color|colour|match|circle|underline|fill|add|shade|fix|pick|correct|rewrite|tell me|sketch|rank)\\b`, "i");
/** How a question opens: enough to know one that has no number. */
const ASKING = /^["“¿]?(what|why|how|who|whose|whom|where|when|which|do|does|did|is|are|was|were|can|could|would|should|will|have|has|if|in what|at what|to what)\b/i;
/** "Your story should have:", "Be sure to include:" */
const LISTS_NEEDS = /\b(should|must|needs?|includes?|have|has|remember|sure)\b/i;
const TRUE_FALSE = /\btrue\s*(?:or|\/|,)?\s*false\b|\bT\s*(?:\/|or)\s*F\b|^T\s+F\b|\sT\s+F\s*$/i;
export const isTrueFalseText = (text: string) => TRUE_FALSE.test(text);
/** Room to write a word or number inside a sentence. */
export const BLANK = /_{2,}|\.{5,}|…{2,}/g;
/** "Directions:", "Instructions:" and the like, in front of what to do. */
const DIRECTION_PREFIX = /^(?:directions?|instructions?|(?:your )?task|to do|(?:writing )?prompt|assignment)\s*[:\-–—]\s*/i;
/** Lines that only hold room to write: "________", "......". */
const ANSWER_LINE = /^[\s_.·…-]*$/;
/** A bulleted question or task. */
const BULLET = /^\s*(?:[-•*◦▪→]|[-=]?>)\s+/;
const SUB_LINE = /^\s*\(?([a-h]|i{1,3}|iv|vi{0,3})[.)]\s+(.+)$/i;
const CHOICE_LINE = /^\s*\(?([A-Ea-e])[.)]\s+(.+)$/;
const IMPERATIVE =
  /^(annotate|reread|mark|read|answer|explain|describe|write|list|name|complete|use|show|draw|label|compare|contrast|identify|define|discuss|summarize|solve|find|calculate|circle|underline|highlight|choose|select|match|fill|look|listen|watch|think|work|turn|underline|analyze|support|cite|create|make|record|review|check|tell|give|include|be sure|remember|on the back|add|put|order|number|arrange|sort|color|follow|study|copy|graph|round|simplify|estimate|predict|don't forget|true or false|shade|fix|pick|correct|rewrite|tell|think about|sketch|rank)\b|^(?:then|next|first|after that|when you finish|after you read|before you (?:start|begin|read))\b,?\s+(?:annotate|read|mark|answer|explain|describe|write|list|name|complete|show|draw|label|compare|identify|define|discuss|summarize|solve|find|calculate|circle|underline|highlight|choose|match|fill|check|turn in|hand in|be sure)\b/i;

export function normalize(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\t/g, " ");
}

/** Dots that don't end a sentence: "Dr. Smith", "vs. Brown", "John F. Kennedy". */
const ABBREVIATION = /\b(Dr|Mr|Mrs|Ms|Mx|Prof|St|Mt|vs|e\.g|i\.e|U\.S|Jr|Sr|Gen|Col|Capt|Lt|Sgt|Sen|Rep|Gov|Pres|Fig|pp?|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)(?=\. \d)|No(?=\. \d)|Vol|approx)\.(?=\s)/g;
const INITIAL = /(?<=\b[A-Z][a-z]+ )([A-Z])\.(?= (?!The|This|That|These|It|He|She|They|We|You|In|An?\b)[A-Z][a-z])/g;

export function splitSentences(text: string): string[] {
  return text
    .replace(/\s+/g, " ")
    .replace(ABBREVIATION, "$1\u2024")
    .replace(INITIAL, "$1\u2024")
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"(¿¡])/)
    .map((s) => s.replace(/\u2024/g, ".").trim())
    .filter(Boolean);
}

export function words(text: string): string[] {
  return text.match(/[A-Za-zÀ-ÿ'’-]+|\d+(?:[.,]\d+)?/g) ?? [];
}

const ENGLISH = new Set("the a an of to and in is are was were what why how which who where when for on with that this do does did your you it as by from or read write answer each".split(" "));
const FOREIGN = new Set("el la los las de del que y en un una es son por para con qué cómo cuál dónde lee responde le les des et est sont pour dans quel quelle pourquoi der die das und ist ein eine nicht wie warum il di che".split(" "));

/** False when the worksheet is clearly written in another language. Short or number-only text counts as English. */
export function looksEnglish(text: string): boolean {
  const all = words(text.toLowerCase()).filter((w) => /[a-zà-ÿ]/.test(w));
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  if (letters > 40 && (text.match(/[A-Za-zÀ-ÿ]/g) ?? []).length < letters / 2) return false;
  if (all.length < 8) return true;
  const english = all.filter((w) => ENGLISH.has(w)).length;
  const foreign = all.filter((w) => FOREIGN.has(w)).length;
  return foreign <= english || foreign / all.length < 0.12;
}

/** Heuristic English syllable counter (good enough for readability estimates). */
export function countSyllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const stripped = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
  const groups = stripped.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups?.length ?? 1);
}

const ONSETS = new Set([
  "bl", "br", "ch", "cl", "cr", "dr", "fl", "fr", "gl", "gr", "ph", "pl", "pr", "sh", "th", "tr", "tw", "wh", "wr",
  "chr", "sch", "scr", "shr", "spl", "spr", "str", "thr",
]);

/** Split a word into readable syllable chunks joined by middle dots (onset-maximization heuristic). */
export function syllabify(word: string): string {
  const w = word.trim();
  const lower = w.toLowerCase();
  if (w.length < 5 || /[^a-z]/.test(lower)) return w;
  const groups: { start: number; end: number }[] = [];
  const re = /[aeiou]+y?|(?<=[^aeiou])y/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(lower))) groups.push({ start: m.index, end: m.index + m[0].length });
  if (groups.length && groups[0].start === 0 && lower[0] === "y") groups.shift();
  const last = groups[groups.length - 1];
  if (groups.length > 1 && last) {
    const tail = lower.slice(last.start);
    const before = lower[last.start - 1] ?? "";
    const silentE = tail === "e" && !/[^aeiou]le$/.test(lower);
    const silentEd = /^e[ds]$/.test(tail) && !/[td]/.test(before) && !(tail === "es" && /[sxz]|ch|sh/.test(lower.slice(last.start - 2, last.start)));
    if (silentE || silentEd) groups.pop();
  }
  if (groups.length < 2) return w;
  const cuts: number[] = [];
  for (let i = 0; i < groups.length - 1; i++) {
    const cStart = groups[i].end;
    const cEnd = groups[i + 1].start;
    const cluster = lower.slice(cStart, cEnd);
    if (cluster.length === 0) {
      cuts.push(cEnd);
    } else if (cluster.length === 1) {
      cuts.push(cluster === "x" ? cEnd : cStart);
    } else {
      let cut = cEnd - 1;
      for (let k = Math.min(3, cluster.length); k >= 2; k--) {
        const suffix = cluster.slice(cluster.length - k);
        if (ONSETS.has(suffix)) {
          cut = cEnd - k;
          break;
        }
      }
      if (cluster.endsWith("ck") || cluster === "ng") cut = cEnd;
      cuts.push(cut);
    }
  }
  const parts: string[] = [];
  let prev = 0;
  cuts.forEach((c) => {
    if (c > prev && c < w.length) {
      parts.push(w.slice(prev, c));
      prev = c;
    }
  });
  parts.push(w.slice(prev));
  return parts.join("·");
}

export function computeMetrics(text: string): TextMetrics {
  const prepared = text
    .replace(/\b(a\.m|p\.m|e\.g|i\.e|etc|Mr|Ms|Mrs|Dr|vs)\./gi, (x) => x.replace(/\./g, ""))
    .replace(/\n\s*\n/g, ". ")
    .replace(/\n/g, " ")
    .replace(/\.\s*\./g, ".");
  const sentences = splitSentences(prepared);
  const allWords = words(text).filter((w) => /[A-Za-zÀ-ÿ]/.test(w));
  const wordCount = allWords.length;
  const sentenceCount = Math.max(1, sentences.length);
  const syllables = allWords.reduce((sum, w) => sum + countSyllables(w), 0);
  const longWords = allWords.filter((w) => countSyllables(w) >= 3).length;
  const longest = sentences.reduce((max, s) => Math.max(max, words(s).length), 0);
  const avg = wordCount / sentenceCount;
  const grade = wordCount === 0 ? 0 : 0.39 * avg + 11.8 * (syllables / wordCount) - 15.59;
  return {
    words: wordCount,
    sentences: sentences.length,
    avgSentenceLength: Math.round(avg * 10) / 10,
    longestSentence: longest,
    gradeLevel: Math.max(0, Math.round(grade * 10) / 10),
    longWordsPct: wordCount ? Math.round((longWords / wordCount) * 100) : 0,
  };
}

const ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
/** A row of a matching exercise in two columns: "1. nucleus     A. makes energy" */
const MATCH_ROW = /^\s*\d{1,2}\s*[.)]\s+\S.*? {2,}\(?[A-Za-z][.)]\s+\S/;

function looksLikeChoices(lines: string[], parent: string): boolean {
  if (lines.length < 2 || lines.length > 8) return false;
  if (!lines.every((l) => words(l).length <= 14)) return false;
  if (/choose|select|circle|which|pick/i.test(parent)) return true;
  // "a) Define … b) Why …?" are questions of their own.
  const bare = lines.map((l) => l.replace(/^\s*\(?(?:[A-Ha-h]|i{1,3}|iv|v)[.)]\s*/, ""));
  if (/^\s*\(?i[.)]/.test(lines[0])) return false;
  if (bare.some((l) => /\?\s*$/.test(l) || (IMPERATIVE.test(l) && TASK.test(l)))) return false;
  const capital = lines.every((l) => /^\s*\(?[A-H][.)]/.test(l));
  return capital || /\?\s*$/.test(parent) || new RegExp(BLANK.source).test(parent) || !IMPERATIVE.test(parent);
}

/** "2. The capital is: a) Paris b) Rome c) Bern" on one line: puts each choice on its own line. */
export function splitInlineChoices(line: string): string[] {
  // "i) … ii) … iii) …"
  const roman = [...line.matchAll(/(?:^|(?<=\s))\(?(i{1,3}|iv|v)[.)]\s+(?=\S)/g)];
  if (roman.length > 1 && roman.every((m, i) => m[1] === ["i", "ii", "iii", "iv", "v"][i])) return [0, ...roman.map((m) => m.index).filter((i) => i > 0)].map((c, i, cuts) => line.slice(c, cuts[i + 1]).trim()).filter(Boolean);
  const at: number[] = [];
  let first = "";
  for (const m of line.matchAll(/(?:^|(?<=\s))\(?([A-Ha-h])([.)])\s*(?=\S)/g)) {
    const code = m[1].charCodeAt(0);
    if (!at.length) {
      if (!/a/i.test(m[1])) continue;
      first = m[1] + m[2];
    } else if (code !== first.charCodeAt(0) + at.length || m[2] !== first[1]) continue;
    at.push(m.index);
  }
  // "A. Smith and B. Jones" also has an A. and a B., so dots need three in a row.
  if (at.length < (first[1] === "." ? 3 : 2)) return [line];
  return [0, ...at.filter((i) => i > 0)].map((c, i, cuts) => line.slice(c, cuts[i + 1]).trim()).filter(Boolean);
}

/**
 * Takes the "Name: ____ Date: ____" fields off a line, which leaves the title when they share one.
 * Only fields with room to write count, or a line that is nothing but fields.
 */
const FIELD = /(?:student\s*)?\b(?:name|date|class|period|teacher|hour|block|score|grade)\s*[:#：]?\s*(?:_{2,}|\.{5,})(?:\s*\/\s*[_\d]+)*/gi;

/**
 * Pasted text often loses its line breaks: "…into clouds. 1. What makes water evaporate? 2. Where…".
 * Puts each question back on its own line when a line holds the numbers 1, 2, … in order.
 */
export function splitInlineQuestions(line: string): string[] {
  // Two columns: "1. What is a delta?        2. Where is it?"
  if (/^\s*\d{1,2}[.)]/.test(line) && / {3,}\d{1,2}[.)]\s/.test(line)) return line.split(/ {3,}(?=\d{1,2}[.)]\s)/).map((l) => l.trim());
  const at: number[] = [];
  let want = 1;
  for (const m of line.matchAll(/(?:^|(?<=[.?!:)_]\s{1,3}))(\d{1,2})[.)]\s*(?=[A-Z"“_¿¡])/g)) {
    if (at.length === 0) want = Number(m[1]);
    if (Number(m[1]) !== want) continue;
    at.push(m.index);
    want++;
  }
  // "q1. whats a cell q2. draw one": here the q marks the question, so it needs no capital after it.
  if (at.length < 2) {
    const q = [...line.matchAll(/(?:^|(?<=\s))q(?:uestion)?\s*(\d{1,2})[.):]?\s+(?=\S)/gi)];
    if (q.length < 2 || q.some((m, i) => Number(m[1]) !== Number(q[0][1]) + i)) return [line];
    at.splice(0, at.length, ...q.map((m) => m.index));
  }
  const cuts = at[0] === 0 ? at : [0, ...at];
  return cuts.map((c, i) => line.slice(c, cuts[i + 1]).trim()).filter(Boolean);
}

/** True for "As we discussed, … Annotate the text, then answer the questions.": background, then what to do with this page. */
function isIntro(sentences: string[]): boolean {
  const told = sentences.map((s) => IMPERATIVE.test(s));
  const first = told.indexOf(true);
  // The directions come last and in one run, and speak of the page. "Look at a slice of bread" in a reading doesn't.
  return first >= 0 && told.slice(first).every(Boolean) && sentences.slice(first).some((s) => /\b(text|passage|questions?|answers?|sentences|below|evidence|your work|worksheet|problems?|paragraph|page|claims?|essay)\b/i.test(s));
}

/** Split an assignment into title, passages, directions and an ordered question inventory. */
export function parseAssignment(raw: string): ParsedAssignment {
  // Columns stay apart, and the room to write in front of a number ("___ 1. nucleus") goes.
  const text = normalize(raw.replace(/\t/g, "   ")).trim();
  const lines = text
    .split("\n")
    .map((l) => l.replace(/^\s*(?:_{1,}|\(\s*\)|\[\s*\])\s*(?=(?:\d{1,2}|[A-Ha-h])\s*[.)])/, ""))
    // A label with nothing after it belongs to the line below.
    .reduce<string[]>((out, l) => {
      const prev = out[out.length - 1];
      if (prev !== undefined && LONE_LABEL.test(prev)) {
        if (l.trim()) out[out.length - 1] = `${prev.trim()} ${l.trim()}`;
      } else out.push(l);
      return out;
    }, [])
    .flatMap(splitInlineQuestions)
    .flatMap((l) => (MATCH_ROW.test(l) ? [l] : splitInlineChoices(l)));
  const matching = lines.filter((l) => MATCH_ROW.test(l)).length > 1;
  const questions: ParsedQuestion[] = [];
  const passages: string[] = [];
  const directions: string[] = [];
  const parts: ParsedPart[] = [];
  /** A short line that may head the questions, or the reading, that comes next. */
  let heading: string | null = null;
  let title: string | null = null;
  let paragraph: string[] = [];

  /** Directions so far, with how many questions came before each. */
  const given: { text: string; list: string[]; after: number; part: number }[] = [];
  /** Where the last poem or table ended, so its next verse joins it. */
  let verse = -1;
  const openPart = () => {
    if (!heading) return;
    parts.push({ heading, directions: [] });
    heading = null;
  };
  const ask = (q: ParsedQuestion) => {
    openPart();
    questions.push(parts.length && q.label !== "Bonus" ? { ...q, part: parts.length - 1 } : q);
  };

  const flushParagraph = () => {
    // "The Nile" on the line right above "The Nile is the longest river…" is a heading, not the start of the sentence.
    // "Grammar" with "Fix the sentences below." right under it.
    if (paragraph.length > 1 && words(paragraph[0]).length <= 4 && /^[A-Z][^.?!:;,]*$/.test(paragraph[0]) && !IMPERATIVE.test(paragraph[0]) && IMPERATIVE.test(paragraph[1]) && (title !== null || passages.length || questions.length)) {
      if (heading) passages.push(heading);
      heading = paragraph[0];
      paragraph = paragraph.slice(1);
    }
    const block = paragraph;
    const [head, body] = paragraph;
    if (body && words(head).length <= 6 && !/[.?!:;,"–—-]$/.test(head) && /^[A-Z]/.test(head) && /^[A-Z]/.test(body) && words(body).length >= 8) paragraph[0] = `${head}:`;
    const whole = paragraph.join(" ").trim();
    paragraph = [];
    const labelled = DIRECTION_PREFIX.test(whole);
    let p = whole.replace(DIRECTION_PREFIX, "");
    if (!p) return;
    const headed = heading && !(labelled || IMPERATIVE.test(p));
    if (headed) {
      p = `${heading}: ${p}`;
    }
    const toDirections = (d: string) => {
      const part = heading ? -1 : parts.length - 1;
      const list = part >= 0 ? parts[part].directions : directions;
      list.push(d);
      given.push({ text: d, list, after: questions.length, part });
    };
    if (block.length > 1 && /:$/.test(block[0].trim()) && block.slice(1).every((l) => BULLET.test(l)) && LISTS_NEEDS.test(block[0])) {
      toDirections(`${block[0].trim()} ${block.slice(1).map((l) => l.replace(BULLET, "").trim()).join("; ")}.`);
      return;
    }
    // Poems, tables and lists keep their lines.
    const table = block.length > 1 && block.filter((l) => /\S\s*\|\s*\S|\S {3,}\S/.test(l)).length >= block.length - 1;
    const short = block.length > 1 && block.every((l) => l.length <= 55) && block.reduce((n, l) => n + l.length, 0) / block.length < 42;
    if (!labelled && (table || (short && !IMPERATIVE.test(p)))) {
      const kept = [...(heading ? [heading] : []), ...block.map((l) => l.replace(/(\S) {3,}(?=\S)/g, "$1 | "))].join("\n");
      heading = null;
      if (verse === passages.length && !table && passages.length) passages[passages.length - 1] += `\n\n${kept}`;
      else passages.push(kept);
      verse = table ? -1 : passages.length;
      return;
    }
    if (headed) heading = null;
    if (block.length === 1) p = p.replace(BULLET, "");
    // The line under a poem's title belongs to the poem.
    if (/^by [A-Z]/.test(p) && words(p).length <= 6) {
      passages.push(heading ? `${heading}\n${p.replace(`${heading}: `, "")}` : p);
      heading = null;
      verse = passages.length;
      return;
    }
    if ((labelled || /^(safety|note|reminder|remember|hint|important|materials)\s*:/i.test(p)) && words(p).length <= 80) {
      openPart();
      toDirections(p);
      return;
    }
    // "Vocabulary" on a line of its own, after the title.
    if (!headed && title !== null && words(p).length <= 6 && words(p).length > 0 && !/[.?!:;,"]$/.test(p) && !IMPERATIVE.test(p) && /^[A-Z\d]/.test(p)) {
      if (heading) passages.push(heading);
      heading = p;
      return;
    }
    if (IMPERATIVE.test(p) && words(p).length <= 40) openPart();
    const sentences = splitSentences(p);
    const firstSentence = sentences[0] ?? p;
    if (/^["“]/.test(p)) {
      passages.push(p);
    } else if (words(p).length <= 40 && IMPERATIVE.test(firstSentence) && sentences.filter((s) => IMPERATIVE.test(s)).length * 2 >= sentences.length) {
      toDirections(p);
    } else if (words(p).length <= 80 && !passages.length && isIntro(sentences)) {
      // A short intro mixing context and instructions: separate the two.
      const context = sentences.filter((s) => !IMPERATIVE.test(s));
      const instr = sentences.filter((s) => IMPERATIVE.test(s));
      if (context.length) passages.push(context.join(" "));
      if (instr.length) toDirections(instr.join(" "));
    } else {
      passages.push(p);
    }
  };

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();
    if (FIELD.test(line)) line = line.replace(FIELD, " ").replace(/^[\s|,;/_-]+|[\s|,;/_-]+$/g, "").trim();
    FIELD.lastIndex = 0;
    if (!line || ANSWER_LINE.test(line)) {
      flushParagraph();
      continue;
    }
    // Header fields on worksheets ("Name: ____", "Date:", "Period 3") are not content.
    if (/^(name|date)\s*[:：]?[\s_]*(date|name|class|period)\s*[:：]?[\s_]*$/i.test(line)) continue;
    if (/^(student\s*)?(name|date|class|period|teacher|hour|block)\s*[:#：]?\s*[_\s.\d]*$/i.test(line) || /^(name|date)\s*[:：]/i.test(line)) continue;

    if (title === null && !questions.length && !passages.length && !directions.length && !paragraph.length && /^(lab|unit|lesson|chapter|study guide|worksheet|quiz|topic)\b[^:]{0,20}:\s*\S/i.test(line) && words(line).length <= 16) {
      title = line;
      continue;
    }
    if (title === null && questions.length === 0 && passages.length === 0 && directions.length === 0 && paragraph.length === 0) {
      const wc = words(line).length;
      if (wc > 0 && wc <= 12 && !/[.?!]$/.test(line) && !QUESTION_LINE.test(line) && !SUB_LINE.test(line) && !ROMAN_LINE.test(line) && !PART_LINE.test(line) && !/^(?:Q(?:uestion)?\s*:|word (?:box|bank|list)\b)/i.test(line)) {
        title = line.replace(/[:\-–—]+$/, "").trim();
        continue;
      }
    }

    // "The Water Cycle. Water evaporates from…": a title that lost its line break.
    if (title === null && !questions.length && !passages.length && !directions.length && !paragraph.length) {
      const run = line.match(/^((?:[A-Z][\w'-]*|of|the|and|in|a|to|for)(?:\s+(?:[A-Z][\w'-]*|of|the|and|in|a|to|for)){1,6})\.\s+(?=[A-Z])/);
      if (run) {
        title = run[1];
        lines[i] = line.slice(run[0].length);
        i--;
        continue;
      }
    }

    const partLine = line.match(PART_LINE) ?? line.match(ROMAN_LINE);
    if (partLine && words(line).length <= 40) {
      flushParagraph();
      if (heading) passages.push(heading);
      heading = null;
      const n = Number(partLine[1]) || ROMANS.indexOf(partLine[1].toUpperCase()) + 1;
      // "Part B. Answer each question." names the part and says what to do in it.
      const [, named = "", tail = partLine[2]] = partLine[2].match(/^([^:.]{1,40}[:.])\s+(\S.*)$/) ?? [];
      const rest = tail.trim();
      const says = IMPERATIVE.test(rest) || words(rest).length > 8;
      parts.push({
        heading: (says ? line.slice(0, line.length - rest.length) : line).replace(/[\s:.\-–—]+$/, "") || named,
        letter: n ? String.fromCharCode(64 + n) : partLine[1].toUpperCase(),
        directions: [],
      });
      if (says) {
        const list = parts[parts.length - 1].directions;
        list.push(rest);
        given.push({ text: rest, list, after: questions.length, part: parts.length - 1 });
      }
      continue;
    }
    if (COLON_HEADING.test(line) && words(line).length <= 5 && title !== null && !(BULLET.test(lines[i + 1] ?? "") && LISTS_NEEDS.test(line))) {
      flushParagraph();
      if (heading) passages.push(heading);
      heading = line.replace(/:\s*$/, "").trim();
      continue;
    }
    // "A. Write each word twice", "B. …" with no question above them: each is a task of its own.
    const own = line.match(SUB_LINE);
    const lettered = (l: string | undefined) => !!l && SUB_LINE.test(l.trim());
    if (own && (IMPERATIVE.test(own[2]) || /\?\s*$/.test(own[2]) || lettered(lines[i + 1]) || lettered(lines[i - 1]))) {
      flushParagraph();
      ask({ label: own[1].toUpperCase(), text: own[2].trim(), choices: [] });
      continue;
    }

    // "Q: Name one way to stop it." with "A: ______" under it.
    if (/^A(?:ns(?:wer)?)?\s*[:.]\s*[_\s.]*$/i.test(line)) continue;
    const asks = line.match(/^Q(?:uestion)?\s*:\s*(\S.*)$/i);
    if (asks) {
      flushParagraph();
      ask({ label: `${questions.length + 1}`, text: asks[1], choices: [] });
      continue;
    }

    const q = line.match(QUESTION_LINE);
    // "1. ________" is room for an answer, not a question.
    if (q && !/[\p{L}\d]/u.test(q[3])) continue;
    const bonus = q ? null : line.match(BONUS_LINE);
    if (q || bonus) {
      flushParagraph();
      const label = q ? (q[1] ?? q[2]) : "Bonus";
      let qText = (q ? q[3] : bonus![2]).trim();
      // "1. nucleus     A. makes energy": two columns, so the right one is what to choose from.
      const row = matching ? qText.match(/^(.*\S) {2,}\(?([A-Za-z])[.)]\s+(\S.*)$/) : null;
      if (row) {
        openPart();
        if (!parts.length) parts.push({ heading: "Match", directions: [] });
        const at = parts[parts.length - 1];
        (at.options ??= []).push(`${row[2]}. ${row[3].trim()}`);
        ask({ label, text: row[1].trim(), choices: [], kind: "match" });
        continue;
      }
      // gather continuation lines + sub-items
      const subs: string[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const next = lines[j].trim();
        if (!next || ANSWER_LINE.test(next)) {
          // allow one blank line before lettered items
          const after = lines[j + 1]?.trim() ?? "";
          if (SUB_LINE.test(after) || CHOICE_LINE.test(after)) {
            j++;
            continue;
          }
          break;
        }
        if (QUESTION_LINE.test(next) || BONUS_LINE.test(next) || PART_LINE.test(next) || ROMAN_LINE.test(next) || COLON_HEADING.test(next) || DIRECTION_PREFIX.test(next)) break;
        // "Safety: wear goggles!" and "Put these in order:" are not the rest of this question.
        if (!subs.length && (/^[A-Z]\w+: [a-z]+/.test(next) || (NEW_EXERCISE.test(next) && (/[.?!:_=]$/.test(qText) || TRUE_FALSE.test(qText))))) break;
        if (SUB_LINE.test(next) || CHOICE_LINE.test(next)) subs.push(next);
        else if (subs.length === 0 && !(NEW_TASK.test(next) && !/[,:;]$/.test(qText))) qText += " " + next;
        else break;
        j++;
      }
      i = j - 1;

      if (subs.length && looksLikeChoices(subs, qText)) {
        ask({ label, text: qText, choices: subs });
      } else if (subs.length) {
        ask({ label, text: qText, choices: [], stem: true });
        subs.forEach((s) => {
          const m = s.match(SUB_LINE)!;
          ask({ label: `${label}${m[1].toLowerCase()}`, text: m[2].trim(), choices: [] });
        });
      } else {
        ask({ label, text: qText, choices: [] });
      }
      continue;
    }

    // Unnumbered question lines become labelled questions too, as do bulleted tasks.
    const bulleted = BULLET.test(line);
    // "Your story should have:" and the list under it say how, not what.
    if (bulleted && /:\s*$/.test(paragraph[0] ?? "")) {
      paragraph.push(line);
      continue;
    }
    const bare = line.replace(BULLET, "");
    if ((/\?\s*$/.test(bare) && words(bare).length >= 4 && (bulleted || paragraph.length === 0 || (ASKING.test(bare) && /[.?!:]\s*$/.test(paragraph[paragraph.length - 1])))) || (ASKING.test(bare) && /\?/.test(bare) && words(bare).length <= 40 && splitSentences(bare)[0].endsWith("?") && paragraph.length === 0) || (bulleted && IMPERATIVE.test(bare) && EXERCISE.test(bare) && !NEW_TASK.test(bare))) {
      flushParagraph();
      ask({ label: `${questions.length + 1}`, text: bare, choices: [] });
      continue;
    }

    // "One thing I learned is ______." and "Which word means the opposite of brave", with no number.
    if ((/[\p{L}][^_]*_{3,}/u.test(line) && !line.includes("|") && !IMPERATIVE.test(line)) || (/^(which|what|why|who|how (?:many|much|do|does|did))\b/i.test(line) && !/[.,;:]$/.test(line) && words(line).length <= 14 && paragraph.length === 0)) {
      flushParagraph();
      ask({ label: `${questions.length + 1}`, text: bare, choices: [] });
      continue;
    }
    // A writing task on its own line, under questions that had no numbers either.
    if (paragraph.length && /[.?!:]\s*$/.test(paragraph[paragraph.length - 1]) && NEW_EXERCISE.test(line) && IMPERATIVE.test(paragraph[0])) flushParagraph();
    paragraph.push(line);
  }
  flushParagraph();
  if (heading) passages.push(heading);

  // The numbered lines of a "Procedure" are steps to follow. Only what asks something there is a question.
  for (let i = questions.length - 1; i >= 0; i--) {
    const q = questions[i];
    if (q.part === undefined || !STEPS_PART.test(parts[q.part].heading) || /\?|_{2,}/.test(q.text) || q.choices.length) continue;
    questions.splice(i, 1);
    parts[q.part].directions.unshift(q.text);
    given.forEach((g) => (g.after > i ? g.after-- : 0));
  }

  // The answers to a matching list that stand under it, not beside it, were read as the last word's choices.
  questions.forEach((q, i) => {
    const part = q.part === undefined ? undefined : parts[q.part];
    const list = questions.filter((o) => o.part === q.part);
    const says = [...directions, ...(part?.directions ?? []), part?.heading ?? ""].some((d) => /\bmatch/i.test(d));
    if (!says || i !== questions.length - 1 - [...questions].reverse().findIndex((o) => o.part === q.part) || q.choices.length < 2 || list.length < 2 || !list.every((o) => words(o.text).length <= 4 && (o === q || !o.choices.length))) return;
    const to = part ?? { heading: "Match", directions: [] };
    if (!part) parts.push(to);
    to.options = q.choices;
    q.choices = [];
    list.forEach((o) => Object.assign(o, { kind: "match", part: parts.indexOf(to) }));
  });

  // An exercise with no questions after it is itself the thing to do: "III. Map: Label England, France and Spain."
  if (questions.length) {
    for (const g of given) {
      const followed = questions.slice(g.after).some((q) => (q.part ?? -1) === g.part || (g.part === -1 && g.after === 0));
      if (followed || !EXERCISE.test(g.text) || NEW_TASK.test(g.text) || /^(answer|show|use|follow|be sure|look|listen|check|complete the following)\b/i.test(g.text) || (g.part >= 0 && STEPS_PART.test(parts[g.part].heading))) continue;
      g.list.splice(g.list.indexOf(g.text), 1);
      const same = questions.filter((q) => (q.part ?? -1) === g.part && /^\d+$/.test(q.label));
      questions.push({ label: `${same.length ? Number(same[same.length - 1].label) + 1 : 1}`, text: g.text, choices: [], ...(g.part >= 0 ? { part: g.part } : {}) });
    }
    questions.sort((a, b) => (a.part ?? (a.label === "Bonus" ? 99 : -1)) - (b.part ?? (b.label === "Bonus" ? 99 : -1)));
  }

  // Directions given between two questions stand right above the ones they are for.
  for (const g of given) {
    if (!g.after || g.after >= questions.length || !g.list.includes(g.text) || (g.part >= 0 && !g.list.length)) continue;
    const next = questions[g.after];
    if ((next.part ?? -1) !== g.part || (questions[g.after - 1].part ?? -1) !== g.part || next.label === "Bonus") continue;
    g.list.splice(g.list.indexOf(g.text), 1);
    const at = g.part + 1;
    parts.splice(at, 0, { heading: "", letter: parts[g.part]?.letter, directions: [g.text] });
    questions.forEach((q, i) => {
      if (q.part !== undefined && q.part >= at) q.part++;
      else if (i >= g.after && (q.part ?? -1) === g.part && q.label !== "Bonus") q.part = at;
    });
    given.forEach((o) => {
      if (o.part >= at) o.part++;
      else if (o !== g && o.after > g.after && o.part === g.part) o.part = at;
    });
  }

  for (const q of questions) {
    if (q.kind === "match") q.text = q.text.replace(/[\s_]+$/, "");
    const says = q.part === undefined ? (parts.length ? [] : directions) : [...parts[q.part].directions, parts[q.part].heading];
    if (TRUE_FALSE.test(q.text) || (!/\?|_{2,}/.test(q.text) && !q.choices.length && says.some((d) => TRUE_FALSE.test(d)))) q.kind = "truefalse";
  }

  // Questions inside the reading, on a sheet that has none anywhere else.
  if (!lines.some((l) => QUESTION_LINE.test(l))) {
    passages.forEach((p, i) => {
      if (p.includes("\n") || /^["“]/.test(p)) return;
      const all = splitSentences(p);
      let found = all.filter((s) => /\?$/.test(s) && ASKING.test(s) && words(s).length > 2);
      // Next to questions, "Then list two other leaders" is one of them.
      if (found.length) found = all.filter((s) => found.includes(s) || (IMPERATIVE.test(s) && EXERCISE.test(s)));
      if (!found.length || found.length === all.length) return;
      passages[i] = all.filter((s) => !found.includes(s)).join(" ");
      found.forEach((text) => questions.push({ label: `${questions.filter((q) => /^\d+$/.test(q.label)).length + 1}`, text, choices: [] }));
    });
  }

  // An essay prompt or a single task, with nothing numbered: the task itself is the question.
  if (!questions.length) {
    const tasks = directions.filter((d) => EXERCISE.test(d) && !/^[^.?!]{0,60}\b(?:should|must|needs? to|be sure to)\b[^.?!]{0,30}:/i.test(d) && !/^(read|answer|look|listen|watch)\b[^.]*\.?$/i.test(d));
    tasks.forEach((d, i) => {
      directions.splice(directions.indexOf(d), 1);
      questions.push({ label: `${i + 1}`, text: d, choices: [] });
    });
  }

  // Worksheets with parts often start again at 1; every question still needs a label of its own.
  const letters = questions.map((q) => (q.part === undefined ? undefined : parts[q.part].letter));
  const twice = new Set(questions.map((q) => q.label)).size < questions.length;
  if (twice) {
    let run = 0;
    let last = 0;
    questions.forEach((q, i) => {
      if (q.label === "Bonus") return;
      const n = parseInt(q.label);
      if (n < last || (n === last && !/[a-z]$/.test(q.label))) run++;
      if (n) last = n;
      if (letters[i]) q.label = `${letters[i]}${q.label}`;
      else if (run) q.label = `${String.fromCharCode(65 + run)}${q.label}`;
    });
  }
  const used = new Map<string, number>();
  for (const q of questions) {
    const n = (used.get(q.label) ?? 0) + 1;
    used.set(q.label, n);
    if (n > 1) q.label = `${q.label} ${n}`;
    // Room to write after a finished question isn't part of it; a blank that ends a sentence is.
    const bare = q.text.replace(/\s*[_.…]{4,}\s*$/, "").trim();
    if ((/[?!.=:)]$/.test(bare) && !/_{2,}/.test(bare)) || IMPERATIVE.test(bare)) q.text = bare;
  }

  return { title, passages, directions, parts, questions };
}

/** The questions a student writes an answer to, which is the number a teacher would count. */
export function answerable(p: ParsedAssignment): ParsedQuestion[] {
  return p.questions.filter((q) => !q.stem);
}

/** The original's reading load (passages, directions, question stems) — comparable with readingText() of an adaptation. */
export function originalReadingText(raw: string): string {
  const p = parseAssignment(raw);
  return [...p.directions, ...p.parts.flatMap((x) => [...x.directions, ...(x.options ?? [])]), ...p.passages, ...p.questions.map((q) => q.text)].join("\n");
}

/* ------------------------------------------------------------------ */
/* Barrier Lens                                                        */
/* ------------------------------------------------------------------ */

export const IDIOMS: Record<string, string> = {
  "piece of cake": "very easy",
  "in a nutshell": "in summary",
  "hit the books": "study",
  "break the ice": "start the conversation",
  "on the same page": "agreeing about the plan",
  "bite off more than": "try to do too much",
  "the ball is in your court": "it is your turn to decide",
  "under the weather": "sick",
  "cut corners": "skip important steps",
  "get the hang of": "learn how to do",
  "think outside the box": "think of new ideas",
  "food for thought": "an idea to think about",
  "tip of the iceberg": "a small part of a bigger problem",
  "in your own words": "using your own sentences, not copying the text",
  "dig deeper": "look for more details",
  "take a stab at": "try",
  "jot down": "write a short note about",
  "go the extra mile": "do more than what is required",
  "back up your answer": "give a reason or evidence for your answer",
  "back up your claim": "give evidence for your claim",
  "wrap up": "finish",
  "touch on": "briefly write about",
  "shed light on": "explain",
  "at the end of the day": "in the end",
  "a far cry from": "very different from",
  "brainstorm": "make a list of ideas",
  "keep in mind": "remember",
  "take a look at": "look at",
  "turned a blind eye": "chose to ignore",
  "turn a blind eye": "choose to ignore",
  "heart of the matter": "most important part",
  "the big picture": "the main idea",
  "run out of steam": "lose energy",
  "on thin ice": "in a risky situation",
  "spill the beans": "tell the secret",
  "a drop in the bucket": "a very small amount",
  "hold your horses": "wait",
  "costs an arm and a leg": "is very expensive",
  "lion's share": "the largest part",
  "the last straw": "the final problem that causes a reaction",
  "bring to light": "show",
  "hand in hand": "together",
  "draw a conclusion": "decide what the evidence shows",
  "draw conclusions": "decide what the evidence shows",
  "point of view": "the way a person thinks about something",
};

const VAGUE = /\b(briefly|a few|several|a bit|a little|as needed|in detail|thoroughly|too long|and so on)\b/i;
const OPEN_VERB = /\b(explain|describe|discuss|analyze|reflect|consider|imagine|justify|evaluate)\b/i;
const LENGTH_HINT = /\b(\d+|one|two|three|four|five)\s*(?:-|–|to)?\s*(?:\d+\s*)?(sentences?|words?|paragraphs?|examples?|reasons?|points?)\b/i;
const SPOKEN = /\b(listen|as we discussed|as discussed in class|your teacher will (?:explain|read|tell)|discuss with (?:a|your) partner|turn and talk|class discussion|watch the video|dictation|lecture|i will explain|we talked about)\b/i;
const MULTI_STEP = /\b(and then|then|after that|and also|before you|once you)\b/i;

/** Find barriers in the original text. Quotes are verbatim substrings so the UI can highlight them. */
export function detectBarriers(raw: string): Barrier[] {
  const text = normalize(raw);
  const barriers: Barrier[] = [];
  const seen = new Set<string>();
  const add = (quote: string, issue: string, needs: NeedId[]) => {
    const q = quote.trim();
    if (!q || seen.has(q.toLowerCase()) || !text.includes(q)) return;
    seen.add(q.toLowerCase());
    barriers.push({ quote: q, issue, needs });
  };

  const sentences = splitSentences(text.replace(/\n+/g, " \n "));
  for (const sRaw of sentences) {
    const s = sRaw.replace(/\s*\n\s*/g, " ").trim();
    if (!text.includes(s)) continue;
    const wc = words(s).length;
    if (wc >= 24) add(s, `Long sentence (${wc} words). Hard to read and remember.`, ["dyslexia", "adhd", "apd"]);
    const imperatives = (s.match(new RegExp(IMPERATIVE.source.replace("^", "\\b"), "gi")) ?? []).length;
    if (MULTI_STEP.test(s) && imperatives >= 2) add(s, "Several steps in one sentence. Easy to lose track.", ["adhd", "apd", "autism"]);
    if (SPOKEN.test(s)) add(s.match(SPOKEN)![0], "Depends on listening. Nothing is in writing.", ["apd"]);
    if (OPEN_VERB.test(s) && !LENGTH_HINT.test(s) && /[?.]$/.test(s) && wc < 40) {
      const verb = s.match(OPEN_VERB)![0];
      add(s.slice(s.indexOf(verb)).split(/[.?]/)[0] || verb, `"${verb}" without saying how much to write.`, ["autism", "adhd"]);
    }
  }

  const lower = text.toLowerCase();
  for (const idiom of Object.keys(IDIOMS)) {
    const at = lower.indexOf(idiom);
    if (at >= 0) add(text.slice(at, at + idiom.length), `A saying that means "${IDIOMS[idiom]}". It could be taken literally.`, ["autism", "apd"]);
  }
  const vague = text.match(VAGUE);
  if (vague) add(vague[0], `"${vague[0]}" doesn't say how much is enough.`, ["autism", "adhd"]);

  // Dense paragraphs
  text.split(/\n\s*\n/).forEach((p) => {
    const wc = words(p).length;
    if (wc >= 90 && (p.match(/^\s*\d+[.)]/gm)?.length ?? 0) < 2) {
      const first = splitSentences(p)[0] ?? p;
      add(first, `Big block of text (${wc} words) with no breaks.`, ["dyslexia", "adhd"]);
    }
  });

  // Hard academic words (≥4 syllables, repeated or key)
  const freq = new Map<string, number>();
  const firstForm = new Map<string, string>();
  words(text).forEach((w) => {
    if (countSyllables(w) < 4 || w.length < 9 || STOP_LONG.has(w.toLowerCase())) return;
    const k = stem(w);
    if (!firstForm.has(k)) firstForm.set(k, w);
    freq.set(firstForm.get(k)!, (freq.get(firstForm.get(k)!) ?? 0) + 1);
  });
  [...freq.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .forEach(([w]) => add(w, `Long word (${countSyllables(w)} syllables). Keep it, but teach it first.`, ["dyslexia"]));

  return barriers.slice(0, 14);
}

function stem(w: string): string {
  return w.toLowerCase().replace(/ies$/, "y").replace(/(ing|ed|es|s)$/, "").replace(/e$/, "");
}

/** Candidate academic vocabulary the adapted version must keep. */
export function keyVocabulary(raw: string, max = 8): string[] {
  const text = normalize(raw);
  const questionText = parseAssignment(text).questions.map((q) => q.text).join(" ").toLowerCase();
  const sentenceStarts = new Set(
    splitSentences(text.replace(/\n+/g, " ")).map((s) => words(s)[0]?.toLowerCase()).filter(Boolean),
  );
  const found = new Map<string, { word: string; n: number; syl: number }>();
  const lowercaseSeen = new Set(words(text).filter((w) => /^[a-z]/.test(w)).map(stem));
  for (const w of words(text)) {
    if (/['’\d-]/.test(w)) continue;
    const key = stem(w);
    if (w.length < 7 || STOP_LONG.has(w.toLowerCase()) || STOP_LONG.has(key)) continue;
    // Skip proper nouns that are not at the start of a sentence
    if (/^[A-Z]/.test(w) && (!sentenceStarts.has(w.toLowerCase()) || !lowercaseSeen.has(key))) continue;
    const cur = found.get(key);
    found.set(key, { word: cur && cur.word.length <= w.length ? cur.word : w, n: (cur?.n ?? 0) + 1, syl: countSyllables(w) });
  }
  return [...found.entries()]
    .map(([key, v]) => {
      const inQuestion = questionText.includes(key);
      const inflected = /(ing|ed|ly)$/.test(v.word.toLowerCase());
      const score = v.n * 2 + (inQuestion ? 3 : 0) + v.syl - (inflected ? 4 : 0);
      return { word: v.word.toLowerCase(), score, eligible: v.syl >= 3 || v.n >= 2 };
    })
    .filter((v) => v.eligible && v.score >= 4)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((v) => v.word);
}

const STOP_LONG = new Set([
  "following", "important", "everything", "something", "different", "information", "assignment",
  "question", "questions", "complete", "sentence", "sentences", "remember", "understand", "yourself", "another", "together",
  "example", "examples", "paragraph", "paragraphs", "describe", "explain", "including", "answer", "answers",
  "evidence", "probably", "actually", "usually", "especially", "carefully", "beginning", "continue",
  "afterward", "afterwards", "whatever", "however", "therefore", "anything", "everyone", "somebody",
  "completely", "direction", "directions", "worksheet", "problem", "problems", "possible", "really", "several", "activity",
  "between", "without", "through", "because", "already", "students", "student", "minutes", "partner", "reasoning",
  "thinking", "calculated", "throughout", "altogether", "rather", "living", "running", "annotate", "discussed",
  "correct", "analyze", "analysis", "reasonable", "foundation", "producing", "releasing", "combine", "absorbs",
]);
