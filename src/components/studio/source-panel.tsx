"use client";

import { useRef, useState } from "react";
import { FileText, Sparkles, Upload } from "lucide-react";
import { MAX_SOURCE } from "@/lib/adapt/limits";
import type { CreateRequest, CreateResult } from "@/lib/adapt/create";
import { SAMPLES } from "@/lib/adapt/samples";
import { extractFileText } from "@/lib/extract-file";
import { cn } from "@/lib/utils";
import { CreateForm } from "./create-form";

type Mode = "use" | "create";

export function SourcePanel({ value, onChange, onCreated }: { value: string; onChange: (v: string) => void; onCreated: (r: CreateResult, req: CreateRequest) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("use");
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "error" | "ok"; msg?: string }>({ kind: "idle" });

  const created = (r: CreateResult, req: CreateRequest) => {
    setMode("use");
    setStatus(
      r.source === "ai"
        ? { kind: "ok", msg: `Created just now by AI: “${r.title}”. Check the facts and change anything you like. It is being adapted for your student below.` }
        : { kind: "ok", msg: r.source === "outline" && req.include === "reading" ? "AI isn’t available right now, so this is a starter outline with question ideas. Replace the line in [brackets] with your own reading, then press Adapt." : "AI isn’t available right now, so this is a starter outline with question ideas. Edit it, then press Adapt." },
    );
    onCreated(r, req);
  };
  const tabs: [Mode, string, typeof FileText][] = [
    ["use", "Use mine", FileText],
    ["create", "Create with AI", Sparkles],
  ];
  const over = value.trim().length - MAX_SOURCE;
  const activeSample = SAMPLES.find((s) => s.text === value)?.id;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setStatus({ kind: "busy", msg: `Opening ${file.name}…` });
    try {
      const text = await extractFileText(file);
      onChange(text);
      setStatus({ kind: "ok", msg: `Loaded ${file.name}. Look it over before you continue.` });
    } catch (e) {
      setStatus({ kind: "error", msg: e instanceof Error ? e.message : "Couldn't read that file." });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <section aria-labelledby="assignment-heading" className="px-4 py-6 sm:px-6">
      <h2 id="assignment-heading" className="text-xl font-semibold">Your assignment</h2>

      <div role="tablist" aria-label="How to start" className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-paper-2 p-1">
        {tabs.map(([m, label, Icon]) => (
          <button
            key={m}
            role="tab"
            id={`source-tab-${m}`}
            aria-selected={mode === m}
            aria-controls={`source-panel-${m}`}
            tabIndex={mode === m ? 0 : -1}
            onClick={() => setMode(m)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const next = m === "use" ? "create" : "use";
                setMode(next);
                document.getElementById(`source-tab-${next}`)?.focus();
              }
            }}
            className="tab inline-flex items-center justify-center gap-2"
          >
            <Icon className="size-4" aria-hidden /> {label}
          </button>
        ))}
      </div>

      {mode === "create" ? (
        <div role="tabpanel" id="source-panel-create" aria-labelledby="source-tab-create" className="flex flex-1 flex-col">
          <CreateForm onCreated={created} onError={(msg) => setStatus(msg ? { kind: "error", msg } : { kind: "idle" })} />
        </div>
      ) : (
      <div role="tabpanel" id="source-panel-use" aria-labelledby="source-tab-use" className="flex flex-1 flex-col">
      <div className="mt-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <label htmlFor="assignment-text" className="text-sm font-semibold text-ink-2">
          Paste it here
        </label>
        <div className="flex gap-2">
          {value && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                onChange("");
                setStatus({ kind: "idle" });
                document.getElementById("assignment-text")?.focus();
              }}
            >
              Clear
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()} disabled={status.kind === "busy"}>
            <Upload className="size-4" aria-hidden /> Upload a file
          </button>
        </div>
        <input ref={fileRef} type="file" accept=".pdf,.docx,.txt,.md,application/pdf,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="sr-only" tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} aria-hidden />
      </div>

      <div
        className="relative mt-2 flex-1"
        onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
        onDrop={(e) => {
          // Dragged text still drops into the box as usual.
          const file = e.dataTransfer.files?.[0];
          if (!file) return;
          e.preventDefault();
          void onFile(file);
        }}
      >
        <textarea
          id="assignment-text"
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            // "Loaded …" is about the text that was there before.
            setStatus({ kind: "idle" });
          }}
          aria-invalid={over > 0 || undefined}
          placeholder={"Paste your assignment here: the directions, any reading, and the questions.\n\nYou can also drag a PDF or Word file here."}
          className="field block h-36 resize-y text-base leading-relaxed"
          aria-describedby="source-help source-status"
        />
      </div>

      <p id="source-help" className="mt-2 text-sm text-ink-3">
        Leave out student names. Emails and phone numbers are removed for you.
      </p>
      {over > 0 && (
        <p className="tnum mt-2 rounded-lg bg-warn-soft px-4 py-2.5 text-base text-warn" role="status">
          This is {over.toLocaleString("en-US")} characters too long. AdaptED reads up to {MAX_SOURCE.toLocaleString("en-US")} at a time, so take out a part and adapt it on its own.
        </p>
      )}
      <fieldset className="mt-4">
        <legend className="text-sm font-semibold text-ink-2">Or try a sample</legend>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SAMPLES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={activeSample === s.id}
              onClick={() => {
                onChange(s.text);
                setStatus({ kind: "idle" });
              }}
              className="group chip !px-2.5 text-left"
            >
              <span>{s.subject}</span>
              <span aria-hidden className="text-xs font-normal text-ink-3 group-aria-pressed:text-ink-2">Gr {s.grade}</span>
              <span className="sr-only">, grade {s.grade}</span>
            </button>
          ))}
        </div>
      </fieldset>
      </div>
      )}
      <p id="source-status" role="status" className={cn(status.msg && "mt-3", "text-base", status.kind === "error" ? "font-semibold text-warn" : "text-ink-2")}>
        {status.msg ?? ""}
      </p>
    </section>
  );
}
