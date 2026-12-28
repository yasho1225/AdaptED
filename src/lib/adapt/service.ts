import "server-only";
import { checkFidelity, fidelityFeedback } from "./fidelity";
import { finalize, withoutAi } from "./finalize";
import { GeminiError, generateJson, hasGeminiKey } from "./gemini";
import { redactPersonalInfo } from "./privacy";
import { isEnglish } from "./profile";
import { buildSystemPrompt, buildUserPrompt } from "./prompt";
import { repairBlocks } from "./repair";
import { parseAdaptedAssignment } from "./schema";
import type { AdaptResult, FallbackReason, LearnerProfile } from "./types";

/** After quota errors, skip the model for a while so the app stays fast. */
let cooldownUntil = 0;
let cooldownReason: FallbackReason = "quota_exceeded";

/** The route may run for 60 s; leave room to answer with the no-AI version instead of timing out. */
const BUDGET_MS = 50_000;
/** A second, corrective call is only worth starting with this much time left. */
const RETRY_NEEDS_MS = 20_000;

export async function adaptAssignment(rawSource: string, profile: LearnerProfile): Promise<AdaptResult> {
  const { text: source, redacted } = redactPersonalInfo(rawSource.trim());
  const notices: string[] = redacted ? ["Personal details (names, emails, phone numbers) were removed before processing."] : [];

  if (!hasGeminiKey()) return withoutAi(source, profile, "no_api_key", notices);
  if (Date.now() < cooldownUntil) return withoutAi(source, profile, cooldownReason, notices);

  const system = buildSystemPrompt();
  const user = buildUserPrompt(source, profile);
  const deadline = Date.now() + BUDGET_MS;
  const parse = (data: unknown) => {
    const a = parseAdaptedAssignment(data);
    return a && repairBlocks(source, a, isEnglish(profile.language));
  };
  const timeToRetry = () => deadline - Date.now() > RETRY_NEEDS_MS;

  try {
    let { data, model } = await generateJson({ system, user, deadline });
    let assignment = parse(data);
    if (!assignment && timeToRetry()) {
      ({ data, model } = await generateJson({ system, user: `${user}\n\nYour previous output did not match the schema. Return complete JSON with at least one section.`, deadline }));
      assignment = parse(data);
    }
    if (!assignment) return withoutAi(source, profile, "invalid_output", notices);

    // One corrective pass if academic content was lost.
    const report = checkFidelity(source, assignment, profile.language);
    const feedback = fidelityFeedback(report, source);
    if (feedback && timeToRetry()) {
      try {
        const retry = await generateJson({
          system,
          user: `${user}\n\nA fidelity check of your previous answer found problems. Fix them and return the full corrected JSON.\n${feedback}`,
          deadline,
        });
        const fixed = parse(retry.data);
        if (fixed && checkFidelity(source, fixed, profile.language).matchedQuestions >= report.matchedQuestions) {
          assignment = fixed;
          model = retry.model;
        }
      } catch {
        /* keep the first answer; missing questions are restored verbatim below */
      }
    }
    return finalize(source, assignment, profile, { source: "ai", model }, notices);
  } catch (error) {
    const kind = error instanceof GeminiError ? error.kind : "other";
    const reason: FallbackReason = kind === "quota" ? "quota_exceeded" : kind === "rate" ? "rate_limited" : "api_error";
    if (kind === "quota" || kind === "rate") {
      cooldownUntil = Date.now() + (kind === "quota" ? 3 : 1) * 60_000;
      cooldownReason = reason;
    }
    console.error("[adapt] model failed, using offline engine:", error instanceof Error ? error.message : error);
    return withoutAi(source, profile, reason, notices);
  }
}
