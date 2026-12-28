import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { parseAssignment, splitSentences } from "@/lib/adapt/analyze";
import { checkFidelity } from "@/lib/adapt/fidelity";
import { withoutAi } from "@/lib/adapt/finalize";
import { defaultProfile } from "@/lib/adapt/profile";
import { NEED_IDS, type AdaptedAssignment, type NeedId } from "@/lib/adapt/types";
import { assignmentToPlainText } from "@/lib/export-pdf";

/** Worksheets an independent reviewer pasted in, where parts of them silently went missing. */
const QUIZ = `Colonial America Quiz   Name: ______ Date: _____

Part A: Vocabulary
Match each word to its meaning.
1. boycott
2. tax

Part B: Short answer
1. The Stamp Act taxed ____ and ____.
2. The capital of France is: a) Rome b) Paris c) Bern d) Oslo
3. Explain:
a) What did the Stamp Act do?
b) Why were people angry?
4. True or false: The king agreed.

BONUS: Who threw the tea?`;
const INFORMAL = "evaporation hw\nq1 whats evaporation\nq2 draw the water cycle\nq3. how do clouds form??\nread pgs 40-45 in the book\nextra credit: find a cloud pic";
const SUMS = "1. 45 + 38 =\n2. 3/4 + 1/8 = ____\n3. 9 x 7\n4. 2/3 ÷ 1/6";
const ESSAY = "Write a five-paragraph essay of about 500 words explaining the causes of World War I.";
const SPANISH = "El ciclo del agua\n\nEl agua se evapora de los océanos cuando el sol la calienta. El vapor sube y se condensa en las nubes.\n\n1. ¿Qué hace que el agua se evapore?\n2. ¿Dónde va el vapor?";

const make = (text: string, need: NeedId) => withoutAi(text, defaultProfile(need), "unreachable");
const question = (text: string, need: NeedId, n: string) => make(text, need).assignment.sections.flatMap((s) => s.blocks).find((b) => b.type === "question" && b.number === n)!;

describe("reading awkward worksheets", () => {
  it("keeps parts, choices on one line, blanks and the bonus question", () => {
    const p = parseAssignment(QUIZ);
    expect(p.title).toBe("Colonial America Quiz");
    expect(p.parts.map((x) => x.heading)).toEqual(["Part A: Vocabulary", "Part B: Short answer"]);
    expect(p.passages).toEqual([]);
    expect(p.questions.map((q) => q.label)).toEqual(["A1", "A2", "B1", "B2", "B3", "B3a", "B3b", "B4", "Bonus"]);
    expect(p.questions[2].text).toBe("The Stamp Act taxed ____ and ____.");
    expect(p.questions[3].choices).toEqual(["a) Rome", "b) Paris", "c) Bern", "d) Oslo"]);
  });

  it("reads questions numbered the informal way, and the lines after them", () => {
    const p = parseAssignment(INFORMAL);
    expect(p.questions.map((q) => q.text)).toEqual(["whats evaporation", "draw the water cycle", "how do clouds form??", "find a cloud pic"]);
    expect(p.directions).toEqual(["read pgs 40-45 in the book"]);
  });

  it("joins a label to the question on the next line", () => {
    expect(parseAssignment("Question 1:\nWhat is a cell?\n\nQuestion 2\nWhat is DNA?").questions.map((q) => q.text)).toEqual(["What is a cell?", "What is DNA?"]);
  });

  it("drops only the room to write after a finished question", () => {
    expect(parseAssignment("1. What is 3 + 4? ______\n2. Plants need ______").questions.map((q) => q.text)).toEqual(["What is 3 + 4?", "Plants need ______"]);
  });

  it("does not end a sentence at an abbreviation", () => {
    expect(splitSentences("Dr. Smith met John F. Kennedy. They talked.")).toHaveLength(2);
  });

  it.each([QUIZ, INFORMAL, SUMS, ESSAY, SPANISH])("nothing is lost or doubtful, for every need", (text) => {
    for (const need of NEED_IDS) {
      const f = make(text, need).fidelity;
      expect(f.missing).toEqual([]);
      expect(f.unsure).toEqual([]);
    }
  });
});

