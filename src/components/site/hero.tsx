"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { AdaptedDocument } from "@/components/doc/adapted-document";
import { barrierRanges } from "@/components/doc/original-document";
import { computeMetrics, detectBarriers, normalize, originalReadingText } from "@/lib/adapt/analyze";
import { SCIENCE } from "@/lib/adapt/curated/science";
import { checkFidelity, readingText } from "@/lib/adapt/fidelity";
import { NEEDS } from "@/lib/adapt/profile";
import { SAMPLES } from "@/lib/adapt/samples";
import type { NeedId } from "@/lib/adapt/types";
import { useMotion } from "@/components/motion/motion-provider";
import { cn } from "@/lib/utils";
import { frameUrl } from "./opening-frames";
import { useOpening } from "./use-opening";

type Version = "original" | NeedId;
/** The order the sheets are held in, with the original in the middle. */
const HAND: Version[] = ["dyslexia", "adhd", "original", "apd", "autism"];
const TABS: Version[] = ["original", "dyslexia", "adhd", "apd", "autism"];
const SAMPLE = SAMPLES[0];

const label = (v: Version) => (v === "original" ? "Original" : NEEDS[v].label);

/** Only the top of each sheet is ever on screen, so only the top is rendered. */
const top = (n: NeedId) => ({ ...SCIENCE[n], sections: SCIENCE[n].sections.slice(0, 3) });

/** The worksheet as printed. It must match the rendered sheet line for line, so marks take no room. */
function PrintedSheet({ marks }: { marks: { start: number; end: number }[] }) {
  const text = normalize(SAMPLE.text).trim();
  const pieces: React.ReactNode[] = [];
  let cursor = 0;
  marks.forEach((m, i) => {
    pieces.push(
      text.slice(cursor, m.start),
      <mark key={m.start} className="print-mark" style={{ "--n": i / marks.length } as React.CSSProperties}>
        {text.slice(m.start, m.end)}
      </mark>,
    );
    cursor = m.end;
  });
  pieces.push(text.slice(cursor));
  return <div className="print-page">{pieces}</div>;
}

/**
 * First screen: a crumpled worksheet that opens as the page is scrolled. Flat, it becomes the real
 * thing: its barriers are marked, then it is dealt into its four versions, like a hand of cards.
 * Picking a version brings that sheet to the front, and the line under the hand gives the numbers
 * AdaptED's own code measured for it. Calm mode starts at the end, with nothing to scroll through.
 */
export function Hero() {
  const { calm } = useMotion();
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useOpening(section, canvas, calm);
  const [active, setActive] = useState<Version>("original");
  const marks = useMemo(() => barrierRanges(normalize(SAMPLE.text).trim(), detectBarriers(SAMPLE.text)), []);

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

  /** Keyboard users reach the hand before scrolling to it, so take them there. */
  const showHand = () => {
    const el = section.current;
    if (calm || !el || el.dataset.stage === "dealt") return;
    window.scrollTo({ top: el.offsetTop + el.offsetHeight - window.innerHeight, behavior: "instant" });
  };

  return (
    <section ref={section} id="top" aria-labelledby="hero-heading" className="opening">
      <div className="opening-stage">
        <div aria-hidden className="lamp" />

        <h1 id="hero-heading" className="opening-title">
          <span className="opening-line-1">One lesson.</span> <span className="opening-line-2">Every learner.</span>
        </h1>
        <div className="opening-intro">
          <p className="t-lead text-ink-2">Paste in any assignment and get a version your student can use.</p>
          <Link href="/studio" className="btn btn-brand mt-5 px-6 text-lg">
            Adapt an assignment <ArrowRight className="size-4" aria-hidden />
          </Link>
        </div>

        <div aria-hidden className="opening-paper">
          {/* The first picture is in the page itself, so the ball is there before any script runs. */}
          <picture>
            <source media="(max-width: 639px)" srcSet={frameUrl(0, true)} />
            <img src={frameUrl(0)} alt="" width={1000} height={1250} fetchPriority="high" />
          </picture>
          <canvas ref={canvas} width={1000} height={1250} />
        </div>

        <p className="opening-count">
          <b className="tnum">{marks.length} things</b> could stop a student here.
        </p>

        <div role="tablist" aria-label="Versions of the worksheet" className="opening-tabs" onFocus={showHand}>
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
                "min-h-11 rounded-lg px-3 text-base transition-colors duration-200 sm:px-4",
                v === active ? "bg-surface-3 font-semibold text-ink" : "text-ink-2 hover:text-ink",
              )}
            >
              {label(v)}
            </button>
          ))}
        </div>

        <div className="hand">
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
                className={cn("hand-sheet sheet", !front && "cursor-pointer select-none")}
                style={{ "--o": o, "--a": Math.abs(o) } as React.CSSProperties}
              >
                {v === "original" ? <PrintedSheet marks={marks} /> : <AdaptedDocument assignment={top(v)} need={v} headingLevel={3} />}
              </div>
            );
          })}
        </div>

        <div className="opening-readout" aria-live="polite">
          {readout ? (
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
            <p className="text-ink-2">The same worksheet, four ways in. Pick one.</p>
          )}
        </div>
      </div>
    </section>
  );
}
