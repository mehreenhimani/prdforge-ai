import { cookies } from "next/headers";
import { generatePrd } from "../../../lib/ai";
import { USAGE_COOKIE, parseUsageCookie, usageFromUsed, usageCookieHeader } from "../../../lib/limit";

// Quality loop (draft + review + up to 2 revisions) can take minutes.
export const maxDuration = 300;

export async function POST(req) {
  const jar = await cookies();
  const used = parseUsageCookie(jar.get(USAGE_COOKIE)?.value);
  const usage = usageFromUsed(used);
  if (usage.remaining <= 0) {
    return Response.json(
      {
        error: "Free beta limit reached",
        message:
          "You have used your 3 free PRDs. PRDForge is freemium — premium is coming soon at €3 per PRD or €9 per month.",
        usage,
      },
      { status: 402 }
    );
  }

  const input = await req.json().catch(() => ({}));
  if (!input.idea?.trim() && !input.notes?.trim()) {
    return Response.json(
      { error: "Please enter a product idea or paste notes.", usage },
      { status: 400 }
    );
  }

  try {
    const result = await generatePrd({
      mode: input.mode === "classic" ? "classic" : "ai",
      idea: input.idea || "",
      audience: input.audience || "",
      industry: input.industry || "",
      notes: input.notes || "",
    });
    // Increment ONLY on success; signed cookie is the single source of
    // truth for both enforcement and the UI counter.
    const after = usageFromUsed(used + 1);
    const res = Response.json({ result, usage: after });
    res.headers.append("Set-Cookie", usageCookieHeader(used + 1));
    return res;
  } catch (e) {
    // Never show raw parser/provider errors to users. Quota is only
    // incremented after a successful generation above, so a failure
    // here has not consumed a free PRD.
    console.error("[prdforge] generation failed:", String(e.message || e).slice(0, 300));
    return Response.json(
      {
        error: "Generation failed",
        message:
          "Sorry — the AI returned an unreadable result and we could not build your PRD. Your free PRD was not used. Please try again; if it keeps happening, shorten the notes and retry.",
        usage,
      },
      { status: 500 }
    );
  }
}
