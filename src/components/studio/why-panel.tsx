import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { NEEDS } from "@/lib/adapt/profile";
import { getResearch } from "@/lib/adapt/research";
import type { AdaptResult } from "@/lib/adapt/types";
import { cn } from "@/lib/utils";

export function WhyPanel({ result }: { result: AdaptResult }) {
  const a = result.assignment;
  const f = result.fidelity;
  return (
    <div className="grid gap-6 @5xl:grid-cols-[1fr_18rem]">
      <div>
        <ol data-ui className="panel divide-y divide-rule">
          {a.changes.map((c, i) => {
            const src = getResearch(c.evidence);
            const tone = c.need === "all" ? "" : `need-${c.need}`;
            return (
              <li key={i} className={cn("grid gap-3 p-5 sm:p-6 @3xl:grid-cols-12 @3xl:gap-6", tone)}>
                <div className="@3xl:col-span-5">
                  <h3 className="text-base leading-snug">{c.title}</h3>
                  {c.need !== "all" && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-[color:var(--need)]">
                      <span aria-hidden className="size-2 rounded-full bg-[color:var(--need)]" />
                      {NEEDS[c.need].label}
                    </p>
                  )}
                  <p className="mt-2 text-[0.95rem] text-ink-2">{c.detail}</p>
                </div>
                <div className="@3xl:col-span-3">
                  {c.barrier && c.barrier !== "—" && (
                    <p className="text-sm">
                      <span className="block font-bold text-ink-3">What it fixes</span>
                      <span className="mark">{c.barrier.length > 140 ? c.barrier.slice(0, 137) + "…" : c.barrier}</span>
                    </p>
                  )}
                </div>
                {src && (
                  <a href={src.url} target="_blank" rel="noreferrer" className="group text-sm @3xl:col-span-4">
                    <span className="flex items-center gap-1 font-bold text-ink underline decoration-ink-3/60 underline-offset-[0.2em] group-hover:decoration-brand">
                      {src.label} <ArrowUpRight className="size-3.5" aria-hidden />
                      <span className="sr-only">(opens in a new tab)</span>
                    </span>
                    <span className="mt-0.5 block text-ink-3">{src.supports}</span>
                  </a>
                )}
              </li>
            );
          })}
        </ol>

        {a.languageReplacements && a.languageReplacements.length > 0 && (
          <div data-ui className="panel mt-6 overflow-x-auto p-5">
            <h3 className="font-sans text-base font-bold">Sayings made clear</h3>
            <table className="mt-3 w-full min-w-[28rem] text-left text-[0.95rem]">
              <thead className="text-sm text-ink-3">
                <tr>
                  <th className="pb-2 font-semibold">Before</th>
                  <th className="pb-2 font-semibold">After</th>
                </tr>
              </thead>
              <tbody>
                {a.languageReplacements.map((r, i) => (
                  <tr key={i} className="border-t border-rule align-top">
                    <td className="py-2 pr-4 text-ink-2 line-through decoration-ink-3/60">{r.original}</td>
                    <td className="py-2 font-semibold">{r.replacement}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <aside className="space-y-4">
        <div data-ui className="panel p-5">
          <h3 className="flex items-center gap-2 font-sans text-base font-bold">
            <ShieldCheck className={cn("size-5", f.passed ? "text-ok" : "text-warn")} aria-hidden /> {f.passed ? "Every question we found is here" : "Please check"}
          </h3>
          <p className="mt-1 text-xs text-ink-3">AdaptED checked this itself. Still, compare it with your original before you share it.</p>
          <dl className="mt-3 space-y-2 text-sm">
            <Row label="Questions kept" value={f.originalQuestions ? `${f.matchedQuestions} / ${f.originalQuestions}` : "None found"} ok={f.originalQuestions > 0 && f.missing.length === 0} />
            {f.restored.length > 0 && <Row label="Put back word for word" value={f.restored.join(", ")} ok={false} />}
            <Row label="Answer choices kept" value={f.choicesPreserved ? "All" : "Some missing"} ok={f.choicesPreserved} />
            {f.unsure.length > 0 && <Row label="Lines missing or mixed up" value={String(f.unsure.length)} ok={false} />}
            {f.altered.length > 0 && <Row label="Reworded, please check" value={f.altered.map((q) => `#${q}`).join(", ")} ok={false} />}
            <Row label="Key words kept" value={f.vocabularyKept.length ? f.vocabularyKept.join(", ") : "—"} ok={f.vocabularyDropped.length === 0} />
            {f.vocabularyDropped.length > 0 && <Row label="Key words missing" value={f.vocabularyDropped.join(", ")} ok={false} />}
          </dl>
        </div>
        {a.preserved.objectives.length > 0 && (
          <div data-ui className="panel p-5">
            <h3 className="font-sans text-base font-bold">Same learning goals</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-2">
              {a.preserved.objectives.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}

function Row({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-t border-rule pt-2 first:border-0 first:pt-0">
      <dt className="text-ink-2">{label}</dt>
      <dd className={cn("text-right font-bold", ok ? "text-ok" : "text-warn")}>{value}</dd>
    </div>
  );
}
