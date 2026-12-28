/**
 * The last step for every version, on the server and in the browser: AdaptED's own checks, and
 * the version it builds without AI. No secrets here, so the browser can build one if the server can't answer.
 */
import { computeMetrics, looksEnglish, originalReadingText } from "./analyze";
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
  const verbatim = meta.source === "offline";
  let fidelity = checkFidelity(source, assignment, profile.language, [], verbatim);
  if (fidelity.missing.length) {
    assignment = restoreMissingQuestions(source, assignment, fidelity.missing);
    fidelity = checkFidelity(source, assignment, profile.language, fidelity.missing, verbatim);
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
  if (profile.language === "simple-english") extra.push("Simpler English needs AI, which isn’t available right now, so this version keeps the original wording.");
  else if (profile.language !== "english") extra.push("Translating needs AI, which isn’t available right now, so this version is in English.");
  else if (!looksEnglish(source)) extra.push("This worksheet doesn’t look like it is in English. Without AI, the help AdaptED adds is in English only.");
  return finalize(source, adaptOffline(source, profile), profile, { source: "offline", fallbackReason: reason }, extra);
}
