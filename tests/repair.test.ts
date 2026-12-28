import { describe, expect, it } from "vitest";
import { repairBlocks } from "@/lib/adapt/repair";
import { checkFidelity, restoreMissingQuestions } from "@/lib/adapt/fidelity";
import { parseAdaptedAssignment } from "@/lib/adapt/schema";
import type { AdaptedAssignment, Block } from "@/lib/adapt/types";

const SOURCE = "Plants\n\n1. Why do plants need light?\n2. Which is a producer?\nA. Fox\nB. Clover";
const EMPTY: AdaptedAssignment = { title: "Plants", studentIntro: "", sections: [], changes: [], teacherNotes: [], barriers: [], preserved: { objectives: [], vocabulary: [] } };
const repaired = (blocks: Block[]) =>
  repairBlocks(SOURCE, { title: "Plants", studentIntro: "", sections: [{ heading: "Questions", blocks }], changes: [], teacherNotes: [], barriers: [], preserved: { objectives: [], vocabulary: [] } } as AdaptedAssignment).sections[0].blocks;

describe("text the model put in the wrong place", () => {
  it("moves a question out of the answer choices", () => {
    expect(repaired([{ type: "question", number: "1", items: ["Why do plants need light?"] }])[0]).toMatchObject({ text: "Why do plants need light?", items: undefined });
  });
  it("brings back the question when only its choices came", () => {
    expect(repaired([{ type: "question", number: "2", items: ["A. Fox", "B. Clover"] }])[0]).toMatchObject({ text: "Which is a producer?", items: ["A. Fox", "B. Clover"] });
  });
  it("splits a question from its choices when they came in one list", () => {
    expect(repaired([{ type: "question", number: "2", items: ["Which one makes food?", "A. Fox", "B. Clover"] }])[0]).toMatchObject({ text: "Which one makes food?", items: ["A. Fox", "B. Clover"] });
  });
  it("drops a choice that only repeats the question", () => {
    expect(repaired([{ type: "question", number: "1", text: "Why light?", items: ["Why light?"] }])[0].items).toBeUndefined();
  });
  it("gives each listed direction its own step", () => {
    expect(repaired([{ type: "direction", items: ["Read.", "Answer."] }]).map((b) => b.text)).toEqual(["Read.", "Answer."]);
  });
  it("fills in a question that came with only its number, and keeps its help", () => {
    const a = parseAdaptedAssignment({ title: "Plants", studentIntro: "", sections: [{ heading: "Questions", blocks: [{ type: "question", number: "1", text: "", supports: { hint: "Think of a leaf." } }, { type: "question", number: "2" }, { type: "question", number: "9" }] }], changes: [], teacherNotes: [], barriers: [], preserved: { objectives: [], vocabulary: [] } })!;
    const blocks = repairBlocks(SOURCE, a).sections[0].blocks;
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({ text: "Why do plants need light?", supports: { hint: "Think of a leaf." } });
    expect(blocks[1]).toMatchObject({ text: "Which is a producer?", items: ["A. Fox", "B. Clover"] });
  });
  it("doesn't take True and False for the question", () => {
    const source = "Cells\n\n7. T or F  All cells have a nucleus.";
    const out = repairBlocks(source, { ...EMPTY, sections: [{ heading: "Quiz", blocks: [{ type: "question", number: "7", items: ["True", "False"] }] }] });
    expect(out.sections[0].blocks[0].text).toContain("All cells have a nucleus.");
    expect(out.sections[0].blocks[0].items).toEqual(["True", "False"]);
  });
  it("leaves a translated question alone", () => {
    const out = repairBlocks(SOURCE, { ...EMPTY, sections: [{ heading: "Q", blocks: [{ type: "question", number: "1", items: ["¿Por qué necesitan luz las plantas?"] }] }] }, false);
    expect(out.sections[0].blocks[0].text).toBe("¿Por qué necesitan luz las plantas?");
  });
  it("turns a question written as plain text into the question", () => {
    const out = repaired([{ type: "text", text: "Why do plants need light? Write two sentences." }]);
    expect(out).toEqual([{ type: "question", number: "1", text: "Why do plants need light? Write two sentences." }]);
  });
});

describe("questions the model left out", () => {
  const at = (blocks: Block[], missing: string[]) => restoreMissingQuestions("Plants\n\n1. Why light?\n2. Why water?\n3. Why soil?", { ...EMPTY, sections: [{ heading: "Q", blocks }] }, missing).sections;
  it("go back beside their neighbours, in order", () => {
    expect(at([{ type: "question", number: "2", text: "Why water?" }], ["1", "3"])[0].blocks.map((b) => b.number)).toEqual(["1", "2", "3"]);
    expect(at([{ type: "question", number: "3", text: "Why soil?" }], ["1", "2"])[0].blocks.map((b) => b.number)).toEqual(["1", "2", "3"]);
  });
  it("go to the end when none is there", () => {
    expect(at([{ type: "text", text: "Read." }], ["1", "2", "3"])[1].blocks.map((b) => b.number)).toEqual(["1", "2", "3"]);
  });
});

describe("a true or false question in other words", () => {
  const source = "Cells\n\n1. T or F  All cells have a nucleus.\n2. Name one part of a plant cell.";
  const check = (...texts: string[]) => checkFidelity(source, { ...EMPTY, sections: [{ heading: "Quiz", blocks: texts.map((text, i) => ({ type: "question" as const, number: String(i + 1), text, items: i ? undefined : ["True", "False"] })) }] }).unsure;
  it("is found", () => expect(check("True or False: All cells have a nucleus.", "Name one part of a plant cell.")).toEqual([]));
  it("is still reported when its statement is gone", () => expect(check("True or False:", "Name one part of a plant cell.").join()).toContain("All cells"));
});
