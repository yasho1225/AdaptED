import { describe, expect, it } from "vitest";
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
