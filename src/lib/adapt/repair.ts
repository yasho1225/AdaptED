import { parseAssignment, type ParsedQuestion } from "./analyze";
import { contentWords, normalizeLabel } from "./fidelity";
import type { AdaptedAssignment, Block } from "./types";

const plain = (text: string) => text.replace(/\*\*/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/** Does this text ask the teacher's question, or is it only its answer choices ("True False")? */
function asks(text: string, original: ParsedQuestion): boolean {
  const want = contentWords(original.text);
  if (!want.size) return plain(text).includes(plain(original.text));
  const got = contentWords(text);
  return [...want].filter((w) => got.has(w)).length / want.size >= 0.34;
}

/**
 * Puts text back where the page looks for it. The model sometimes returns a question's own words in
 * "items", the list meant for answer choices, sends a question with its number and help but no words, or
 * writes the question as plain text. Each showed a question wrongly or moved it to the end of the page.
 * `english` is false for a translation, whose words can't be compared with the original.
 */
export function repairBlocks(source: string, a: AdaptedAssignment, english = true): AdaptedAssignment {
  const questions = parseAssignment(source).questions;
  const originals = new Map(questions.map((q) => [normalizeLabel(q.label), q]));

  const question = (b: Block): Block[] => {
    const original = originals.get(normalizeLabel(b.number));
    const items = b.items ?? [];
    if (b.text) {
      // The same words twice: once as the question, once as a "choice".
      const rest = items.filter((it) => it.trim() !== b.text!.trim());
      return [{ ...b, items: rest.length ? rest : undefined }];
    }
    if (!items.length) return original ? [{ ...b, text: original.text, items: original.choices.length ? original.choices : undefined }] : [];
    const choices = original?.choices.length ?? 0;
    if (!choices) {
      const text = items.join(" ");
      return [original && english && !asks(text, original) ? { ...b, text: original.text } : { ...b, text, items: undefined }];
    }
    if (items.length > choices) return [{ ...b, text: items.slice(0, items.length - choices).join(" "), items: items.slice(-choices) }];
    // Only the choices came back: the question itself comes from the teacher's original.
    return [{ ...b, text: original!.text }];
  };

  const fix = (b: Block): Block[] => {
    if (b.type === "question") return question(b);
    if (b.type === "checklist" || b.type === "expectations") return b.items?.length || !b.text ? [b] : [{ ...b, text: undefined, items: [b.text] }];
    if (["text", "keyIdea", "direction", "tip"].includes(b.type) && !b.text && b.items?.length) return b.items.map((text) => ({ ...b, text, items: undefined }));
    return [b];
  };

  const sections = a.sections.map((s) => ({ ...s, blocks: s.blocks.flatMap(fix) }));

  // A question written as plain text becomes a question, so it isn't added a second time.
  const here = new Set(sections.flatMap((s) => s.blocks.filter((b) => b.type === "question").map((b) => normalizeLabel(b.number))));
  for (const q of questions) {
    if (here.has(normalizeLabel(q.label)) || q.choices.length || contentWords(q.text).size < 3) continue;
    const words = plain(q.text);
    for (const s of sections) {
      const i = s.blocks.findIndex((b) => (b.type === "text" || b.type === "direction") && plain(b.text ?? "").replace(/^\(?\w{1,2}[.):]\s+/, "").startsWith(words));
      if (i < 0) continue;
      s.blocks[i] = { ...s.blocks[i], type: "question", number: q.label, text: s.blocks[i].text!.replace(/^\(?\w{1,2}[.):]\s+/, "") };
      break;
    }
  }
  return { ...a, sections: sections.filter((s) => s.blocks.length) };
}
