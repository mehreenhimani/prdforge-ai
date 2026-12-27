import { stripeConfig, verifyStripeSignature } from "../../../../lib/stripe";
// Webhook stub: verifies signature when STRIPE_WEBHOOK_SECRET is set.
// Credit is granted via /api/checkout/verify because a webhook cannot
// set the buyer's browser cookie. Production needs login + DB here.
export async function POST(req) {
  const raw = await req.text(); const {webhookSecret}=stripeConfig();
  if (!webhookSecret) return Response.json({error:"Webhook not configured",message:"Set STRIPE_WEBHOOK_SECRET (whsec_... test) to enable signature verification.",testMode:true},{status:501});
  if (!verifyStripeSignature(raw,req.headers.get("stripe-signature"),webhookSecret))
    return Response.json({error:"Invalid signature"},{status:400});
  let event; try{event=JSON.parse(raw);}catch{return Response.json({error:"Invalid JSON"},{status:400});}
  if (event.livemode!==false) return Response.json({error:"Live events refused in test build"},{status:400});
  console.log("[prdforge] stripe test webhook",event.type,event.data?.object?.id||"");
  return Response.json({received:true,testMode:true,type:event.type});
}
