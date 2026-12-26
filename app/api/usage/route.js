import { cookies } from "next/headers";
import { getUsage } from "../../../lib/limit";

export async function GET() {
  const jar = await cookies();
  const uid = jar.get("prdforge_uid")?.value;
  return Response.json({ usage: uid ? getUsage(uid) : { used: 0, limit: 3, remaining: 3 } });
}
