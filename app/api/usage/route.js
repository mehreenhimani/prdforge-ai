import { cookies } from "next/headers";
import { USAGE_COOKIE, parseUsageCookie, usageFromUsed, CREDIT_COOKIE, parseCreditCookie } from "../../../lib/limit";

// Same signed cookie the generate route enforces — counter and limit
// can never disagree.
export async function GET() {
  const jar = await cookies();
  const used = parseUsageCookie(jar.get(USAGE_COOKIE)?.value);
  const credits=parseCreditCookie(jar.get(CREDIT_COOKIE)?.value).credits;
  return Response.json({ usage: { ...usageFromUsed(used), credits, testCredits: credits }, testMode: true });
}
