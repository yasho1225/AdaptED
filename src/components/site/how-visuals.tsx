"use client";

import { useMemo } from "react";
import { Check, Lock } from "lucide-react";
import { SCIENCE } from "@/lib/adapt/curated/science";
import { checkFidelity } from "@/lib/adapt/fidelity";
import { NEEDS, SUPPORTS } from "@/lib/adapt/profile";
import { SAMPLES } from "@/lib/adapt/samples";
import { NEED_IDS } from "@/lib/adapt/types";
import { cn } from "@/lib/utils";

/*
 * The two "How it works" pictures. Each one is the product itself, built from the same
 * grade 7 science worksheet and the same code the studio runs: real supports,
 * the real pre-made versions, and fidelity numbers computed on the spot.
 */

const SAMPLE = SAMPLES[0];

/* 1 · Learn about the student ---------------------------------------- */

export function StudentVisual() {
  const need = "dyslexia" as const;

  return (
    <div data-ui className="panel p-5 sm:p-6">
      <p className="text-lg font-bold">Your student</p>
      <p className="mt-3 text-sm font-semibold text-ink-2">Needs help with</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {NEED_IDS.map((n) => (
          <li
            key={n}
            className={cn(
              `need-${n}`,
              "rounded-lg border px-3 py-1.5 text-sm font-semibold",
              n === need ? "border-ink bg-ink text-paper" : "border-rule-strong text-ink-2",
            )}
          >
            {NEEDS[n].label}
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm font-semibold text-ink-2">Kinds of help</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {NEEDS[need].defaultSupports.map((s) => (
          <li key={s} className="inline-flex items-center gap-1.5 rounded-lg bg-paper-2 px-3 py-1.5 text-sm font-semibold">
            <Check className="size-3.5" strokeWidth={3} aria-hidden /> {SUPPORTS[s].label}
          </li>
        ))}
      </ul>
      <p className="mt-5 text-sm font-semibold text-ink-2">Learning goals</p>
      <p className="mt-1 font-bold">The same as the rest of the class</p>
      <p className="mt-6 flex items-center gap-2 border-t border-rule pt-4 text-sm text-ink-2">
        <Lock className="size-4 shrink-0" aria-hidden /> No names. No medical details. Nothing is kept on our side.
      </p>
    </div>
  );
}

/* 2 · Check the work -------------------------------------------------- */

function Tick() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0 text-ok" aria-hidden>
      <path d="M5 12.5l4.2 4.2L19 7.4" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function CheckVisual() {
  const rows = useMemo(
    () =>
      NEED_IDS.map((n) => {
        const f = checkFidelity(SAMPLE.text, SCIENCE[n]);
        const vocab = f.vocabularyKept.length + f.vocabularyDropped.length;
        return { n, f, vocab };
      }),
    [],
  );

  return (
    <div data-ui className="panel overflow-hidden">
      <div className="border-b border-rule px-5 py-3 sm:px-6">
        <p className="font-bold">Checked by AdaptED&apos;s code, not by the AI</p>
        <p className="text-sm text-ink-3">The same grade {SAMPLE.grade} worksheet, all four versions</p>
      </div>
      <table className="w-full text-left text-sm">
        <thead className="text-ink-3">
          <tr className="border-b border-rule">
            <th className="px-5 py-2 font-semibold sm:px-6">Version</th>
            <th className="px-2 py-2 font-semibold">Questions</th>
            <th className="px-2 py-2 font-semibold">Choices</th>
            <th className="px-2 py-2 pr-5 font-semibold sm:pr-6">Key words</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ n, f, vocab }) => (
            <tr key={n} className={cn(`need-${n}`, "border-b border-rule last:border-0")}>
              <th scope="row" className="px-5 py-3 font-bold sm:px-6">
                <span className="flex items-center gap-2">
                  {NEEDS[n].label}
                </span>
              </th>
              <td className="px-2 py-3">
                <span className="tnum flex items-center gap-1.5 tnum font-bold">
                  {f.matchedQuestions}/{f.originalQuestions} {f.missing.length === 0 && <Tick />}
                </span>
              </td>
              <td className="px-2 py-3">
                <span className="flex items-center gap-1.5 font-bold">{f.choicesPreserved ? <>kept <Tick /></> : "missing"}</span>
              </td>
              <td className="px-2 py-3 pr-5 sm:pr-6">
                <span className="tnum flex items-center gap-1.5 tnum font-bold">
                  {f.vocabularyKept.length}/{vocab} {f.vocabularyDropped.length === 0 && <Tick />}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
