/**
 * Academic fidelity checks. These are computed by AdaptED's own code — not
 * claimed by the model — so the teacher can trust the "nothing was lost" badge.
 */
import { BLANK, answerable, keyVocabulary, normalize, parseAssignment, splitInlineChoices, splitInlineQuestions, splitSentences, words, type ParsedQuestion } from "./analyze";
import { isEnglish } from "./profile";
import type { AdaptedAssignment, Block, FidelityReport, OutputLanguage } from "./types";

const STOP = new Set(
  "the a an and or but of to in on for with by from at as is are was were be this that these those it its your you their they what which who why how when where does do did can could would should will about into than then there here also each every both all any".split(" "),
);

export function normalizeLabel(label: string | undefined): string {
  return (label ?? "").toLowerCase().replace(/^(q(uestion)?|#|no\.?)\s*/i, "").replace(/[^0-9a-z]/g, "");
}

export function contentWords(text: string): Set<string> {
  return new Set(
    words(text.toLowerCase())
      .filter((w) => w.length >= 4 && !STOP.has(w))
      .map((w) => w.replace(/(ing|ed|es|s)$/, "")),
  );
}

function blockText(b: Block): string {
  const s = b.supports;
  return [
    b.text,
    b.term,
    b.definition,
    ...(b.items ?? []),
    ...(s?.starters ?? []),
    ...(s?.steps ?? []),
    s?.hint,
    s?.length,
  ]
    .filter(Boolean)
    .join(" ");
}

/** All student-facing text, used for metrics and vocabulary checks. */
export function studentText(a: AdaptedAssignment): string {
  const parts: string[] = [a.title, a.studentIntro];
  a.sections.forEach((sec) => {
    parts.push(sec.heading);
    sec.blocks.forEach((b) => {
      if (b.type === "checklist") return;
      parts.push(blockText(b));
    });
  });
  return parts.filter(Boolean).join("\n");
}

/** Reading-load text only (passages, directions, questions) — for fair before/after metrics. */
export function readingText(a: AdaptedAssignment): string {
  const parts: string[] = [];
  a.sections.forEach((sec) =>
    sec.blocks.forEach((b) => {
      if (b.type === "text" || b.type === "keyIdea" || b.type === "direction" || b.type === "question") {
        if (b.text) parts.push(b.text.replace(/\*\*/g, ""));
      }
    }),
  );
  return parts.join("\n");
}

export function adaptedQuestions(a: AdaptedAssignment): Block[] {
  return a.sections.flatMap((s) => s.blocks.filter((b) => b.type === "question"));
}

const blanks = (text: string) => text.match(BLANK)?.length ?? 0;
/** "Name: ____ Date: ____" and lines that only hold room to write. */
const FURNITURE = /^[\s_.·…-]*$|^\s*(?:student\s*)?(?:name|date|class|period|teacher|hour|block|score)\b[^?]*$/i;
/** "Name: ____ Date: ____" on a line that also holds the title. */
const FIELDS = /(?:student\s*)?\b(?:name|date|class|period|teacher|hour|block|score|grade)\s*[:#：]?\s*(?:_{2,}|\.{5,})/gi;
/** The number or name in front of a question, which the new version shows in its own way. */
const LABEL = /^\s*(?:q(?:uestion)?\s*#?\s*\d{1,2}[.):\s]*|#?\(?\d{1,2}\s*[.):]\s*|\(?(?:[a-h]|i{1,3}|iv|v)[.)]\s|[-•*]\s|(?:bonus|extra credit|challenge)[^:.–—-]*[:.–—-]\s*|(?:directions?|instructions?)\s*:)/i;
/** A numbered or named question, however it is numbered. */
const NUMBERED = /^[\s_()[\]]*(?:q(?:uestion)?\s*#?\s*\d|#?\(?\d{1,2}\s*[.):]\s*[^\d\s]|bonus|extra credit|challenge)/i;
const HAS_BLANK = /_{2,}\s*\w|\w[^_]*_{2,}/;
/** Opens a task: something the student makes or marks. */
const TASK_LINE = /^\W*(?:[a-h][.)]\s+)?(write|draw|label|define|explain|describe|compare|list|match|put|circle|underline|solve|calculate|graph|identify|summarize|use|shade|tell me|fix|pick|choose|correct|rewrite|name|give|find|sketch|rank|sort|order|number|add|complete the|fill in)\b/i;

/**
 * Compares the teacher's own lines with the new version, without trusting how the worksheet was split into
 * questions: a question AdaptED failed to recognise would otherwise count as "kept". What asks something has
 * to stand in a question, or at least in a direction, and not just somewhere on the page. A version built
 * without AI keeps the wording, so there every line has to be found, and more of it.
 */
function unsureLines(original: string, adapted: AdaptedAssignment, verbatim: boolean): string[] {
  const blocks = adapted.sections.flatMap((s) => s.blocks);
  const bag = (list: string[]) => {
    const text = list.join("\n").toLowerCase().replace(/\*\*/g, "");
    return { all: new Set(words(text)), stems: contentWords(text) };
  };
  type Bag = ReturnType<typeof bag>;
  // The question itself, not the help under it: a word in the word bank doesn't make a question.
  const asked = blocks.filter((b) => b.type === "question").map((b) => bag([b.text ?? "", ...(b.items ?? [])]));
  const told = [...blocks.filter((b) => b.type === "direction" || b.type === "notes").map(blockText), ...adapted.sections.map((s) => s.heading)].map((t) => bag([t]));
  const page = bag([adapted.title, ...adapted.sections.map((s) => s.heading), ...blocks.map(blockText)]);
  const titled = bag([adapted.title]);
  const share = (line: string, b: Bag) => {
    const w = words(line.toLowerCase());
    if (!w.length) return 1;
    const content = contentWords(line);
    return content.size >= 3 ? [...content].filter((x) => b.stems.has(x)).length / content.size : w.filter((x) => b.all.has(x)).length / w.length;
  };
  const enough = verbatim ? 0.6 : 0.34;
  const inOne = (line: string, list: Bag[]) => list.some((b) => share(line, b) >= enough);
  const out: string[] = [];
  const add = (p: string) => out.push(p.length > 90 ? `${p.slice(0, 87).trimEnd()}…` : p);
  /** Which question each numbered line became, so two that were run together are noticed. */
  const taken = new Map<Bag, string>();

  const lines = normalize(original.replace(/\t/g, "   ")).split("\n").flatMap(splitInlineQuestions).flatMap((l) => (/^\D*\d{1,2}[.)].*? {2,}\(?[A-Za-z][.)]/.test(l) ? l.split(/ {2,}(?=\(?[A-Za-z][.)]\s)/) : splitInlineChoices(l)));
  // In a reading with questions after it, "Have you ever wondered…?" is part of the reading.
  const numbered = lines.some((l) => NUMBERED.test(l));
  for (const raw of lines) {
    if (/^\W*(?:\d{1,2}|[a-h])?[.)]?[_\s.]*$/i.test(raw)) continue;
    const line = raw.replace(FIELDS, " ").replace(/^\s*[_()[\]\s]+(?=\d{1,2}\s*[.)])/, "").trim();
    if (!line || FURNITURE.test(line)) continue;
    const reading = words(line).length > 45 && !NUMBERED.test(line);
    if (NUMBERED.test(line)) {
      // "T or F  All cells…": the statement after the gap is the question, not the "T or F".
      const text = line.replace(LABEL, "").replace(/^\W*(?:t(?:rue)?\s*(?:or|\/)\s*f(?:alse)?)\b[\s:.)\]]*(?=\w)/i, "").split(/ {2,}|\t/)[0];
      const best = asked.map((b) => ({ b, s: share(text, b) })).sort((x, y) => y.s - x.s);
      const free = best.find((x) => x.s >= Math.max(enough, best[0].s - 0.001) && !taken.has(x.b));
      if (free) taken.set(free.b, line);
      else if (!inOne(text, told) || /\?/.test(text)) {
        add(line);
        continue;
      }
    }
    // A line is a task when it opens with one; "Use your eyes!" inside a reading isn't.
    let telling = true;
    for (const s of splitSentences(line.replace(LABEL, ""))) {
      const p = s.replace(LABEL, "").replace(/^\s*(?:[-=]?>|→|Q\s*:|A\s*:)\s*/i, "");
      const isTitle = share(p, titled) === 1 && words(p).length >= words(adapted.title).length;
      const asks = !isTitle && (!reading || !numbered) && !/^["“]/.test(p) && (/\?["”)]?$/.test(p) || HAS_BLANK.test(p));
      telling &&= TASK_LINE.test(p) || /^(read|look|watch|listen|answer|think|remember|follow|study|then|be sure|work)\b/i.test(p);
      const task = !reading && telling && !/^Name\b.*[:_]/.test(p) && words(p).length > 2 && TASK_LINE.test(p);
      if (asks && words(p).length > 2 && !inOne(p, asked) && !(HAS_BLANK.test(p) && (inOne(p, told) || (p.includes("|") && share(p, page) >= enough)))) add(s);
      else if (task && !inOne(p, [...asked, ...told])) add(s);
      else if (verbatim && (words(p).length > 1 || LABEL.test(line)) && share(p, page) < enough) add(s);
    }
  }
  // "a) … b) …" left inside one question or direction: they were several.
  for (const b of blocks) {
    if (b.type !== "question" && b.type !== "direction") continue;
    const inside = (b.text ?? "").replace(/\*\*/g, "").match(/(?:^|\s)\(?(?:[a-h]|i{1,3}|iv|\d{1,2})[.)]\s+(?=\S)/gi) ?? [];
    const labels = inside.map((l) => l.replace(/[^a-z0-9]/gi, "").toLowerCase());
    const next = (l: string) => (/^\d/.test(l) ? String(Number(l) + 1) : /^i+$/.test(l) ? `${l}i` : String.fromCharCode(l.charCodeAt(0) + 1));
    if (labels.some((l) => labels.includes(next(l)))) add((b.text ?? "").replace(/\*\*/g, ""));
  }
  // Two exercises that ended up in one question: more has been put in it than any one of them says.
  if (verbatim) {
    const starts = normalize(original).split("\n").map((l) => l.trim()).filter((l) => /^(put|match|label|circle|draw|shade|fix|rewrite|tell me|write (?:a|an))\b[^.?!]{8,}/i.test(l));
    for (const b of blocks) if (b.type === "question") for (const l of starts) if ((b.text ?? "").replace(/\*\*/g, "").indexOf(l.slice(0, 20)) > 0) add(l);
  }
  return out;
}

