// Stripe TEST mode only (27 Dec 2026). No live charging.
// Refuses live keys. Test payments are NOT paid customers/revenue.
import { createHmac, timingSafeEqual } from "crypto";
export function stripeConfig() {
  const key = process.env.STRIPE_SECRET_KEY || "";
  return { key, configured: key.startsWith("sk_test_"), liveKeyRejected: key.startsWith("sk_live_"),
    priceId: process.env.STRIPE_PRICE_ID_PER_PRD || "", webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
    publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "" };
}
export const TEST_MODE_MESSAGE = "Stripe TEST mode is not configured yet. Add a test secret key (sk_test_...) in Vercel Environment Variables. No real charge can happen in test mode, and test payments are not paid customers.";
async function stripeFetch(path, options={}) {
  const {key, configured, liveKeyRejected} = stripeConfig();
  if (liveKeyRejected) throw Object.assign(new Error("Live Stripe keys are refused in this build. Use test keys only."), {status:503});
  if (!configured) throw Object.assign(new Error(TEST_MODE_MESSAGE), {status:503});
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {...options, headers:{Authorization:`Bearer ${key}`, "Content-Type":"application/x-www-form-urlencoded", ...(options.headers||{})}});
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || "Stripe test request failed."), {status:502});
  return data;
}
export async function createTestCheckoutSession(origin) {
  const {priceId} = stripeConfig();
  const p = new URLSearchParams();
  p.set("mode","payment"); p.set("success_url",`${origin}/checkout/success?session_id={CHECKOUT_SESSION_ID}`);
  p.set("cancel_url",`${origin}/checkout/cancel`); p.set("metadata[product]","prdforge_one_prd_test");
  p.set("metadata[test_mode]","true");
  if (priceId) { p.set("line_items[0][price]",priceId); }
  else { p.set("line_items[0][price_data][currency]","eur"); p.set("line_items[0][price_data][unit_amount]","300");
    p.set("line_items[0][price_data][product_data][name]","PRDForge AI — 1 PRD credit (TEST MODE)");
    p.set("line_items[0][price_data][product_data][description]","Test checkout only. No real charge, not a paid customer."); }
  p.set("line_items[0][quantity]","1");
  return stripeFetch("checkout/sessions",{method:"POST",body:p.toString()});
}
export async function retrieveTestSession(id) {
  if (!/^cs_test_[A-Za-z0-9_]+$/.test(id||"")) throw Object.assign(new Error("Invalid test checkout session."),{status:400});
  const s = await stripeFetch(`checkout/sessions/${encodeURIComponent(id)}`);
  if (s.livemode !== false) throw Object.assign(new Error("Only Stripe test sessions can unlock test credit."),{status:400});
  return s;
}
// Stripe webhook signature: t=...,v1=... HMAC-SHA256(`${t}.${rawBody}`)
export function verifyStripeSignature(rawBody, header, secret, toleranceSec=300) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(header.split(",").map(x=>x.split("=").map(s=>s.trim())));
  const t = Number(parts.t); if (!t || Math.abs(Date.now()/1000-t)>toleranceSec || !parts.v1) return false;
  const expected = createHmac("sha256",secret).update(`${parts.t}.${rawBody}`).digest("hex");
  const a=Buffer.from(expected), b=Buffer.from(parts.v1);
  return a.length===b.length && timingSafeEqual(a,b);
}
