/**
 * The last step for every version, on the server and in the browser: AdaptED's own checks, and
 * the version it builds without AI. No secrets here, so the browser can build one if the server can't answer.
 */
import { computeMetrics, originalReadingText } from "./analyze";
import { checkFidelity, readingText, restoreMissingQuestions } from "./fidelity";
import { adaptOffline } from "./offline-engine";
import type { AdaptResult, AdaptedAssignment, FallbackReason, LearnerProfile } from "./types";

export function finalize(
  source: string,
  assignment: AdaptedAssignment,
  profile: LearnerProfile,
  meta: Pick<AdaptResult, "source" | "model" | "fallbackReason">,
  notices: string[],
): AdaptResult {
  let fidelity = checkFidelity(source, assignment, profile.language);
  if (fidelity.missing.length) {
    assignment = restoreMissingQuestions(source, assignment, fidelity.missing);
    fidelity = checkFidelity(source, assignment, profile.language, fidelity.missing);
  }
  return {
    assignment,
    ...meta,
    fidelity,
    metrics: { before: computeMetrics(originalReadingText(source)), after: computeMetrics(readingText(assignment)) },
    profile,
    notices,
    generatedAt: new Date().toISOString(),
  };
}

export function withoutAi(source: string, profile: LearnerProfile, reason: FallbackReason, notices: string[] = []): AdaptResult {
  const extra = [...notices];
  if (profile.language === "simple-english") extra.push("Simpler English needs the AI engine, so this version keeps the original wording.");
  else if (profile.language !== "english") extra.push("Translation needs the AI engine, so this version is in English.");
  return finalize(source, adaptOffline(source, profile), profile, { source: "offline", fallbackReason: reason }, extra);
}
