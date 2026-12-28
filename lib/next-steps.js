// NEXT STEP STUBS — login and Stripe are NOT active yet.
// Do not create accounts or charge anyone until Mehreen says yes and the
// German business/tax check is done.
//
// Planned interfaces:
// - getCurrentUser(req): replace anonymous cookie id with logged-in user id
//   (e.g. NextAuth/Auth.js with email or Google sign-in).
// - createCheckoutSession(userId, plan): Stripe Checkout, plans
//   "per_prd" (€3) and "monthly" (€9/month, fair-use limit 15 PRDs/month — at ~$0.12-0.25 cost per PRD, 15/month protects margin after Malay review: €9/30 left very little at ~$0.22/run; enforce in usage store). Keys via env only:
//   STRIPE_SECRET_KEY, STRIPE_PRICE_ID_PER_PRD, STRIPE_PRICE_ID_MONTHLY.
// - On successful payment webhook: raise the user's generation limit in the
//   usage store (replace lib/limit.js file store with Vercel KV/Postgres).
export const NEXT_STEPS = ["login", "stripe", "persistent-usage-store"];
