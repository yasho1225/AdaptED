"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useMotion } from "@/components/motion/motion-provider";
import { requestAdaptation } from "@/lib/adapt/client";
import type { CreateRequest, CreateResult } from "@/lib/adapt/create";
import { MAX_SOURCE } from "@/lib/adapt/limits";
import { NEEDS, defaultProfile } from "@/lib/adapt/profile";
import { SAMPLES } from "@/lib/adapt/samples";
import type { AdaptResult, LearnerProfile, NeedId } from "@/lib/adapt/types";
import { CompareAll } from "./compare-all";
import { ProfilePanel } from "./profile-panel";
import { PrintCopy, ResultActions, ResultSummary, ResultTabs, TeacherPanel, type ResultTab } from "./result-panel";
import { SourcePanel } from "./source-panel";
import { StudentView } from "./student-view";
import { OriginalPane, TransformView } from "./transform-view";
import { useDraft } from "./use-draft";
import { WhyPanel } from "./why-panel";

/**
 * The workspace: the assignment and the student on the left, the document on the right. On wide
 * screens it fills the window and each side scrolls on its own; on phones it is one column.
 */
export function Studio({ initialNeed }: { initialNeed?: NeedId }) {
  const { scrollToEl } = useMotion();
  const [source, setSource] = useState(SAMPLES[0].text);
  const [profile, setProfile] = useState<LearnerProfile>(() => defaultProfile(initialNeed ?? "dyslexia"));
  const [result, setResult] = useState<AdaptResult | null>(null);
  const [ran, setRan] = useState<{ source: string; profile: LearnerProfile } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<ResultTab>("transform");
  const abortRef = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const run = useCallback(
    async (src: string, prof: LearnerProfile, opts: { live?: boolean } = {}) => {
      if (!src.trim()) {
        setError("First, add an assignment. Paste it, upload a file, or pick a sample.");
        return;
      }
      const over = src.trim().length - MAX_SOURCE;
      if (over > 0) {
        setError(`Your assignment is ${over.toLocaleString("en-US")} characters too long. Take out a part and adapt it on its own.`);
        return;
      }
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      setLoading(true);
      setRan({ source: src, profile: prof });
      setTab("transform");
      // On wide screens the result has its own scroll area; on phones it sits below the settings.
      requestAnimationFrame(() => {
        const el = resultRef.current;
        if (!el) return;
        el.scrollTo({ top: 0 });
        if (window.matchMedia("(max-width: 1023px)").matches) scrollToEl(el);
      });
      try {
        const r = await requestAdaptation(src, prof, { signal: controller.signal, live: opts.live });
        if (controller.signal.aborted) return;
        setResult(r);
      } catch (e) {
        if (controller.signal.aborted) return;
        setRan(null);
        setError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [scrollToEl],
  );

  // What was open in this tab before; otherwise, coming from "Open this version", that version right away.
  // Looking at a sample from the home page, until the teacher puts in a text of their own.
  const [visiting, setVisiting] = useState(!!initialNeed);
  const changeSource = (v: string) => {
    setSource(v);
    if (!visiting) return;
    setVisiting(false);
    // So a reload brings back their text, not the sample.
    window.history.replaceState(null, "", "/studio");
  };
  useDraft(
    { source, profile, ran: loading ? null : ran, result: loading ? null : result },
    visiting,
    (d) => {
      setSource(d.source);
      setProfile(d.profile);
      if (d.ran && d.result) {
        setRan(d.ran);
        setResult(d.result);
      }
    },
    () => {
      if (initialNeed) void run(SAMPLES[0].text, defaultProfile(initialNeed));
    },
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  const stale = !!ran && !loading && (ran.source !== source || JSON.stringify(ran.profile) !== JSON.stringify(profile));
  const shown = ran && !loading ? result : null;

  // A new assignment from "Create one with AI": load it, match the grade, and adapt it right away.
  // A starter outline (no AI) needs the teacher's reading first, so it waits for the Adapt button.
  const onCreated = (r: CreateResult, req: CreateRequest) => {
    const p = { ...profile, grade: req.grade };
    changeSource(r.text);
    setProfile(p);
    setError(null);
    if (r.source === "ai") void run(r.text, p);
  };

  const openVersion = (need: NeedId) => {
    if (!ran) return;
    const p = { ...defaultProfile(need), grade: ran.profile.grade, language: ran.profile.language };
    setProfile(p);
    void run(ran.source, p);
  };

  const needLabel = profile.needs.map((n) => NEEDS[n].label).join(" + ");

  return (
    <div id="studio" className="lg:grid lg:h-[calc(100dvh-4rem)] lg:grid-cols-[25rem_minmax(0,1fr)] xl:grid-cols-[27rem_minmax(0,1fr)]">
      <h1 className="sr-only">Adapt an assignment</h1>

      <div className="no-print flex min-h-0 flex-col bg-surface lg:border-r lg:border-rule">
        <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-width:thin]">
          <SourcePanel
            value={source}
            onChange={(v) => {
              changeSource(v);
              setError(null);
            }}
            onCreated={onCreated}
          />
          <ProfilePanel profile={profile} onChange={setProfile} />
        </div>
        <div className="sticky bottom-0 z-10 border-t border-rule bg-surface p-4 sm:px-6">
          {error && (
            <p role="alert" className="mb-3 rounded-lg bg-warn-soft px-4 py-2.5 text-base text-warn">
              {error}
            </p>
          )}
          {stale && (
            <p className="mb-2 text-center text-sm text-ink-2" role="status">
              You changed something. Update to see it.
            </p>
          )}
          <button type="button" className="btn btn-brand min-h-14 w-full whitespace-normal text-lg" onClick={() => void run(source, profile)} disabled={loading}>
            {loading ? "Adapting…" : `${stale ? "Update" : "Adapt"} for ${needLabel}`}
            {!loading && <ArrowRight className="size-4 shrink-0" aria-hidden />}
          </button>
        </div>
      </div>

      <div ref={resultRef} className="@container min-h-0 scroll-mt-20 lg:overflow-y-auto" aria-busy={loading}>
        <p className="sr-only" role="status">
          {loading ? "Making the new version" : shown ? "The new version is ready" : ""}
        </p>
        {!ran ? (
          <div className="mx-auto hidden h-full max-w-[52rem] p-8 lg:block">
            <OriginalPane source={source} title="Your assignment" need={profile.needs[0]} className="h-full" />
          </div>
        ) : (
          <div className="flex min-h-full flex-col gap-4 p-4 sm:p-6 ">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <ResultTabs tab={tab} onTab={setTab} disabled={!shown} />
              {shown && <ResultActions result={shown} />}
            </div>
            {shown && <ResultSummary result={shown} onRunLive={() => void run(ran.source, ran.profile, { live: true })} />}

            {/* Stays on the page once there is a result, so ticks and filled-in blanks survive a look at another tab. */}
            {shown && (
              <div role="tabpanel" id="panel-student" aria-labelledby="tab-student" hidden={tab !== "student"} className="min-h-0 flex-1">
                <StudentView key={shown.generatedAt} result={shown} open={tab === "student"} />
              </div>
            )}
            {(tab !== "student" || !shown) && (
            <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="min-h-0 flex-1">
              {tab === "transform" || !shown ? (
                <TransformView source={ran.source} profile={ran.profile} result={shown} loading={loading} />
              ) : tab === "why" ? (
                <WhyPanel result={shown} />
              ) : tab === "teacher" ? (
                <TeacherPanel result={shown} />
              ) : (
                <CompareAll source={ran.source} base={ran.profile} onOpen={openVersion} />
              )}
            </div>
            )}
            {shown && <PrintCopy result={shown} />}
          </div>
        )}
      </div>
    </div>
  );
}
