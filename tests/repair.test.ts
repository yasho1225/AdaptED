import { describe, expect, it } from "vitest";
import { repairBlocks } from "@/lib/adapt/repair";
import type { AdaptedAssignment, Block } from "@/lib/adapt/types";

const SOURCE = "Plants\n\n1. Why do plants need light?\n2. Which is a producer?\nA. Fox\nB. Clover";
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
});
