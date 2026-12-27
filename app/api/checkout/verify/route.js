import { cookies } from "next/headers";
import { retrieveTestSession } from "../../../../lib/stripe";
import { CREDIT_COOKIE, parseCreditCookie, grantTestCredit, creditCookieHeader, USAGE_COOKIE, parseUsageCookie, usageFromUsed } from "../../../../lib/limit";
export async function GET(req) {
  const id = new URL(req.url).searchParams.get("session_id");
  try { const s = await retrieveTestSession(id);
    if (s.payment_status !== "paid") return Response.json({error:"Test payment not completed",paymentStatus:s.payment_status,testMode:true},{status:402});
    const jar=await cookies(); const cur=parseCreditCookie(jar.get(CREDIT_COOKIE)?.value);
    const granted=grantTestCredit(cur,id); const used=parseUsageCookie(jar.get(USAGE_COOKIE)?.value);
    const res=Response.json({ok:true,testMode:true,alreadyGranted:granted.alreadyGranted,credits:granted.credits,
      usage:{...usageFromUsed(used),credits:granted.credits,testCredits:granted.credits},
      message:"TEST MODE credit unlocked. No real charge happened; this is not a paid customer."});
    res.headers.append("Set-Cookie",creditCookieHeader(granted.state)); return res;
  } catch(e){ return Response.json({error:"Verification failed",message:e.message,testMode:true},{status:e.status||502}); }
}