describe("Questions kept", () => {
  const only = (text: string, number = "1"): AdaptedAssignment => ({ title: "Quiz", studentIntro: "", sections: [{ heading: "Questions", blocks: [{ type: "question", number, text }] }], changes: [], teacherNotes: [], barriers: [], preserved: { objectives: [], vocabulary: [] } });

  it("says so when a blank went missing", () => {
    expect(checkFidelity("1. The Stamp Act taxed ____ and ____.", only("The Stamp Act taxed ____.")).unsure).toHaveLength(1);
  });
  it("says so when a question it didn't recognise is gone", () => {
    const f = checkFidelity("1. Why did the colonists protest?\n\n* Bonus round * Who dumped the crates overboard that night?", only("Why did the colonists protest?"));
    expect(f.passed).toBe(false);
    expect(f.unsure.join(" ")).toContain("crates overboard");
  });
  it("counts the questions a student answers, not the lines that introduce them", () => {
    expect(make(QUIZ, "adhd").fidelity).toMatchObject({ originalQuestions: 8, matchedQuestions: 8 });
    expect(assignmentToPlainText(make(QUIZ, "adhd").assignment)).toContain("I answered all 8 questions.");
  });
});

describe("help added without AI", () => {
  it("fits the kind of sum", () => {
    expect(question(SUMS, "adhd", "1").supports?.steps).toBeUndefined();
    expect(question(SUMS, "adhd", "2").supports?.steps?.[0]).toMatch(/bottom numbers match/);
    expect(question(SUMS, "adhd", "4").supports?.steps?.[0]).toMatch(/^Flip/);
  });
  it("gives an essay the length and time it asks for", () => {
    const q = question(ESSAY, "autism", "1");
    expect(q.supports?.length).toBe("About 500 words");
    expect(make(ESSAY, "autism").assignment.estimatedMinutes).toBeGreaterThanOrEqual(40);
  });
  it("asks for no sentences where none are needed", () => {
    expect(question(QUIZ, "autism", "B4").supports?.length).toBe("Write true or false");
    expect(question(QUIZ, "autism", "B1").supports?.length).toBe("Fill in 2 blanks");
  });
  it("keeps starters in the order the question asks", () => {
    const starters = (t: string) => question(t, "dyslexia", "1").supports?.starters?.map((s) => (/alike/.test(s) ? "alike" : "different"));
    expect(starters("1. How are fog and clouds different? How are they similar?")).toEqual(["different", "alike"]);
    expect(starters("1. How are fog and clouds similar?")).toEqual(["alike"]);
  });
  it("never makes a heading or a direction the key idea", () => {
    for (const t of [QUIZ, INFORMAL]) expect(make(t, "dyslexia").assignment.sections.flatMap((s) => s.blocks).some((b) => b.type === "keyIdea")).toBe(false);
  });
  it("warns that its help is in English when the worksheet isn't", () => {
    expect(make(SPANISH, "adhd").notices.join(" ")).toMatch(/in English only/);
    expect(make(QUIZ, "adhd").notices).toEqual([]);
  });
});

