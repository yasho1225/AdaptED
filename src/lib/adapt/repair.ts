import { parseAssignment } from "./analyze";
import { normalizeLabel } from "./fidelity";
import type { AdaptedAssignment, Block } from "./types";

/**
 * Puts text back where the page looks for it. The model sometimes returns a question's own words in
 * "items", the list meant for answer choices, which showed the question as a choice to tick and could
 * lose the question of a multiple-choice item altogether.
 */
export function repairBlocks(source: string, a: AdaptedAssignment): AdaptedAssignment {
  const originals = new Map(parseAssignment(source).questions.map((q) => [normalizeLabel(q.label), q]));

  const question = (b: Block): Block => {
    const original = originals.get(normalizeLabel(b.number));
    const items = b.items ?? [];
    if (b.text) {
      // The same words twice: once as the question, once as a "choice".
      const rest = items.filter((it) => it.trim() !== b.text!.trim());
      return { ...b, items: rest.length ? rest : undefined };
    }
    const choices = original?.choices.length ?? 0;
    if (!choices) return { ...b, text: items.join(" "), items: undefined };
    if (items.length > choices) return { ...b, text: items.slice(0, items.length - choices).join(" "), items: items.slice(-choices) };
    // Only the choices came back: the question itself comes from the teacher's original.
    return { ...b, text: original!.text };
  };

  const fix = (b: Block): Block[] => {
    if (b.type === "question") return [question(b)];
    if (b.type === "checklist" || b.type === "expectations") return b.items?.length || !b.text ? [b] : [{ ...b, text: undefined, items: [b.text] }];
    if (["text", "keyIdea", "direction", "tip"].includes(b.type) && !b.text && b.items?.length) return b.items.map((text) => ({ ...b, text, items: undefined }));
    return [b];
  };

  return { ...a, sections: a.sections.map((s) => ({ ...s, blocks: s.blocks.flatMap(fix) })) };
}
