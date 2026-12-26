import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { generatePrd } from "../../../lib/ai";
import { getUsage, incrementUsage } from "../../../lib/limit";

export async function POST(req) {
  const jar = await cookies();
  let uid = jar.get("prdforge_uid")?.value;
  const isNew = !uid;
  if (isNew) uid = randomUUID();

  const usage = getUsage(uid);
  if (usage.remaining <= 0) {
    return Response.json(
      {
        error: "Free beta limit reached",
        message:
          "You have used your free PRDs. Paid plans are coming soon (€5 per PRD / €15 per month).",
        usage,
      },
      { status: 402 }
    );
  }

  const input = await req.json().catch(() => ({}));
  if (!input.idea?.trim() && !input.notes?.trim()) {
    return Response.json(
      { error: "Please enter a product idea or paste notes." },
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
    const after = incrementUsage(uid);
    const res = Response.json({ result, usage: after });
    if (isNew) {
      res.headers.append(
        "Set-Cookie",
        `prdforge_uid=${uid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}`
      );
    }
    return res;
  } catch (e) {
    return Response.json({ error: String(e.message || e) }, { status: 500 });
  }
}