/** Messy worksheets, one file each, with the questions a teacher would count. */
const SHEETS: Record<string, string[]> = {
  "fog.txt": ["1", "2", "Bonus"],
  "hatchet.txt": ["1", "2", "3"],
  "lab.txt": ["1", "2"],
  "matching.txt": ["1", "2", "3", "4", "5", "6", "7", "8"],
  "moon.txt": ["1", "2", "3", "B1", "B2"],
  "oneline.txt": ["1", "2", "3"],
  "planets.txt": ["1", "2", "3", "4"],
  "roman.txt": ["A1", "A2", "A3", "B1", "B2", "C1"],
  "spelling.txt": ["A", "B", "C"],
  "water.txt": ["1"],
  "bread.txt": ["1", "2"],
  "rosa.txt": ["1", "2", "3", "4"],
  "roman-parts.txt": ["1", "1i", "1ii", "1iii", "2", "2a", "2b", "2c", "3"],
  "columns.txt": ["1", "2", "3", "4", "5"],
  "qa.txt": ["1", "2", "3"],
  "animals.txt": ["A", "B", "C"],
  "essay.txt": ["1"],
  "lab-table.txt": ["1", "2", "B1", "B2"],
  "guide.txt": ["1", "2", "3"],
  "grammar.txt": ["1", "2", "3"],
  "match-lower.txt": ["1", "2", "3"],
};
const DIR = "tests/worksheets/";

describe.each(Object.entries(SHEETS))("messy worksheet %s", (file, labels) => {
  const text = readFileSync(DIR + file, "utf8");

  it("is in the list, with every question found and no false alarm", () => {
    expect(readdirSync(DIR).sort()).toEqual(Object.keys(SHEETS).sort());
    expect(parseAssignment(text).questions.map((q) => q.label)).toEqual(labels);
    for (const need of NEED_IDS) expect(make(text, need).fidelity).toMatchObject({ missing: [], unsure: [], passed: true });
  });

  it("raises the alarm for any question that is taken out, whatever the parser thinks", () => {
    const a = make(text, "adhd").assignment;
    for (const label of labels) {
      const without = { ...a, sections: a.sections.map((s) => ({ ...s, blocks: s.blocks.filter((b) => !(b.type === "question" && b.number === label)) })) };
      expect(checkFidelity(text, without, "english", [], true).unsure, label).not.toEqual([]);
    }
  });
});

describe("tables, poems and maths words", () => {
  const read = (f: string) => assignmentToPlainText(make(readFileSync(DIR + f, "utf8"), "dyslexia").assignment);
  it("keeps their lines", () => {
    expect(read("planets.txt")).toContain("Mars | 2 | 24.6 hours\nJupiter | 95 | 9.9 hours");
    expect(read("fog.txt")).toContain("The fog comes\non little cat feet.");
  });
  it("leaves a reading whole", () => {
    expect(parseAssignment(readFileSync(DIR + "water.txt", "utf8")).passages).toEqual(["Water evaporates from oceans and lakes. It rises, cools, and forms clouds. Then it falls as rain or snow."]);
    expect(parseAssignment(readFileSync(DIR + "bread.txt", "utf8")).directions).toEqual(["Read the text, then answer."]);
  });
  it("notices parts that were run together", () => {
    const merged: AdaptedAssignment = { title: "Quiz", studentIntro: "", sections: [{ heading: "Questions", blocks: [{ type: "question", number: "1", text: "Answer each part. i) Who fought? ii) When did it end?" }] }], changes: [], teacherNotes: [], barriers: [], preserved: { objectives: [], vocabulary: [] } };
    expect(checkFidelity("1. Answer each part.\ni) Who fought?\nii) When did it end?", merged).unsure).not.toEqual([]);
  });
  it("keeps a direction above the questions it is for", () => {
    for (const [f, d, q] of [["guide.txt", "Answer in complete sentences.", "Why do people vote?"], ["grammar.txt", "Rewrite the sentences", "Ava plays soccer."]]) {
      const t = read(f);
      expect(t.indexOf(d), f).toBeGreaterThan(t.indexOf(f === "guide.txt" ? "democracy" : "swim read"));
      expect(t.indexOf(d), f).toBeLessThan(t.indexOf(q));
    }
  });
  it("gives no maths help to a writing task", () => {
    expect(assignmentToPlainText(make(readFileSync(DIR + "hatchet.txt", "utf8"), "adhd").assignment)).not.toMatch(/numbers|operation|units/);
  });
});
