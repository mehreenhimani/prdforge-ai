import { createTestCheckoutSession, stripeConfig, TEST_MODE_MESSAGE } from "../../../lib/stripe";
export async function POST(req) {
  const cfg = stripeConfig();
  if (!cfg.configured) return Response.json({error:"Stripe test mode not configured",message:cfg.liveKeyRejected?"Live Stripe keys are refused in this build. Use sk_test_ keys only.":TEST_MODE_MESSAGE,testMode:true},{status:503});
  try { const origin = new URL(req.url).origin; const s = await createTestCheckoutSession(origin);
    return Response.json({url:s.url,sessionId:s.id,testMode:true,message:"TEST MODE — use Stripe test card 4242 4242 4242 4242. No real charge."});
  } catch(e){ return Response.json({error:"Checkout failed",message:e.message,testMode:true},{status:e.status||502}); }
}
