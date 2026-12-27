import { parseCompletionToken, usageFromUsed, usageCookieHeader, CREDIT_COOKIE, parseCreditCookie, creditCookieHeader } from "../../../../lib/limit";

// Sets the httpOnly usage cookie after a streamed generation succeeds.
// The signed, short-lived completion token is issued only in the final
// success event, so quota is never consumed by a failed generation.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const parsed = parseCompletionToken(body.token);
  if (parsed === null) {
    return Response.json({ error: "Invalid or expired completion token." }, { status: 400 });
  }
  const { cookies } = await import("next/headers");
  const jar = await cookies();
  const creditState = parseCreditCookie(jar.get(CREDIT_COOKIE)?.value);
  const credits = parsed.credits === null ? creditState.credits : parsed.credits;
  const res = Response.json({ usage: { ...usageFromUsed(parsed.used), credits, testCredits: credits } });
  res.headers.append("Set-Cookie", usageCookieHeader(parsed.used));
  if (parsed.credits !== null) res.headers.append("Set-Cookie", creditCookieHeader({ credits, sessions: creditState.sessions }));
  return res;
}
