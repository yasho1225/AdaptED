"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Download, Sparkles } from "lucide-react";
import { AdaptedDocument } from "@/components/doc/adapted-document";
import { NEEDS, writtenIn } from "@/lib/adapt/profile";
import type { AdaptResult, FallbackReason } from "@/lib/adapt/types";
import { PDF_UNSUPPORTED_LANGUAGES, assignmentToPlainText, downloadAdaptedPdf } from "@/lib/export-pdf";
import { cn } from "@/lib/utils";

export type ResultTab = "transform" | "student" | "why" | "teacher" | "compare";

const REASONS: Record<FallbackReason, string> = {
  no_api_key: "AI isn’t set up on this server",
  quota_exceeded: "the AI has reached its limit for now",
  rate_limited: "the AI is busy right now",
  api_error: "the AI had a problem",
  invalid_output: "the AI’s answer didn’t pass AdaptED’s checks",
  server_error: "AdaptED’s server had a problem",
  unreachable: "AdaptED’s server couldn’t be reached",
};

/** One quiet line: where this version came from, and what AdaptED's own code measured. */
export function ResultSummary({ result, onRunLive }: { result: AdaptResult; onRunLive: () => void }) {
  const { before, after } = result.metrics;
  const f = result.fidelity;
  const origin =
    result.source === "ai"
      ? "Made just now by AI. Read it over before you share it."
      : result.source === "curated"
        ? "Pre-made example, not made just now."
        : `Made without AI, because ${REASONS[result.fallbackReason ?? "api_error"]}. ${result.profile.supports.length ? "The help is added, but the wording stays close to the original. Compare the two before you share it." : "No kinds of help are turned on, so it is close to the original."}`;
  return (
    <div className="space-y-1.5 text-base text-ink-2">
      <dl className="flex flex-wrap gap-x-6 gap-y-1">
        <Metric label="Questions kept">
          {!f.originalQuestions ? "none found" : f.unsure.length ? `${f.matchedQuestions} found, please check` : `${f.matchedQuestions} of ${f.originalQuestions}`}
          {f.restored.length > 0 && <span className="font-normal text-warn"> ({f.restored.length} put back word for word)</span>}
        </Metric>
        <Metric label="Words per sentence">
          <Change from={before.avgSentenceLength} to={after.avgSentenceLength} />
        </Metric>
        <Metric label="Reading level, about grade">
          <Change from={before.gradeLevel} to={after.gradeLevel} />
        </Metric>
      </dl>
      <p className="flex flex-wrap items-center gap-x-3 text-sm text-ink-3">
        <span>{origin}</span>
        {result.source !== "ai" && result.fallbackReason !== "no_api_key" && (
          <button type="button" onClick={onRunLive} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-ink underline decoration-ink-3 underline-offset-[0.2em] hover:decoration-ink lg:min-h-9">
            <Sparkles className="size-3.5" aria-hidden /> {result.source === "curated" ? "Make it with AI now" : "Try AI again"}
          </button>
        )}
      </p>
      {f.unsure.length > 0 && (
        <div className="rounded-lg bg-warn-soft px-4 py-3 text-base text-warn">
          <p className="font-semibold">{f.unsure.length > 2 && f.unsure.length * 2 > f.matchedQuestions ? "AdaptED couldn’t read this layout well. Please compare the whole page with your original. These lines may be missing or mixed up:" : f.unsure.length === 1 ? "One line of your original may be missing or mixed up. Please check it:" : `${f.unsure.length} lines of your original may be missing or mixed up. Please check them:`}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {f.unsure.slice(0, 5).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {f.unsure.length > 5 && <p className="mt-1">And {f.unsure.length - 5} more.</p>}
        </div>
      )}
      {result.notices.map((n) => (
        <p key={n} className="text-sm text-warn">
          {n}
        </p>
      ))}
    </div>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-1.5">
      <dt>{label}:</dt>
      <dd className="tnum font-semibold text-ink">{children}</dd>
    </div>
  );
}

/** Only shown as a change when it is one: rounding both to the same number says "stayed the same". */
function Change({ from, to }: { from: number; to: number }) {
  if (from.toFixed(1) === to.toFixed(1)) return <>{to.toFixed(1)}, same as before</>;
  return (
    <>
      {from.toFixed(1)} <span aria-hidden>→</span>
      <span className="sr-only">to</span> {to.toFixed(1)}
    </>
  );
}

export function ResultActions({ result }: { result: AdaptResult }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const printOnly = PDF_UNSUPPORTED_LANGUAGES.has(result.profile.language);
  return (
    <div className="flex flex-wrap gap-2">
      {!printOnly && (
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await downloadAdaptedPdf(result);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Download className="size-4" aria-hidden /> {busy ? "Getting it ready…" : "Download PDF"}
        </button>
      )}
      <button type="button" className={cn("btn btn-sm", printOnly ? "btn-primary" : "btn-ghost")} onClick={() => window.print()}>
        {printOnly ? "Print / save as PDF" : "Print"}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(assignmentToPlainText(result.assignment));
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? "Copied" : "Copy text"}
      </button>
      <span className="sr-only" role="status">
        {copied ? "Copied to clipboard" : ""}
      </span>
    </div>
  );
}