export function checkFidelity(
  original: string,
  adapted: AdaptedAssignment,
  language: OutputLanguage = "english",
  restored: string[] = [],
  verbatim = false,
): FidelityReport {
  const parsed = parseAssignment(original);
  const qs = adaptedQuestions(adapted);
  const byLabel = new Map<string, Block>();
  qs.forEach((b) => {
    const key = normalizeLabel(b.number);
    if (key && !byLabel.has(key)) byLabel.set(key, b);
  });

  const missing: string[] = [];
  const altered: string[] = [];
  const unsure: string[] = [];
  let choicesPreserved = true;

  parsed.questions.forEach((q: ParsedQuestion) => {
    const match = byLabel.get(normalizeLabel(q.label));
    if (!match) {
      missing.push(q.label);
      return;
    }
    if (q.choices.length && (match.items?.length ?? 0) < q.choices.length) choicesPreserved = false;
    // A sentence with two blanks that came back with one is missing something to answer.
    if (blanks(q.text) > blanks(blockText(match))) unsure.push(`${q.label}. ${q.text}`);
    if (isEnglish(language)) {
      const orig = contentWords(q.text);
      if (orig.size >= 3) {
        const got = contentWords(blockText(match));
        const overlap = [...orig].filter((w) => got.has(w)).length / orig.size;
        if (overlap < 0.34) altered.push(q.label);
      }
    }
  });

  if (isEnglish(language)) unsure.push(...unsureLines(original, adapted, verbatim));

  const vocab = keyVocabulary(original);
  const haystack = studentText(adapted).toLowerCase();
  const kept: string[] = [];
  const dropped: string[] = [];
  if (isEnglish(language)) {
    vocab.forEach((v) => (haystack.includes(v.toLowerCase()) ? kept : dropped).push(v));
  } else {
    kept.push(...vocab.filter((v) => haystack.includes(v.toLowerCase())));
  }

  return {
    originalQuestions: answerable(parsed).length,
    matchedQuestions: answerable(parsed).filter((q) => !missing.includes(q.label)).length,
    missing,
    restored,
    altered,
    choicesPreserved,
    unsure: [...new Set(unsure)],
    vocabularyKept: kept,
    vocabularyDropped: dropped,
    passed: answerable(parsed).length > 0 && missing.length === 0 && choicesPreserved && unsure.length === 0 && dropped.length <= 1,
  };
}

