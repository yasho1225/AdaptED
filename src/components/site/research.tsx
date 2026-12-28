"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { NEEDS, SUPPORTS } from "@/lib/adapt/profile";
import { RESEARCH } from "@/lib/adapt/research";
import { NEED_IDS, type NeedId } from "@/lib/adapt/types";
import { cn } from "@/lib/utils";
import { ExternalLink } from "./external-link";

/** The organisations whose guidance the rules follow, in the order the sentence names them. */
const ORGS: { name: string; href: string }[] = [
  { name: "CAST’s Universal Design for Learning", href: RESEARCH["udl-language"].url.replace(/representation\/.*$/, "") },
  { name: "the International Dyslexia Association", href: RESEARCH["ida-accommodations"].url },
  { name: "ASHA", href: RESEARCH["asha-capd"].url },
  { name: "the British Dyslexia Association", href: RESEARCH["bda-style"].url },
  { name: "TEACCH", href: RESEARCH.teacch.url },
  { name: "NCAEP", href: RESEARCH.ncaep.url },
];

const STUDIES = ["tts-meta", "letter-spacing", "dyslexia-fonts", "guided-notes", "figurative", "self-regulation", "segmenting"];

const linkClass = "text-ink underline decoration-ink-3/60 underline-offset-[0.2em] hover:decoration-ink";

/**
 * What each version adds and why, one version at a time: what it is for, and each kind of help it
 * starts with, linked to its source. The guidance behind the rules is one
 * sentence; the studies wait behind one disclosure.
 */
export function Research() {
  const [active, setActive] = useState<NeedId>("dyslexia");
  const supports = NEEDS[active].defaultSupports;

  const select = (n: NeedId, focus = false) => {
    setActive(n);
    if (focus) document.getElementById(`versions-tab-${n}`)?.focus();
  };

  return (
    <section id="research" aria-labelledby="research-heading" className="py-20 sm:py-28">
      <div className="container-page">
        <h2 id="research-heading" className="t-head">
          Built on research
        </h2>
        <p className="mt-4 max-w-[52ch] text-ink-2">Each version starts with help that research supports for that need. Every kind of help links to its source, and you can turn any of it off.</p>

        <div role="tablist" aria-label="Versions" className="mt-10 flex flex-wrap gap-1">
          {NEED_IDS.map((n, i) => (
            <button
              key={n}
              type="button"
              role="tab"
              id={`versions-tab-${n}`}
              aria-selected={active === n}
              aria-controls="versions-panel"
              tabIndex={active === n ? 0 : -1}
              onClick={() => select(n)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  select(NEED_IDS[(i + (e.key === "ArrowRight" ? 1 : NEED_IDS.length - 1)) % NEED_IDS.length], true);
                }
              }}
              className={cn("min-h-11 rounded-lg px-4 text-base transition-colors duration-200", active === n ? "bg-surface-3 font-semibold text-ink" : "text-ink-2 hover:text-ink")}
            >
              {NEEDS[n].label}
            </button>
          ))}
        </div>

        <div role="tabpanel" id="versions-panel" aria-labelledby={`versions-tab-${active}`} className="mt-8 grid gap-10 lg:min-h-[24rem] lg:grid-cols-12">
          <p className="max-w-[18ch] text-[clamp(1.5rem,1.2rem+1.2vw,2.25rem)] leading-tight font-medium tracking-[-0.015em] lg:col-span-5">{NEEDS[active].tagline}</p>
          <ul className="grid content-start gap-x-10 sm:grid-cols-2 lg:col-span-7">
            {supports.map((id) => {
              const s = SUPPORTS[id];
              const source = RESEARCH[s.evidence[0]];
              return (
                <li key={id} className="border-t border-rule py-5">
                  <p className="font-semibold">{s.label}</p>
                  <p className="mt-1 text-base text-ink-2">{s.description}</p>
                  {source && (
                    <ExternalLink href={source.url} className="-mb-3 inline-block py-3 text-sm text-ink-3 underline decoration-ink-3/50 underline-offset-[0.2em] hover:text-ink">
                      {source.label}
                    </ExternalLink>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <p className="mt-12 max-w-[64ch] text-ink-2">
          The rules follow guidance from{" "}
          {ORGS.map((o, i) => (
            <span key={o.name}>
              {i > 0 && (i === ORGS.length - 1 ? ", and " : ", ")}
              <ExternalLink href={o.href} className={linkClass}>
                {o.name}
              </ExternalLink>
            </span>
          ))}
          .
        </p>

        <details className="group/studies mt-6 rounded-xl bg-surface">
          <summary className="flex min-h-16 list-none items-center justify-between gap-4 rounded-xl px-6 py-4 font-semibold transition-colors duration-200 hover:bg-surface-2 sm:px-7 [&::-webkit-details-marker]:hidden">
            Peer-reviewed studies ({STUDIES.length})
            <ChevronDown className="size-5 shrink-0 transition-transform duration-200 group-open/studies:rotate-180" aria-hidden />
          </summary>
          <ul className="hidden gap-x-8 gap-y-4 px-6 pt-2 pb-7 group-open/studies:grid sm:grid-cols-2 sm:px-7 lg:grid-cols-3">
            {STUDIES.map((id) => {
              const r = RESEARCH[id];
              return (
                <li key={id}>
                  <ExternalLink href={r.url} className="group block text-ink">
                    <span className="font-bold underline decoration-ink-3/60 underline-offset-[0.2em] group-hover:decoration-brand">{r.label}</span>
                    <span className="block text-sm text-ink-2">{r.citation}</span>
                  </ExternalLink>
                </li>
              );
            })}
          </ul>
        </details>
      </div>
    </section>
  );
}
