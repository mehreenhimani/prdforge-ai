import { fixPrdGap } from "../../../lib/ai";
import { reserveDailyGeneration } from "../../../lib/limit";
export const maxDuration = 300;
// One-gap fix: no PRD credit consumed (Malay review). Daily beta cap still
// protects API budget because a real patch + re-score costs model usage.
export async function POST(req) {
  const input = await req.json().catch(() => ({}));
  if (!input.result || !String(input.gap || "").trim()) return Response.json({ error: "Missing PRD or gap.", message: "Choose one gap to fix." }, { status: 400 });
  if (JSON.stringify(input.result).length > 250000) return Response.json({ error: "PRD too large.", message: "This PRD is too large to patch here. Download it and edit manually." }, { status: 413 });
  const daily = reserveDailyGeneration();
  if (!daily.ok) return Response.json({ error: "Daily beta limit reached", message: "Today's beta generation limit is reached, so gap fixes are paused until tomorrow. Your PRD is unchanged." }, { status: 429 });
  try {
    const result = await fixPrdGap({ mode: input.mode, idea: input.idea || "", audience: input.audience || "", industry: input.industry || "", notes: String(input.notes || "").slice(0, 12000), length: input.length, template: String(input.template || "").slice(0, 12000) }, input.result, input.gap);
    return Response.json({ result, message: "Gap patched. No extra PRD credit used." });
  } catch (e) {
    console.error("[prdforge] fix-gap failed:", String(e.message || e).slice(0, 300));
    return Response.json({ error: "Fix failed", message: "Could not patch that gap cleanly. Your PRD is unchanged — try again or edit manually. No PRD credit was used." }, { status: 500 });
  }
}
