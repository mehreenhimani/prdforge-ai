import { parseCompletionToken, usageFromUsed, usageCookieHeader } from "../../../../lib/limit";

// Sets the httpOnly usage cookie after a streamed generation succeeds.
// The signed, short-lived completion token is issued only in the final
// success event, so quota is never consumed by a failed generation.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const used = parseCompletionToken(body.token);
  if (used === null) {
    return Response.json({ error: "Invalid or expired completion token." }, { status: 400 });
  }
  const res = Response.json({ usage: usageFromUsed(used) });
  res.headers.append("Set-Cookie", usageCookieHeader(used));
  return res;
}
