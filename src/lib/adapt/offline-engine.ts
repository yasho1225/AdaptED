/**
 * Offline, rule-based adaptation. Used only when the AI is unavailable.
 *
 * It is deliberately conservative: it never invents facts, keeps every
 * original question verbatim, and builds structure from the teacher's
 * selected supports. It cannot paraphrase like the AI can, and the UI says so.
 */
import {
  BLANK,
  IDIOMS,
  answerable,
  detectBarriers,
  keyVocabulary,
  parseAssignment,
  splitSentences,
  syllabify,
  words,
  type ParsedQuestion,
} from "./analyze";
import { meaningOf } from "./glossary";
import { questionName } from "./label";
import type {
  AdaptedAssignment,
  Block,
  Change,
  CueIcon,
  LanguageReplacement,
  LearnerProfile,
  NeedId,
  Section,
  SupportId,
} from "./types";

const VAGUE_SWAPS: [RegExp, string][] = [
  [/\bbriefly\b/gi, "in 1–2 sentences"],
  [/\ba few\b/gi, "2–3"],
  [/\bin detail\b/gi, "with at least 2 specific details"],
  [/\bseveral\b/gi, "3"],
  [/\bthoroughly\b/gi, "completely, with a reason for each part"],
  [/don'?t spend too long on any one (problem|question)/gi, "if one $1 takes more than 5 minutes, skip it and come back to it at the end"],
];

const VERB = /\b(read|answer|explain|describe|write|list|name|complete|use|show|draw|label|compare|contrast|identify|define|discuss|summarize|solve|find|calculate|circle|underline|highlight|choose|select|match|fill|look|listen|watch|analyze|support|cite|create|make|record|review|check|tell|give|include|predict|estimate|measure|determine|justify|evaluate)\b/i;

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function endSentence(s: string): string {
  const t = s.trim();
  return /[.!?:"]$/.test(t) ? t : `${t}.`;
}

/** Split only at safe clause boundaries; never cut a list or a mid-sentence clause. */
export function shortenSentence(sentence: string, maxWords = 16, splitThen = false): string[] {
  if (words(sentence).length <= maxWords && !splitThen) return [sentence.trim()];
  // "…the Tea Act, which allowed X." → "…the Tea Act. This allowed X." Only when the clause ends the sentence.
  const which = sentence.match(/^([^,;]+),\s+which\s+(?!of\b)((\w+)[^,;]*)$/i);
  if (which && words(which[1]).length >= 5 && words(which[2]).length >= 3) {
    const plural = /^(are|were|have|do)$/i.test(which[3]);
    return [endSentence(which[1]), endSentence(`${plural ? "These" : "This"} ${which[2]}`)];
  }
  const boundary = splitThen
    ? /;\s+|,\s+(?=(?:and|but|so|then|and then)\s)/i
    : /;\s+|,\s+(?=(?:and|but|so)\s)/i;
  const out: string[] = [];
  let rest = sentence.trim();
  while (rest) {
    const m = rest.match(boundary);
    if (!m || m.index === undefined) {
      out.push(rest);
      break;
    }
    const left = rest.slice(0, m.index);
    const right = rest.slice(m.index + m[0].length);
    // A comma in the left side usually means a list ("a, b, and c") — keep it whole.
    const isList = m[0].startsWith(",") && left.includes(",");
    const minWords = splitThen ? 3 : 5;
    if (isList || words(left).length < minWords || words(right).length < minWords) {
      out.push(rest);
      break;
    }
    out.push(endSentence(left));
    rest = capitalize(right.replace(/^(?:and then|and|then)\s+/i, ""));
  }
  return out.map((p, i) => (i === 0 ? p : endSentence(p))).map((p) => endSentence(capitalize(p)));
}

function boldFirst(text: string, terms: string[]): string {
  let out = text;
  for (const term of terms) {
    const re = new RegExp(`(?<!\\*)\\b(${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})\\b(?!\\*)`, "i");
    if (re.test(out)) {
      out = out.replace(re, "**$1**");
    }
  }
  return out;
}

function boldVerb(text: string): string {
  if (text.includes("**")) return text;
  return text.replace(VERB, (m) => `**${m}**`);
}

/** The part of a sentence around a word: up to 14 words, cut at commas where it can be. */
function clueFor(term: string, passages: string[], used: Set<string>): string | undefined {
  const termRe = new RegExp(`\\b${term}`, "i");
  const sentence = passages.flatMap((p) => splitSentences(p)).find((x) => termRe.test(x));
  if (!sentence) return undefined;
  const clause = sentence.split(/[,;:]\s+/).find((c) => termRe.test(c)) ?? sentence;
  const all = clause.replace(/[.!?"”“]+$/g, "").split(/\s+/);
  const at = all.findIndex((w) => termRe.test(w));
  const from = all.length <= 14 ? 0 : Math.max(0, Math.min(at - 6, all.length - 14));
  const cut = all.slice(from, from + 14);
  const clue = `${from > 0 ? "…" : ""}${cut.join(" ")}${from + 14 < all.length ? "…" : ""}`;
  // The same clause twice teaches nothing.
  if (cut.length < 4 || used.has(clue)) return undefined;
  used.add(clue);
  return `Look for it in: "${clue}"`;
}

/** What the word means: the assignment's own definition first, then AdaptED's word list. */
function definitionFor(term: string, passages: string[]): string | undefined {
  const re = new RegExp(`\\b${term}\\b\\s+(?:is|are|refers to|means)\\s+((?:a|an|the|any|when|how|melted|made)\\b[^.;]+)`, "i");
  for (const p of passages) {
    const m = p.match(re);
    if (m) {
      const def = m[1].trim();
      return capitalize(def.length > 160 ? def.slice(0, 157) + "…" : def) + ".";
    }
  }
  const known = meaningOf(term);
  return known ? `${capitalize(known)}.` : undefined;
}

/** Pure calculation, with no story and so no units: "3/4 + 1/8 =", "Simplify 12/16." */
function isBareMath(q: ParsedQuestion): boolean {
  if (/^\s*(round|simplify|convert|reduce)\b/i.test(q.text) && /\d/.test(q.text)) return true;
  return /\d/.test(q.text) && words(q.text).filter((w) => /[a-z]{2}/i.test(w)).length <= 4 && (/[=+×÷*/−-]|\d\s*x\s*\d/i.test(q.text) || /\b(simplify|solve|evaluate|round|convert|factor)\b/i.test(q.text));
}

const isTrueFalse = (q: ParsedQuestion) => q.kind === "truefalse";
const isBonus = (q: ParsedQuestion) => /^bonus/i.test(q.label);
const isMatch = (q: ParsedQuestion) => q.kind === "match";
/** Asks for one number, in words: "What is the total cost?" */
const isAmount = (q: ParsedQuestion) => /^\s*(?:about\s+)?(?:what percent|how (?:many|much|far|long|old|tall|heavy))\b|\bwhat (?:is|was) the (?:total|sum|difference|area|perimeter|volume|average|cost|price)\b/i.test(q.text) && !/\b(?:explain|why|how do you know)\b/i.test(q.text);
const blanksIn = (q: ParsedQuestion) => q.text.match(BLANK)?.length ?? 0;

/** How long a piece of writing the question asks for, when it says so. */
function essayLength(q: ParsedQuestion): { label: string; minutes: number } | undefined {
  const count = q.text.match(/\b(\d{2,4})(?:\s*[-–]\s*(\d{2,4}))?[\s-]*words?\b/i);
  if (count) {
    const n = Number(count[2] ?? count[1]);
    return { label: `${count[2] ? `${count[1]}–${count[2]}` : `About ${count[1]}`} words`, minutes: Math.max(5, Math.round(n / 10 / 5) * 5) };
  }
  const long = q.text.match(/\b(\d+|one|two|three|four|five|six)[\s-]*(paragraph|page)s?\b/i);
  if (long) {
    const n = Number(long[1]) || ["one", "two", "three", "four", "five", "six"].indexOf(long[1].toLowerCase()) + 1;
    const unit = long[2].toLowerCase();
    return { label: `${n} ${unit}${n === 1 ? "" : "s"}`, minutes: n * (unit === "page" ? 25 : 8) };
  }
  return /\bessay\b/i.test(q.text) ? { label: "An essay. Ask your teacher how long", minutes: 40 } : undefined;
}

/** Steps for a sum with no story, written for the kind of sum it is. Whole-number sums need none. */
function sumSteps(q: ParsedQuestion): string[] | undefined {
  const fractions = q.text.match(/\d+\s*\/\s*\d+/g) ?? [];
  if (/\bsimplif|\breduce\b/i.test(q.text) && fractions.length === 1) return ["Find a number that divides the top and the bottom.", "Divide both by it.", "Do it again until no number divides both."];
  if (fractions.length < 2) return undefined;
  if (/[÷]/.test(q.text)) return ["Flip the second fraction upside down.", "Multiply the top numbers. Multiply the bottom numbers.", "Make the answer as simple as you can."];
  if (/[×*]|\d\s*x\s*\d/i.test(q.text)) return ["Multiply the top numbers.", "Multiply the bottom numbers.", "Make the answer as simple as you can."];
  const op = /\+/.test(q.text) ? "Add" : /[−–-]/.test(q.text) ? "Subtract" : undefined;
  if (!op) return undefined;
  const same = new Set(fractions.map((f) => f.split("/")[1].trim())).size === 1;
  return [...(same ? [] : ["Rewrite the fractions so the bottom numbers match."]), `${op} the top numbers. Keep the bottom number.`, "Make the answer as simple as you can."];
}

function isMath(q: ParsedQuestion): boolean {
  if (isBareMath(q)) return true;
  // A year is not a number to work with.
  return /\d/.test(q.text.replace(/\b(?:1[5-9]|20)\d\d\b/g, "")) && /\b(how many|how much|what time|solve|calculate|total|each|altogether|per|left|remains?|remaining|fractions?|percent)\b|\$\d/i.test(q.text) && !/\b(paragraph|essay|story|poem|sentences?)\b/i.test(q.text);
}

function iconFor(q: ParsedQuestion): CueIcon {
  if (isMath(q)) return "calc";
  if (/\b(draw|label|diagram|sketch|graph)\b/i.test(q.text)) return "draw";
  if (/\b(discuss|talk|partner|share)\b/i.test(q.text)) return "talk";
  if (q.choices.length) return "check";
  return "write";
}

function starterFor(q: ParsedQuestion): string[] {
  const t = q.text.toLowerCase().replace(/\([^)]*\)/g, "").replace(/\s+/g, " ");
  if (q.choices.length || q.stem || isTrueFalse(q) || isMatch(q) || blanksIn(q)) return [];
  if (/\bpoem|haiku|story\b/.test(t) && /^\s*(write|create)/.test(t)) return [];
  if (/^\s*write (?:a|one|1) paragraph/.test(t)) return ["One time ___.", "I felt ___ because ___.", "In the end ___."].slice(/\btime\b|\byou\b/.test(t) ? 0 : 3);
  if (essayLength(q)) return ["This essay is about ___.", "One reason is ___.", "This matters because ___."];
  if (isBareMath(q)) return ["My answer is ___."];
  if (isMath(q)) return ["The answer is ___ (write the units)."];
  if (/^\s*(?:draw|sketch|shade|label|circle|underline)\b/.test(t)) return [];
  if (isAmount(q)) return ["The answer is ___."];
  if (/how do you know|how can you tell/.test(t)) return ["My answer is ___.", "I know because ___."];
  if (/^\s*which\b/.test(t)) return ["I choose ___ because ___."];
  if (/\bhow (?:do|does|did|would|is|are|was|were)\b[^?]*\bfeel/.test(t)) return ["___ felt ___.", "I know because the text says ___."];
  if (/\bwhat year\b/.test(t)) return ["It was ___."];
  const pair = t.match(/what (?:are|is) the ([a-z ]+?) and ([a-z ]+?) of /);
  if (pair) return [`The ${pair[1].trim()} are ___.`, `The ${pair[2].trim()} are ___.`];
  if (/^where\b/.test(t) && /, and (what|which|who)\b/.test(t)) return ["It happens in the ___.", "The ___ is ___."];
  if (/\bpredict\b/.test(t)) return ["I predict that ___ because ___."];
  if (/calculat|show how you/.test(t)) return ["My calculation: ___ = ___.", "So the answer is ___."];
  if (/\bhow (?:the |this |an? |does |do |did )?[^?.]*\b(supports?|uses?|shows?|persuades?)\b/.test(t)) return ["The author uses ___ to ___.", "For example, \"___\" shows ___."];
  // In the order the question asks for them, and only what it asks for.
  const both = /compare(?!d (?:to|with)\b)/.test(t) && !/differ|contrast/.test(t);
  const alike = both ? 0 : t.search(/compare(?!d (?:to|with)\b)|similar|alike|in common/);
  const differ = both ? 1 : t.search(/contrast|differ(?!ent (?:kinds?|types?|ways?|parts?))/);
  if (alike >= 0 || differ >= 0) {
    const pairs: [number, string][] = [[alike, "___ and ___ are alike because ___."], [differ, "___ and ___ are different because ___."]];
    return pairs.filter(([at]) => at >= 0).sort((a, b) => a[0] - b[0]).map(([, text]) => text);
  }
  if (/\birony|ironic\b/.test(t)) return ["Lincoln expected ___, but actually ___."].map((x) => (/lincoln/.test(t) ? x : "The speaker expected ___, but actually ___."));
  if (/\bis .+ correct\b|\bis .+ right\b/.test(t)) return ["___ is (correct / not correct) because ___."];
  if (/\bwhy\b/.test(t)) return ["___ because ___."];
  if (/^\s*how (?:do|does|did)\b/.test(t)) return ["First, ___.", "Then ___."];
  if (/\bhow\b/.test(t)) return ["One way is ___. This shows ___."];
  if (/\b(name|list|identify)\b/.test(t)) return ["One is ___. Another is ___."];
  if (/\b(opinion|agree|believe|would you)\b/.test(t)) return ["I think ___ because ___."];
  if (/\bwhat does .+ argue\b/.test(t)) return ["The author argues that ___.", "One piece of evidence is \"___\"."];
  if (/\b(describe|explain)\b/.test(t)) return ["___ because ___.", "For example, ___."];
  if (/^\s*who\b/.test(t)) return ["It was ___."];
  if (/^\s*when\b/.test(t)) return ["It happened in ___."];
  if (/\bwhat'?s\b|\bwhat (?:is|are)\b/.test(t)) return ["It is ___."];
  return /\?/.test(t) ? ["My answer is ___ because ___."] : [];
}

function lengthFor(q: ParsedQuestion): string {
  if (q.choices.length) return "Choose 1 answer";
  if (isTrueFalse(q)) return "Write true or false";
  if (isMatch(q)) return "Write the letter";
  const gaps = blanksIn(q);
  if (gaps) return gaps === 1 ? "Fill in the blank" : `Fill in ${gaps} blanks`;
  const made = q.text.match(/^\s*(?:write|create|make up)\b[^.?]*?\b(poem|haiku|story|letter|paragraph)\b/i)?.[1].toLowerCase();
  const essay = essayLength(q);
  if (!essay && made) return made === "paragraph" ? "1 paragraph, about 5 sentences" : `One ${made}`;
  if (essay) return essay.label;
  if (/\bwhat year\b/i.test(q.text)) return "The year";
  if (isAmount(q) && !isMath(q)) return "The number, with units";
  // A lone word to define or match.
  if (words(q.text).length <= 3 && !/[?\d]/.test(q.text)) return "A short answer";
  const explicit = q.text.match(/\b(\d+|one|two|three|four|five)\s*(?:-|–|to)?\s*(?:\d+\s*)?(sentences?|paragraphs?|examples?|reasons?)\b/i);
  if (explicit) return explicit[0];
  const t = q.text.toLowerCase();
  if (isBareMath(q)) return sumSteps(q) ? "Show each step + the answer" : "Write the answer";
  if (/^\s*(draw|sketch|label|circle|underline|highlight|match)\b/i.test(t)) return "No sentences needed";
  if (isMath(q)) return "Show your work + answer with units";
  if (/\b(evidence|quote|quotation)s?\b/.test(t)) return "2–4 sentences with evidence from the text";
  if (/\b(name|list|identify)\b/.test(t)) return "A short list";
  if (/\b(explain|describe|compare|contrast|why|how)\b/.test(t)) return "2–3 sentences";
  if (!/\?|^\s*(?:what|who|when|where|which|how|why)/i.test(q.text)) return ""; // The question says it itself.
  return "1–2 sentences";
}

function openEndedSteps(q: ParsedQuestion): string[] | undefined {
  const t = q.text.toLowerCase();
  if (essayLength(q)) {
    return [
      "Write your main idea in one sentence.",
      "List the points you will make, one for each paragraph.",
      "Write the first paragraph. Say what the essay is about.",
      "Write one paragraph for each point. Give a fact or an example.",
      "Write the last paragraph. Say your main idea again in new words.",
      "Read it out loud and fix what sounds wrong.",
    ];
  }
  if (/\b(would you|do you think|your opinion|do you agree)\b/.test(t)) return ["Write what you think in one sentence.", "Give one reason.", "Give an example that shows your reason."];
  if (/\b(imagine|feel|feels|felt|perspective|point of view|would you|opinion|agree)\b/.test(t)) {
    return [
      "Find the part of the text the question is about.",
      "Write down one fact or quote from that part.",
      "Answer the question in one sentence.",
      "Add one sentence that explains how the fact supports your answer.",
    ];
  }
  if (/\b(explain|describe)\b.*\band\b/.test(t)) {
    return ["Answer the first part of the question.", "Answer the second part of the question.", "Reread: did you answer both parts?"];
  }
  return undefined;
}

function matchCase(original: string, replacement: string): string {
  return /^[A-Z]/.test(original) ? capitalize(replacement) : replacement;
}

function literalize(text: string, swaps: LanguageReplacement[]): string {
  let out = text;
  for (const [idiom, plain] of Object.entries(IDIOMS)) {
    const re = new RegExp(idiom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    const m = out.match(re);
    if (m) {
      swaps.push({ original: m[0], replacement: plain });
      out = out.replace(re, matchCase(m[0], plain));
    }
  }
  for (const [re, plain] of VAGUE_SWAPS) {
    const m = out.match(re);
    if (m) {
      swaps.push({ original: m[0], replacement: plain });
      out = out.replace(re, matchCase(m[0], plain));
    }
  }
  return out;
}

function chunkText(passage: string, maxWords: number): string[] {
  const sentences = splitSentences(passage).flatMap((s) => shortenSentence(s, maxWords));
  const paras: string[] = [];
  for (let i = 0; i < sentences.length; i += 2) paras.push(sentences.slice(i, i + 2).join(" "));
  return paras;
}

/** The sentence that says what a paragraph is about. Notes, poems' lines and directions have none. */
function keyIdeaOf(passage: string): string | undefined {
  // "The Nile: The Nile is…" — the heading isn't part of the idea.
  if (passage.includes("\n")) return undefined;
  const sentences = splitSentences(passage.replace(/^[A-Z][^.?!:]{0,50}:\s+(?=[A-Z])/, ""));
  if (sentences.length < 2 || words(passage).length < 25) return undefined;
  return sentences.slice(0, 2).find((s) => words(s).length >= 6 && /[.!]["”]?$/.test(s) && !/^(read|answer|use|look|write|complete|follow|name|date|by|part|section|as we)\b/i.test(s));
}

function readMinutes(text: string): number {
  return Math.max(2, Math.ceil(words(text).length / 110));
}

function questionMinutes(q: ParsedQuestion): number {
  if (q.stem) return 0;
  if (q.choices.length || isTrueFalse(q) || isMatch(q) || blanksIn(q)) return 1;
  if (/^\s*write\b[^.?]*\b(paragraph|poem|story|letter)\b/i.test(q.text) && !essayLength(q)) return 10;
  if (isBareMath(q)) return sumSteps(q) ? 3 : 1;
  return essayLength(q)?.minutes ?? (isMath(q) ? 4 : 3);
}

const SPOKEN_ALT: [RegExp, string][] = [
  [/discuss with (?:a|your) partner|turn and talk/i, "Written option: write your ideas in 2–3 bullet points and trade papers with your partner."],
  [/watch the video/i, "Written option: use the transcript or captions for the video."],
  [/class discussion|discuss/i, "Written option: write your contribution on a sticky note or in the class chat."],
  [/listen/i, "Written option: ask for the written version of what you will hear."],
];

export function adaptOffline(source: string, profile: LearnerProfile): AdaptedAssignment {
  const has = (s: SupportId) => profile.supports.includes(s);
  const parsed = parseAssignment(source);
  const passageText = parsed.passages.join(" ");
  // School words with a known meaning come first, then other long words from the reading.
  const known = [...new Map(words(passageText).filter((w) => /^[a-z]{4,}$/i.test(w) && meaningOf(w)).map((w) => [meaningOf(w), w.toLowerCase()])).values()];
  const key = keyVocabulary(source, 6);
  const vocab = [...key.filter((w) => known.some((k) => meaningOf(k) === meaningOf(w)) || !meaningOf(w))];
  for (const w of known) if (!vocab.some((v) => meaningOf(v) === meaningOf(w)) && vocab.length < 8) vocab.push(w);
  vocab.push(...key.filter((w) => !vocab.includes(w)));
  const swaps: LanguageReplacement[] = [];
  const changes: Change[] = [];
  const teacherNotes: string[] = [];
  const sections: Section[] = [];
  const barriers = detectBarriers(source);
  const lit = (t: string) => (has("literal-language") ? literalize(t, swaps) : t);
  const emph = (t: string) => (has("highlight-verbs") ? boldVerb(t) : t);
  const maxWords = has("chunked-text") ? 15 : 22;

  const topic = (parsed.title ?? "")
    .replace(/^(close reading|lesson|unit|worksheet|assignment|homework)\s*[:\-–—]\s*/i, "")
    .replace(/\s+(worksheet|practice|assignment|homework|hw|quiz|test|review)$/i, "")
    .trim();
  const onTopic = topic ? ` about ${topic}` : "";
  // The same number everywhere: every question that takes an answer.
  const toAnswer = answerable(parsed);
  const qCount = toAnswer.length;
  const answerAll = qCount ? `answer ${qCount} question${qCount === 1 ? "" : "s"}` : "follow the directions";
  const readingWords = parsed.passages.join(" ");
  const totalMinutes = (parsed.passages.length ? readMinutes(readingWords) : 0) + parsed.questions.reduce((m, q) => m + questionMinutes(q), 0);

  const barrierFor = (needs: NeedId[], fallback: string) =>
    barriers.find((b) => b.needs.some((n) => needs.includes(n)))?.issue ?? fallback;

  // ---------- Start here
  const circle = vocab.find((v) => new RegExp(`\\b${v}\\b`, "i").test(passageText));
  if (has("start-step")) {
    sections.push({
      heading: "Start here",
      minutes: 1,
      blocks: [
        {
          type: "direction",
          icon: "write",
          text: emph(circle ? `Write your name at the top. Then circle the word "${circle}" the first time you see it.` : `Write your name at the top. Then read ${toAnswer[0] ? `${questionName(toAnswer[0].label).replace(/^Question/, "question")}` : "the directions"}.`),
        },
      ],
    });
    changes.push({ title: "Added a one-minute first step", detail: "A no-decision starter makes beginning the work automatic.", barrier: "Getting started on a long task", need: "adhd", evidence: "udl-strategy" });
  }

  // ---------- Expectations
  const expectationItems = [
    `What I will do: ${parsed.passages.length ? "read the text" + onTopic + " and " : ""}${answerAll}.`,
    `How much: ${toAnswer.filter(lengthFor).map((q) => `${/\d/.test(q.label) ? "#" : ""}${q.label}: ${lengthFor(q)}`).join("; ") || "complete each task"}.`,
    `How long: about ${Math.max(5, totalMinutes)} minutes.`,
    `I am finished when: ${!qCount ? "I have done everything the directions ask" : qCount === 1 ? "I have answered the question" : "every question has an answer"} and I checked my work.`,
    `Then I will: hand it in and read quietly or do my next task.`,
  ];
  if (has("explicit-expectations")) {
    changes.push({ title: "Made expectations explicit", detail: "States what to do, how much, how long, and what finished means.", barrier: barrierFor(["autism"], "Unstated expectations about length and completion"), need: "autism", evidence: "teacch" });
  }

  // ---------- Vocabulary
  const clues = new Set<string>();
  // "What is magma?" is a question on the page, so its meaning would give the answer away; point to the reading instead.
  const asked = (term: string) =>
    parsed.questions.some((q) => new RegExp(`\\b(?:what (?:is|are|was|were|does)|define|meaning of|definition of)\\b[^.?]*\\b${term.replace(/s$/, "")}`, "i").test(q.text));
  const vocabBlocks: Block[] = has("vocab-preview")
    ? vocab
        .map((term) => ({ type: "vocab" as const, term, syllables: syllabify(term), definition: (asked(term) ? undefined : definitionFor(term, parsed.passages)) ?? clueFor(term, parsed.passages, clues), icon: "read" as CueIcon }))
        // A word with nothing to say about it is only clutter here; it still stands in the reading.
        .filter((b) => b.definition)
        .sort((a, b) => Number(a.definition!.startsWith("Look for it")) - Number(b.definition!.startsWith("Look for it")))
        .slice(0, 6)
    : [];
  if (vocabBlocks.length) {
    changes.push({ title: "Previewed key vocabulary", detail: `Broke ${vocabBlocks.length} academic words into syllables before the reading — every term is still used in the assignment.`, barrier: barrierFor(["dyslexia"], "Long academic words"), need: "dyslexia", evidence: "udl-language" });
  }

  // ---------- Reading
  const isProtected = (p: string) => /^["“]/.test(p.trim()) || (parsed.passages.some((x) => /^["“]/.test(x.trim())) && !/^(as we|read|this|in this|the following)/i.test(p) && parsed.passages.indexOf(p) > parsed.passages.findIndex((x) => /^["“]/.test(x.trim())));
  const protectedCount = parsed.passages.filter(isProtected).length;
  let chunkNo = 0;
  const readingSections: Section[] = parsed.passages.map((p, i) => {
    // A poem or a table means nothing without its lines.
    if (p.includes("\n")) {
      return { heading: parsed.passages.length > 1 ? `Read ${i + 1} of ${parsed.passages.length}` : "Read", minutes: has("task-chunks") ? readMinutes(p) : undefined, blocks: [{ type: "text" as const, text: p }] };
    }
    if (isProtected(p)) {
      // A text being studied (speech, poem, primary source) keeps its exact words.
      const sentences = splitSentences(p);
      const blocks: Block[] = [];
      for (let k = 0; k < sentences.length; k += 2) {
        chunkNo += 1;
        const chunk = sentences.slice(k, k + 2).join(" ");
        blocks.push({ type: "text", text: `[${chunkNo}] ${has("vocab-preview") ? boldFirst(chunk, vocab) : chunk}` });
      }
      return {
        heading: protectedCount > 1 ? `Read the text — part ${i}` : "Read the text",
        purpose: i === parsed.passages.findIndex(isProtected) ? "These are the author's exact words, split into numbered chunks." : undefined,
        minutes: has("task-chunks") ? readMinutes(p) : undefined,
        blocks,
      };
    }
    const paras = has("chunked-text") || has("task-chunks") ? chunkText(lit(p), maxWords) : [lit(p)];
    const blocks: Block[] = [];
    const idea = keyIdeaOf(p);
    if (has("chunked-text") && paras.length > 1 && idea) {
      blocks.push({ type: "keyIdea", text: boldFirst(shortenSentence(lit(idea), maxWords)[0], vocab) });
    }
    paras.forEach((t) => blocks.push({ type: "text", text: has("chunked-text") || has("vocab-preview") ? boldFirst(t, vocab) : t, icon: undefined }));
    return {
      heading: parsed.passages.length > 1 ? `Read ${i + 1} of ${parsed.passages.length}` : "Read",
      minutes: has("task-chunks") ? readMinutes(p) : undefined,
      blocks,
    };
  });
  if (has("chunked-text") && parsed.passages.length) {
    changes.push({ title: "Chunked the reading", detail: `Split long sentences at natural clause breaks into short paragraphs (aim ≤ ${maxWords} words per sentence). No facts removed.`, barrier: barrierFor(["dyslexia", "adhd"], "Dense text"), need: "dyslexia", evidence: "bda-style" });
  }

  // ---------- Guided notes
  let notesBlock: Block | null = null;
  if (has("guided-notes") && parsed.passages.length && vocab.length) {
    const lines: string[] = [];
    const bank: string[] = [];
    for (const s of splitSentences(readingWords)) {
      const term = vocab.find((v) => new RegExp(`\\b${v}\\b`, "i").test(s) && !bank.includes(v));
      if (!term) continue;
      lines.push(s.replace(new RegExp(`\\b${term}\\b`, "i"), "____"));
      bank.push(term);
      if (lines.length >= 6) break;
    }
    if (lines.length >= 2) {
      notesBlock = { type: "notes", text: `Word bank: ${[...bank].sort().join(", ")}`, items: lines, icon: "write" };
      changes.push({ title: "Added guided notes", detail: "Fill-in-the-blank notes capture the key facts so nothing depends on remembering what was said.", barrier: barrierFor(["apd"], "Key information delivered once, orally"), need: "apd", evidence: "guided-notes" });
    }
  }

  // ---------- Directions
  const toDirections = (list: string[]): Block[] => list.flatMap((d) =>
    (has("written-directions") ? splitSentences(lit(d)).flatMap((s) => shortenSentence(s, 14, true)) : [lit(d)]).map((t) => {
      const alt = has("quiet-alternatives") ? SPOKEN_ALT.find(([re]) => re.test(t))?.[1] : undefined;
      return { type: "direction" as const, text: emph(t) + (alt ? ` ${alt}` : ""), icon: has("visual-cues") ? ("read" as CueIcon) : undefined };
    }),
  );
  const directionBlocks = toDirections(parsed.directions);
  if (has("written-directions")) {
    changes.push({ title: "Every direction in writing, one per line", detail: "Multi-step instructions were split into numbered single steps the student can reread anytime.", barrier: barrierFor(["apd", "adhd"], "Multi-step directions"), need: "apd", evidence: "asha-portal" });
  }

  // ---------- Questions
  const questionBlock = (q: ParsedQuestion): Block => {
    const supports: Block["supports"] = {};
    // "2. Explain:" only introduces 2a and 2b, so it needs no help of its own.
    if (q.stem) return { type: "question", number: q.label, text: emph(lit(q.text)) };
    if (has("reduced-writing") && !q.choices.length) {
      const st = starterFor(q);
      if (st.length) supports.starters = st;
      const bank = vocab.filter((v) => readingWords.toLowerCase().includes(v.toLowerCase()));
      if (bank.length && !isMath(q) && !isTrueFalse(q) && !isMatch(q)) supports.wordBank = bank;
      if (!isMath(q) && !isTrueFalse(q) && !isMatch(q) && !blanksIn(q)) supports.responseOptions = ["Write it", "Type it", "Say it and record it"];
    }
    if (has("explicit-expectations") || has("task-chunks")) supports.length = lengthFor(q) || undefined;
    if (has("quiet-alternatives")) {
      const alt = SPOKEN_ALT.find(([re]) => re.test(q.text))?.[1];
      if (alt) supports.hint = alt;
    }
    if (has("open-ended-scaffold")) {
      const steps = openEndedSteps(q);
      if (steps) supports.steps = steps;
    }
    if (isMath(q) && (has("task-chunks") || has("open-ended-scaffold") || has("chunked-text"))) {
      supports.steps = isBareMath(q) ? sumSteps(q) : ["Underline the numbers you need.", "Decide which operation to use and why.", "Solve, then write the answer with units."];
    }
    return {
      type: "question",
      number: q.label,
      text: emph(lit(q.text)),
      items: q.choices.length ? q.choices : undefined,
      supports: Object.values(supports).some(Boolean) ? supports : undefined,
      icon: has("visual-cues") ? iconFor(q) : undefined,
      minutes: has("task-chunks") ? questionMinutes(q) : undefined,
    };
  };

  const questionSections: Section[] = [];
  const split = has("task-chunks") && parsed.questions.length > 2;
  // Each part of the worksheet keeps its own heading and directions above its questions.
  const inPart = (n: number | undefined) => parsed.questions.filter((q) => q.part === n);
  const groups: { heading?: string; directions: string[]; options?: string[]; questions: ParsedQuestion[] }[] = [
    { directions: [], questions: inPart(undefined).filter((q) => !isBonus(q)) },
    ...parsed.parts.map((p, i) => ({ ...p, questions: inPart(i) })),
    { directions: [], questions: inPart(undefined).filter(isBonus) },
  ].filter((g) => g.questions.length || g.directions.length);
  const bonus = (list: ParsedQuestion[]) => list.length > 0 && list.every(isBonus);
  groups.forEach((g, gi) => {
    const directions = toDirections(g.directions);
    if (g.options) directions.push({ type: "text", text: ["**Choose from:**", ...g.options].join("\n") });
    const name = g.heading || (bonus(g.questions) ? "Bonus" : undefined);
    if (!split || !g.questions.length) {
      questionSections.push({ heading: name ?? "Questions", blocks: [...directions, ...g.questions.map(questionBlock)] });
      return;
    }
    for (let i = 0; i < g.questions.length; ) {
      // Two at a time, not counting a line that only introduces the next ones.
      let end = i;
      for (let n = 0; end < g.questions.length && n < 2; end++) if (!g.questions[end].stem) n++;
      const group = g.questions.slice(i, end);
      const labels = group.filter((q) => !q.stem).map((q) => q.label);
      const which = `question${labels.length > 1 ? "s" : ""} ${labels.join(" & ")}`;
      questionSections.push({
        heading: bonus(group) ? "Bonus" : g.heading ? `${g.heading}, ${which}` : `Answer ${which}`,
        minutes: group.reduce((m, q) => m + questionMinutes(q), 0),
        blocks: [...(i === 0 ? directions : []), ...group.map(questionBlock)],
      });
      i = end;
      const chunks = questionSections.filter((s) => s.heading !== "Brain break").length;
      if (has("movement-breaks") && (i < g.questions.length || gi < groups.length - 1) && chunks % 2 === 0) {
        questionSections.push({ heading: "Brain break", minutes: 2, blocks: [{ type: "break", minutes: 2, icon: "move", text: "Stand up, stretch, and get a drink of water. Then come back to the next step." }] });
      }
    }
  });
  if (has("task-chunks")) {
    changes.push({ title: "Split the work into timed chunks", detail: "Each section is one short task with an estimated time, so the end is always in sight.", barrier: barrierFor(["adhd"], "One long block of work"), need: "adhd", evidence: "segmenting" });
  }
  if (has("reduced-writing")) {
    changes.push({ title: "Lightened the writing load, not the thinking", detail: "Sentence starters, a spelling word bank, and alternative ways to respond — the questions themselves are unchanged.", barrier: "Spelling and handwriting effort competing with ideas", need: "dyslexia", evidence: "udl-expression" });
  }

  // ---------- Break between reading and questions
  const breakSection: Section | null =
    has("movement-breaks") && parsed.passages.length > 0 && totalMinutes >= 10 && !questionSections.some((s) => s.heading === "Brain break")
      ? { heading: "Brain break", minutes: 2, blocks: [{ type: "break", minutes: 2, icon: "move", text: "Stand up, stretch, and get a drink of water. Then come back to the next step." }] }
      : null;
  if (has("movement-breaks") && breakSection) {
    changes.push({ title: "Planned a short break", detail: "A 2-minute structured break between reading and writing.", barrier: "Sustaining attention through the full task", need: "adhd", evidence: "adhd-classroom" });
  }

  // ---------- Example
  const allBare = parsed.questions.length > 0 && parsed.questions.every(isBareMath);
  const allMath = parsed.questions.length > 0 && parsed.questions.filter(isMath).length >= parsed.questions.length / 2;
  const usesEvidence = parsed.questions.some((q) => /\b(evidence|quote|text)\b/i.test(q.text));
  const exampleBlock: Block | null = has("worked-example")
    ? allBare
      ? { type: "example", text: "Example problem (not from your assignment): 1/2 + 1/3 =", items: ["Example answer: 1/2 = 3/6 and 1/3 = 2/6. Then 3/6 + 2/6 = 5/6.", "Notice: it shows each step and then the answer."] }
      : allMath
      ? {
          type: "example",
          text: "Example problem (not from your assignment): A recipe uses 1/2 cup of milk for one batch. How much milk is needed for 3 batches?",
          items: ["Example answer: 3 × 1/2 = 3/2 = 1 1/2 cups of milk.", "Notice: it shows the operation, the work, and the units."],
        }
      : usesEvidence
        ? {
            type: "example",
            text: "Example question (not from your assignment): In \"Goldilocks,\" how does Goldilocks feel about Baby Bear's porridge?",
            items: ["Example answer: Goldilocks likes Baby Bear's porridge. The text says she \"ate it all up,\" which shows she enjoyed it.", "Notice: it answers, quotes the text, and explains what the quote shows."],
          }
        : {
            type: "example",
            text: "Example question (not from your assignment): Why do people wear coats in winter?",
            items: ["Example answer: People wear coats in winter because the air is cold. A coat traps body heat, so the person stays warm.", "Notice: it answers the question, gives a reason, and uses 2 sentences."],
          }
    : null;
  if (exampleBlock) {
    changes.push({ title: "Showed what a complete answer looks like", detail: "A model answer on an unrelated question shows the expected format without giving away any answers.", barrier: barrierFor(["autism"], "No model of the expected answer"), need: "autism", evidence: "ncaep" });
  }

  // ---------- Finish
  const checklistItems = toAnswer.map((q) => `${questionName(q.label)} answered`);
  const selfCheck = [
    !qCount ? "I did everything the directions ask." : qCount === 1 ? "I answered the question." : `I answered all ${qCount} questions.`,
    parsed.questions.some(isMath) ? (parsed.questions.every(isBareMath) ? "I checked each answer a second time." : "Every math answer has units and shows my work.") : parsed.passages.length ? "Each answer uses words from the reading." : "I can read every answer easily.",
    toAnswer.some((q) => /\?.*\band\b|\band (?:what|why|how|who|where|when|explain|describe|give)\b/i.test(q.text)) ? "I answered every part of questions that ask two things." : "My answers make sense when I read them again.",
  ];

  const idea = parsed.passages.map(keyIdeaOf).find(Boolean);
  if (has("predictable-structure")) {
    sections.push({
      heading: "What this is about",
      blocks: [{ type: "text", text: topic ? `This assignment is about ${topic}.` : `You will ${parsed.passages.length ? "read a short text and " : ""}${answerAll}.` }, ...(idea ? [{ type: "keyIdea" as const, text: boldFirst(idea, vocab) }] : [])],
    });
    sections.push({
      heading: "What to do",
      blocks: [
        ...(has("explicit-expectations") ? [{ type: "expectations" as const, items: expectationItems }] : []),
        ...directionBlocks,
      ],
    });
    const work: Block[] = [...vocabBlocks, ...readingSections.flatMap((s) => s.blocks), ...(notesBlock ? [notesBlock] : []), ...(exampleBlock ? [exampleBlock] : []), ...questionSections.flatMap((s) => [...(parsed.parts.some((p) => p.heading && s.heading.startsWith(p.heading)) || s.heading === "Bonus" ? [{ type: "text" as const, text: `**${s.heading}**` }] : []), ...s.blocks])];
    sections.push({ heading: "The work", blocks: work });
    sections.push({
      heading: "When you finish",
      blocks: [{ type: "checklist", items: has("self-check") ? selfCheck : checklistItems }, { type: "text", text: "Hand your work to your teacher. Then start your next task." }],
    });
    changes.push({ title: "Used a predictable four-part layout", detail: "What it's about → What to do → The work → When you finish. The same order every time.", barrier: "Unpredictable format", need: "autism", evidence: "teacch" });
  } else {
    if (has("explicit-expectations")) sections.push({ heading: "Before you start", blocks: [{ type: "expectations", items: expectationItems }] });
    if (vocabBlocks.length) sections.push({ heading: "Words to know", purpose: "Read these first. You will see them in the assignment.", blocks: vocabBlocks });
    if (directionBlocks.length) sections.push({ heading: "Directions", blocks: directionBlocks });
    sections.push(...readingSections);
    if (notesBlock) sections.push({ heading: "Guided notes", purpose: "Fill in the blanks from the reading.", blocks: [notesBlock] });
    if (breakSection) sections.push(breakSection);
    if (exampleBlock) sections.push({ heading: "What a good answer looks like", blocks: [exampleBlock] });
    sections.push(...questionSections);
    if (has("checklist") && !has("self-check")) sections.push({ heading: "Track your progress", blocks: [{ type: "checklist", items: checklistItems }] });
    if (has("self-check")) sections.push({ heading: "Check your work", blocks: [{ type: "checklist", items: has("checklist") ? [...checklistItems, ...selfCheck] : selfCheck }] });
  }

  if (has("checklist")) changes.push({ title: "Made progress visible", detail: "A tick-box list for each question.", barrier: "No visible sense of progress", need: "adhd", evidence: "self-regulation" });
  if (has("literal-language") && swaps.length) {
    changes.push({ title: "Replaced figurative and vague wording", detail: `${swaps.length} phrase${swaps.length === 1 ? "" : "s"} rewritten to say exactly what is meant.`, barrier: barrierFor(["autism"], "Figurative or vague wording"), need: "autism", evidence: "figurative" });
  }
  if (has("highlight-verbs")) changes.push({ title: "Bolded the action in each instruction", detail: "The verb that says what to do stands out in every direction and question.", barrier: "Locating the actual task inside long instructions", need: "adhd", evidence: "udl-knowledge" });

  // ---------- Teacher notes
  if (has("read-aloud")) teacherNotes.push("Allow text-to-speech or a reader for the passage and questions; the student view has a read-aloud button.");
  if (has("check-understanding")) {
    teacherNotes.push("After giving directions, ask the student to point to the step they will do first instead of asking \"Any questions?\"");
    teacherNotes.push("Face the student when speaking, keep background noise low, and give the written directions before speaking them.");
  }
  if (has("quiet-alternatives") && /discuss|partner|talk|video|listen/i.test(source)) teacherNotes.push("A listening-based task is in this assignment — the written option reaches the same objective.");
  if (has("sensory-notes")) teacherNotes.push("Give a 2-minute warning before switching activities, and offer a quieter workspace if the room gets loud. Check with the student which supports they prefer.");
  if (has("movement-breaks")) teacherNotes.push("Breaks are short and structured; a visual timer helps the student return on time.");
  if (profile.expectations === "modify") teacherNotes.push("Modified expectations were requested, but without AI every question stays required. Mark the optional ones yourself.");

  return {
    title: parsed.title ?? "Your assignment",
    studentIntro: `${topic ? `This assignment is about ${topic}. ` : ""}${parsed.passages.length ? "You will read a short text and " : "You will "}${answerAll}.`,
    estimatedMinutes: has("task-chunks") || has("explicit-expectations") ? totalMinutes : undefined,
    sections,
    changes: dedupeChanges(changes),
    teacherNotes,
    barriers,
    preserved: {
      objectives: toAnswer.slice(0, 4).map((q) => `Question ${q.label}: ${q.text.length > 90 ? q.text.slice(0, 87) + "…" : q.text}`),
      vocabulary: vocab,
    },
    languageReplacements: swaps.length ? swaps : undefined,
  };
}

function dedupeChanges(changes: Change[]): Change[] {
  const seen = new Set<string>();
  return changes.filter((c) => (seen.has(c.title) ? false : (seen.add(c.title), true)));
}
