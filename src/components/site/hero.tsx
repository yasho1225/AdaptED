"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { AdaptedDocument } from "@/components/doc/adapted-document";
import { OriginalDocument, barrierRanges } from "@/components/doc/original-document";
import { computeMetrics, detectBarriers, normalize, originalReadingText } from "@/lib/adapt/analyze";
import { SCIENCE } from "@/lib/adapt/curated/science";
import { checkFidelity, readingText } from "@/lib/adapt/fidelity";
import { NEEDS } from "@/lib/adapt/profile";
import { SAMPLES } from "@/lib/adapt/samples";
import type { NeedId } from "@/lib/adapt/types";
import { cn } from "@/lib/utils";

type Version = "original" | NeedId;
/** The order the sheets are held in, with the original in the middle. */
const HAND: Version[] = ["dyslexia", "adhd", "original", "apd", "autism"];
const TABS: Version[] = ["original", "dyslexia", "adhd", "apd", "autism"];
const SAMPLE = SAMPLES[0];

const label = (v: Version) => (v === "original" ? "Original" : NEEDS[v].label);

/** Only the top of each sheet is ever on screen, so only the top is rendered. */
const top = (n: NeedId) => ({ ...SCIENCE[n], sections: SCIENCE[n].sections.slice(0, 3) });

/**
 * First screen: one worksheet spreads into its four versions, like a hand of cards. Picking a version
 * brings that sheet to the front, and the line under the hand gives the numbers AdaptED's own code
 * measured for it.
 */
export function Hero() {
  const [active, setActive] = useState<Version>("original");
  const barriers = useMemo(() => {
    const all = detectBarriers(SAMPLE.text);
    return barrierRanges(normalize(SAMPLE.text).trim(), all).map((r) => all[r.index]);
  }, []);

  const readout = useMemo(() => {
    if (active === "original") return null;
    const f = checkFidelity(SAMPLE.text, SCIENCE[active]);
    return {
      before: computeMetrics(originalReadingText(SAMPLE.text)).avgSentenceLength,
      after: computeMetrics(readingText(SCIENCE[active])).avgSentenceLength,
      kept: f.matchedQuestions,
      total: f.originalQuestions,
    };
  }, [active]);

  /** Place in the hand: 0 is in front, the others go around it, two on each side. */
  const place = (v: Version) => ((HAND.indexOf(v) - HAND.indexOf(active) + 7) % 5) - 2;

  return (
    <section id="top" aria-labelledby="hero-heading" className="relative overflow-hidden">
      <div aria-hidden className="lamp" />
      <div className="container-page relative pt-14 text-center sm:pt-20">
        <h1 id="hero-heading" className="t-display">
          One lesson. <span className="block sm:inline">Every learner.</span>
        </h1>
        <p className="hero-rise t-lead mx-auto mt-5 max-w-[44ch] text-ink-2">Paste in any assignment and get a version your student can use, with the same goals and every change explained.</p>
        <div className="hero-rise mt-8" style={{ "--i": 1 } as React.CSSProperties}>
          <Link href="/studio" className="btn btn-brand px-6 text-lg">
            Adapt an assignment <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>

        <div role="tablist" aria-label="Versions of the worksheet" className="hero-rise mt-12 flex flex-wrap justify-center gap-x-1 gap-y-1" style={{ "--i": 2 } as React.CSSProperties}>
          {TABS.map((v, i) => (
            <button
              key={v}
              type="button"
              role="tab"
              id={`hero-tab-${v}`}
              aria-selected={v === active}
              aria-controls="hero-sheet"
              tabIndex={v === active ? 0 : -1}
              onClick={() => setActive(v)}
              onKeyDown={(e) => {
                if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                e.preventDefault();
                const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length];
                setActive(next);
                document.getElementById(`hero-tab-${next}`)?.focus();
              }}
              className={cn(
                "min-h-11 rounded-lg px-4 text-base transition-colors duration-200",
                v === active ? "bg-surface-3 font-semibold text-ink" : "text-ink-2 hover:text-ink",
              )}
            >
              {label(v)}
            </button>
          ))}
        </div>
      </div>

      <div className="fan mt-6 text-left">
        {HAND.map((v) => {
          const o = place(v);
          const front = o === 0;
          return (
            <div
              key={v}
              id={front ? "hero-sheet" : undefined}
              role={front ? "tabpanel" : undefined}
              aria-labelledby={front ? `hero-tab-${v}` : undefined}
              aria-hidden={!front}
              data-back={front ? undefined : ""}
              onClick={front ? undefined : () => setActive(v)}
              className={cn("fan-card sheet", !front && "cursor-pointer select-none")}
              style={{ "--o": o, "--a": Math.abs(o) } as React.CSSProperties}
            >
              {v === "original" ? (
                <div className="px-6 py-6 sm:px-9 sm:py-8">
                  <OriginalDocument text={SAMPLE.text} barriers={barriers} className="text-[0.95rem] text-ink-2" />
                </div>
              ) : (
                <AdaptedDocument assignment={top(v)} need={v} headingLevel={3} />
              )}
            </div>
          );
        })}
        <div aria-hidden className="fan-fade" />
      </div>

      <div className="container-page relative z-30 mt-1 flex min-h-28 content-start sm:-mt-10 sm:min-h-20 flex-wrap items-center justify-center gap-x-6 gap-y-3 pb-6 text-center" aria-live="polite">
        {readout && active !== "original" ? (
          <>
            <p className="text-ink-2">
              Words per sentence:{" "}
              <b className="tnum text-ink">
                {readout.before.toFixed(0)} <span aria-hidden>→</span>
                <span className="sr-only">to</span> {readout.after.toFixed(0)}
              </b>
              . Questions kept:{" "}
              <b className="tnum text-ink">
                {readout.kept} of {readout.total}
              </b>
              .
            </p>
            <Link href={`/studio?need=${active}`} className="btn btn-ghost btn-sm">
              Open this version <ArrowRight className="size-4" aria-hidden />
            </Link>
          </>
        ) : (
          <p className="text-ink-2">
            A grade {SAMPLE.grade} science worksheet. The <span className="mark">highlights</span> are {barriers.length} things that could get in a student’s way.
          </p>
        )}
      </div>
    </section>
  );
}
