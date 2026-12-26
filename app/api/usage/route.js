import { cookies } from "next/headers";
import { USAGE_COOKIE, parseUsageCookie, usageFromUsed } from "../../../lib/limit";

// Same signed cookie the generate route enforces — counter and limit
// can never disagree.
export async function GET() {
  const jar = await cookies();
  const used = parseUsageCookie(jar.get(USAGE_COOKIE)?.value);
  return Response.json({ usage: usageFromUsed(used) });
}
