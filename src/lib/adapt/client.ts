"use client";

import type { CreateRequest, CreateResult } from "./create";
import type { AdaptResult, FallbackReason, LearnerProfile } from "./types";

const cache = new Map<string, AdaptResult>();

function key(source: string, profile: LearnerProfile) {
  return JSON.stringify([source.trim(), [...profile.needs].sort(), [...profile.supports].sort(), profile.expectations, profile.language, profile.grade ?? "", profile.notes ?? ""]);
}

export async function requestAdaptation(source: string, profile: LearnerProfile, opts: { signal?: AbortSignal; live?: boolean } = {}): Promise<AdaptResult> {
  const k = key(source, profile) + (opts.live ? ":live" : "");
  const hit = cache.get(k);
  if (hit) return hit;

  if (!opts.live) {
    // Loaded on first use, so the three samples' pre-made versions stay out of the initial bundle.
    const { curatedResult } = await import("./curated");
    const curated = curatedResult(source, profile);
    if (curated) {
      cache.set(k, curated);
      return curated;
    }
  }

  const result = await askServer(source, profile, opts.signal);
  // Not kept when AI was only unavailable for the moment, so pressing the button again tries AI again.
  if (result.source === "ai" || result.fallbackReason === "no_api_key") cache.set(k, result);
  return result;
}

/** Longer than the server's own limit, so this only fires when the connection hangs. */
const WAIT_MS = 65_000;

/** The server's version, or one built right here when the server can't answer: a teacher never ends up with nothing. */
async function askServer(source: string, profile: LearnerProfile, signal?: AbortSignal): Promise<AdaptResult> {
  let problem: FallbackReason = "unreachable";
  try {
    const timeout = AbortSignal.timeout(WAIT_MS);
    const res = await fetch("/api/adapt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, profile }),
      signal: signal && "any" in AbortSignal ? AbortSignal.any([signal, timeout]) : (signal ?? timeout),
    });
    if (res.ok) return (await res.json()) as AdaptResult;
    // Something the teacher can fix (too long, nothing picked): say so.
    if (res.status === 400 || res.status === 413) {
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new UserError(data?.error ?? "Something went wrong. Please try again.");
    }
    problem = res.status === 429 ? "rate_limited" : "server_error";
  } catch (e) {
    if (e instanceof UserError || signal?.aborted) throw e;
  }
  const { withoutAi } = await import("./finalize");
  return withoutAi(source.trim(), profile, problem);
}

class UserError extends Error {}

/** Asks the server to write a new assignment from a topic (see create.ts). */
export async function requestCreate(req: CreateRequest, signal?: AbortSignal): Promise<CreateResult> {
  let res: Response;
  try {
    res = await fetch("/api/create", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new Error("AdaptED couldn’t connect. Check your internet connection and try again.");
  }
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new Error("AdaptED’s server had a problem. Please try again in a minute.");
  }
  if (!res.ok) {
    throw new Error(data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : "Something went wrong.");
  }
  return data as CreateResult;
}
