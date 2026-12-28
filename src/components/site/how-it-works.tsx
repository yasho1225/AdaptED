"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { CheckVisual, FindVisual, StudentVisual } from "./how-visuals";

const STEPS = [
  {
    title: "It finds what’s hard",
    body: "AdaptED marks what could get in the way: long sentences, too many steps at once, sayings, long words.",
    Visual: FindVisual,
  },
  {
    title: "You choose the help",
    body: "Pick what the student needs, and turn any kind of help on or off. You never type names or medical details.",
    Visual: StudentVisual,
  },
  {
    title: "AI writes, AdaptED checks",
    body: "Every question kept, no answers given away. AdaptED counts the questions, choices, and key words itself, and puts back anything missing.",
    Visual: CheckVisual,
  },
];

/** Three steps beside one working picture. Choosing a step opens it and changes the picture. */
export function HowItWorks() {
  const [active, setActive] = useState(0);
  const Visual = STEPS[active].Visual;

  return (
    <section id="how" aria-labelledby="how-heading" className="band py-20 sm:py-28">
      <div className="container-page">
        <h2 id="how-heading" className="t-head">
          How it works
        </h2>
        <div className="mt-10 grid gap-10 lg:min-h-[34rem] lg:grid-cols-12 lg:items-start">
          <ol className="lg:col-span-5">
            {STEPS.map((s, i) => {
              const on = i === active;
              return (
                <li key={s.title} className="border-t border-rule last:border-b">
                  <h3>
                    <button
                      type="button"
                      id={`how-step-${i}`}
                      aria-expanded={on}
                      aria-controls={`how-step-${i}-body`}
                      aria-disabled={on || undefined}
                      onClick={() => setActive(i)}
                      className={cn("w-full py-5 text-left text-2xl transition-colors duration-200", on ? "cursor-default text-ink" : "text-ink-3 hover:text-ink")}
                    >
                      {s.title}
                    </button>
                  </h3>
                  <div id={`how-step-${i}-body`} role="region" aria-labelledby={`how-step-${i}`} hidden={!on} className="-mt-2 pb-6">
                    <p className="max-w-[44ch] text-ink-2">{s.body}</p>
                  </div>
                </li>
              );
            })}
          </ol>
          <div aria-hidden className="lg:col-span-7">
            <Visual />
          </div>
        </div>
      </div>
    </section>
  );
}