export function TeacherPanel({ result }: { result: AdaptResult }) {
  const p = result.profile;
  return (
    <div className="grid gap-5 @3xl:grid-cols-2">
      <div data-ui className="panel p-6">
        <h3 className="font-sans text-base font-bold">Tips for giving this to your student</h3>
        {result.assignment.teacherNotes.length ? (
          <ul className="mt-3 space-y-3">
            {result.assignment.teacherNotes.map((n, i) => (
              <li key={i} className="flex gap-3">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-ink" aria-hidden />
                <span>{n}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-ink-2">No special tips for this version.</p>
        )}
        {!PDF_UNSUPPORTED_LANGUAGES.has(p.language) && (
          <div className="mt-5 border-t border-rule pt-4">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => void downloadAdaptedPdf(result, "teacher")}>
              <Download className="size-4" aria-hidden /> Download the teacher page
            </button>
            <p className="mt-2 text-sm text-ink-3">These tips and every change, for your own files. The student’s PDF never names what the student needs help with.</p>
          </div>
        )}
      </div>
      <div data-ui className="panel p-6">
        <h3 className="font-sans text-base font-bold">About this student</h3>
        <dl className="mt-3 space-y-2 text-[0.95rem]">
          <div>
            <dt className="text-sm text-ink-3">Needs help with</dt>
            <dd className="font-semibold">{p.needs.map((n) => NEEDS[n].label).join(" + ")}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-3">Learning goals</dt>
            <dd className="font-semibold">{p.expectations === "accommodate" ? "The same as the rest of the class" : "Changed by the teacher"}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-3">Kinds of help</dt>
            <dd>{p.supports.length} turned on</dd>
          </div>
        </dl>
        <p className="mt-4 border-t border-rule pt-4 text-sm text-ink-2">
          AdaptED helps with a student&apos;s IEP or 504 plan. It never replaces the plan, or what you, the specialists, and the student know. Ask the student what helps them.
        </p>
      </div>
    </div>
  );
}

const TABS: [ResultTab, string][] = [
  ["transform", "Before and after"],
  ["student", "Student view"],
  ["why", "What changed"],
  ["teacher", "Teacher notes"],
  ["compare", "All four"],
];

export function ResultTabs({ tab, onTab, disabled }: { tab: ResultTab; onTab: (t: ResultTab) => void; disabled: boolean }) {
  return (
    <div role="tablist" aria-label="Result views" className="flex min-w-0 flex-wrap gap-1">
      {TABS.map(([id, label], i) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`tab-${id}`}
          aria-selected={tab === id}
          aria-controls={`panel-${id}`}
          tabIndex={tab === id ? 0 : -1}
          disabled={disabled && tab !== id}
          className="tab @max-3xl:!px-2"
          onClick={() => onTab(id)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
              e.preventDefault();
              const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length][0];
              onTab(next);
              document.getElementById(`tab-${next}`)?.focus();
            }
          }}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Hidden copy of the student document used by window.print(). It sits on the body, outside the scrolling panes, so every page prints. */
export function PrintCopy({ result }: { result: AdaptResult }) {
  return createPortal(
    <div id="print-root" className="on-paper hidden print:block" aria-hidden>
      <AdaptedDocument assignment={result.assignment} need={result.profile.needs[0]} needs={result.profile.needs} headingLevel={3} language={writtenIn(result)} />
    </div>,
    document.body,
  );
}
