import { isTrueFalseText } from "./analyze";
import type { Block } from "./types";

/** "Question 2b", or just "Bonus" for one the teacher named instead of numbered. */
export function questionName(label: string | undefined): string {
  return !label ? "Question" : /^[a-z]{3,}/i.test(label) ? label : `Question ${label}`;
}

/** Lines to write on under a question on paper: none for a choice, a blank, or "2." when "2a" comes next. */
export function answerLines(b: Block, next?: Block): number {
  const text = b.text ?? "";
  if (b.items?.length || /_{2,}/.test(text)) return 0;
  if (b.number && next?.type === "question" && new RegExp(`^${b.number}[a-h]$`, "i").test(next.number ?? "")) return 0;
  if (isTrueFalseText(text) || /true or false|the letter/i.test(b.supports?.length ?? "")) return 1;
  if (/\bessay\b|\bparagraphs\b|\b\d{3}\s*words\b/i.test(`${text} ${b.supports?.length ?? ""}`)) return 14;
  return 3;
}