/** Feedback for a single corrective retry when the model drops content. */
export function fidelityFeedback(report: FidelityReport, original: string): string | null {
  const problems: string[] = [];
  const parsed = parseAssignment(original);
  if (report.missing.length) {
    const list = parsed.questions
      .filter((q) => report.missing.includes(q.label))
      .map((q) => `  ${q.label}: ${q.text}`)
      .join("\n");
    problems.push(`These original questions are missing (each needs its own "question" block with "number" set to its label):\n${list}`);
  }
  if (!report.choicesPreserved) problems.push("Every answer choice of multiple-choice questions must be kept in that question's \"items\".");
  if (report.unsure.length) problems.push(`These lines of the original could not be found in your version. Keep every question, answer choice and blank (____):\n${report.unsure.map((l) => `  ${l}`).join("\n")}`);
  if (report.vocabularyDropped.length > 1)
    problems.push(`These academic terms were removed and must appear in the adapted assignment (you may add support, but keep the term): ${report.vocabularyDropped.join(", ")}.`);
  return problems.length ? problems.join("\n\n") : null;
}

/**
 * Last-resort guarantee: put any still-missing question back word for word, next to the question it stood
 * beside in the original. Only when none of its neighbours is there does it go in a section at the end.
 */
export function restoreMissingQuestions(original: string, adapted: AdaptedAssignment, missing: string[]): AdaptedAssignment {
  if (!missing.length) return adapted;
  const questions = parseAssignment(original).questions;
  const sections = adapted.sections.map((s) => ({ ...s, blocks: [...s.blocks] }));
  const find = (label: string | undefined) => {
    const key = normalizeLabel(label);
    for (const s of sections) {
      const i = key ? s.blocks.findIndex((b) => b.type === "question" && normalizeLabel(b.number) === key) : -1;
      if (i >= 0) return { blocks: s.blocks, i };
    }
    return null;
  };
  const end: Block[] = [];
  questions.forEach((q, n) => {
    if (!missing.includes(q.label)) return;
    const block: Block = { type: "question", number: q.label, text: q.text, items: q.choices.length ? q.choices : undefined };
    const before = find(questions[n - 1]?.label);
    if (before) return void before.blocks.splice(before.i + 1, 0, block);
    const next = questions.slice(n + 1).find((x) => !missing.includes(x.label));
    const after = find(next?.label);
    if (after) return void after.blocks.splice(after.i, 0, block);
    end.push(block);
  });
  if (end.length) sections.push({ heading: "More questions from the original", purpose: "Restored word-for-word so no work is lost.", blocks: end });
  return { ...adapted, sections };
}
