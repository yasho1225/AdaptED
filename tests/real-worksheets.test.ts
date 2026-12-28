import { describe, expect, it, vi } from "vitest";
import { parseAssignment } from "@/lib/adapt/analyze";
import { checkFidelity, studentText } from "@/lib/adapt/fidelity";
import { adaptOffline } from "@/lib/adapt/offline-engine";
import { defaultProfile } from "@/lib/adapt/profile";
import { NEED_IDS } from "@/lib/adapt/types";

/** Worksheets as teachers really paste them: blanks, lost line breaks, no numbers, parts that restart. */
const VOLCANO = `Name: ________ Date: ______
Volcanoes Worksheet
Directions: Read the text below, then answer each question.

Volcanoes form when magma from deep inside the Earth rises to the surface. Magma is melted rock that is lighter than the solid rock around it.

1) What is magma?
2) Why does magma rise?
3) Describe an eruption.
_______________________
_______________________`;
const ONE_LINE = "The Water Cycle. Water evaporates from oceans when the sun heats it. The vapor rises and condenses into clouds. 1. What makes water evaporate? 2. Where does the vapor go? 3. What is condensation?";
const ESSAY = "Explain the causes of World War I. Your essay should be 5 paragraphs and include a thesis statement and a conclusion.";
const PARTS = "Cells\n\nPart A\n1. What is a cell?\n2. Name two parts of a cell.\n\nPart B\n1. How do plant and animal cells differ?\n2. Draw a plant cell.";
const TEA = `The Boston Tea Party

In 1773 Parliament passed the Tea Act, which allowed the British East India Company to sell tea directly to the colonies. Colonists were furious because they had no representatives in Parliament.

1. Why were the colonists angry?`;

describe("pasted worksheets", () => {
  it("reads directions, and ignores name lines and answer blanks", () => {
    const p = parseAssignment(VOLCANO);
    expect(p.title).toBe("Volcanoes Worksheet");
    expect(p.directions).toEqual(["Read the text below, then answer each question."]);
    expect(p.questions.map((q) => q.text)).toEqual(["What is magma?", "Why does magma rise?", "Describe an eruption."]);
  });

  it("finds questions when the paste lost its line breaks", () => {
    const p = parseAssignment(ONE_LINE);
    expect(p.title).toBe("The Water Cycle");
    expect(p.questions.map((q) => q.label)).toEqual(["1", "2", "3"]);
  });

  it("does not mistake numbers in a sentence for questions", () => {
    expect(parseAssignment("Trip\n\nThe bus leaves at 3. We had 24 cookies in 1. It was fun.\n\n1. How many cookies?").questions).toHaveLength(1);
  });

  it("treats an essay prompt as the task", () => {
    expect(parseAssignment(ESSAY).questions).toHaveLength(1);
  });

  it("gives every question its own label when parts restart at 1", () => {
    expect(parseAssignment(PARTS).questions.map((q) => q.label)).toEqual(["A1", "A2", "B1", "B2"]);
  });

  it.each([VOLCANO, ONE_LINE, ESSAY, PARTS, TEA])("keeps every question for every need", (text) => {
    for (const need of NEED_IDS) expect(checkFidelity(text, adaptOffline(text, defaultProfile(need))).missing).toEqual([]);
  });

  it("teaches words with real meanings, but never the answer to a question", () => {
    const vocab = (t: string) => adaptOffline(t, defaultProfile("dyslexia")).sections.flatMap((s) => s.blocks.filter((b) => b.type === "vocab"));
    expect(vocab(TEA).find((b) => b.term === "furious")?.definition).toBe("Very angry.");
    const condensation = vocab(ONE_LINE).find((b) => b.term === "condensation");
    expect(condensation?.definition ?? "").not.toMatch(/turns into a liquid/i);
    expect(vocab(VOLCANO).find((b) => b.term === "magma")?.definition ?? "").not.toMatch(/melted rock/i);
  });

  it("splits a closing 'which' clause into its own sentence", () => {
    expect(studentText(adaptOffline(TEA, defaultProfile("dyslexia"))).replace(/\*\*/g, "")).toContain("passed the Tea Act. This allowed the British");
  });
});

describe("when the server can't answer", () => {
  it.each([["a timeout page", () => Promise.resolve(new Response("<html>504</html>", { status: 504 })), "server_error"], ["no connection", () => Promise.reject(new TypeError("Failed to fetch")), "unreachable"]])(
    "the browser builds the version itself: %s",
    async (_name, respond, reason) => {
      vi.stubGlobal("fetch", vi.fn(respond));
      const { requestAdaptation } = await import("@/lib/adapt/client");
      const r = await requestAdaptation(TEA, defaultProfile("adhd"));
      expect(r.source).toBe("offline");
      expect(r.fallbackReason).toBe(reason);
      expect(r.fidelity.missing).toEqual([]);
      vi.unstubAllGlobals();
    },
  );
});
