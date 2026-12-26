import { cookies } from "next/headers";
import { generatePrd } from "../../../lib/ai";
import {
  USAGE_COOKIE,
  parseUsageCookie,
  usageFromUsed,
  usageCookieHeader,
  reserveDailyGeneration,
  makeCompletionToken,
} from "../../../lib/limit";

// Quality loop (draft + review + up to 2 revisions) can take minutes.
export const maxDuration = 300;

const DAILY_CAP_MESSAGE =
  "PRDForge has reached today's beta generation limit, so no new PRDs can be generated right now. Please try again tomorrow. This daily cap protects the beta budget; premium (€3 per PRD or €9 per month, fair-use limit 30 PRDs/month) is coming soon.";

const FAILURE_MESSAGE =
  "Sorry — the AI returned an unreadable result and we could not build your PRD. Your free PRD was not used. Please try again; if it keeps happening, shorten the notes and retry.";

export async function POST(req) {
  const jar = await cookies();
  const used = parseUsageCookie(jar.get(USAGE_COOKIE)?.value);
  const usage = usageFromUsed(used);
  if (usage.remaining <= 0) {
    return Response.json(
      {
        error: "Free beta limit reached",
        message:
          "You have used your 3 free PRDs. PRDForge is freemium — premium is coming soon at €3 per PRD or €9 per month (fair-use limit: 30 PRDs/month).",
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

  // Global daily cap (per server instance, in-memory). Counts attempts
  // started, because failed attempts can still cost API usage. This
  // slows abuse; it does not close the cookie-reset loophole. The real
  // spend backstop is the Anthropic Console monthly limit ($10/month).
  const daily = reserveDailyGeneration();
  if (!daily.ok) {
    console.warn(`[prdforge] daily generation cap reached (${daily.count}/${daily.cap} on ${daily.date})`);
    return Response.json(
      { error: "Daily beta limit reached", message: DAILY_CAP_MESSAGE, usage },
      { status: 429 }
    );
  }

  const cleanInput = {
    mode: input.mode === "classic" ? "classic" : "ai",
    idea: input.idea || "",
    audience: input.audience || "",
    industry: input.industry || "",
    notes: input.notes || "",
  };

  const wantsStream =
    input.stream === true ||
    (req.headers.get("accept") || "").includes("text/event-stream");

  if (!wantsStream) {
    try {
      const result = await generatePrd(cleanInput);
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
        { error: "Generation failed", message: FAILURE_MESSAGE, usage },
        { status: 500 }
      );
    }
  }

  // Streaming (SSE): real stage events from the server as each agent
  // actually runs — progress labels are server truth, not a timer.
  // Headers go out before success is known, so the usage cookie is set
  // afterwards via the signed completion token in the final event
  // (POST /api/usage/confirm). Quota still increments only on success.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event, data) =>
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      try {
        const result = await generatePrd(cleanInput, (stageEvent) => send("stage", stageEvent));
        send("result", {
          result,
          usage: usageFromUsed(used + 1),
          completionToken: makeCompletionToken(used + 1),
        });
      } catch (e) {
        console.error("[prdforge] generation failed:", String(e.message || e).slice(0, 300));
        send("error", { error: "Generation failed", message: FAILURE_MESSAGE, usage });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
