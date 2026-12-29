# PRDForge AI — 0-to-1 B2B SaaS multi-agent AI PRD platform (live public beta)

A hosted B2B SaaS (software-as-a-service) product built 0-to-1 — product discovery to live freemium public beta — that real users can open from a public link. Pre-revenue: freemium model (3 free PRDs; €3/PRD, €9/month hypothesis), Stripe Checkout verified in test mode only, no paying users yet.
Built 26 Dec 2026 after the Muse Space public copy was found unable to
run model calls. This app runs its own backend, so generation works for
every visitor.

**Provider decision (26 Dec 2026): Claude via the Anthropic API, hybrid
model routing.** Claude Sonnet (strong) for Writer + Reviewer, Claude
Haiku (cheap) for Discovery/notes extraction. The code keeps a provider
abstraction (`providerConfig()` + `callStage()` in `lib/ai.js`), so
OpenAI or Azure OpenAI can be added later without touching the stages —
for example if an enterprise customer needs Azure/EU data residency.

**What it does**
- AI PRD mode: 4D method (Discover → Design → Develop → Deploy → Reviewer
  score) as a table, covering the six essentials: user problems, product
  features, success metrics, AI requirements, failure scenarios, rollout
  strategy.
- Classic PRD mode: strategic fit, user problem, goals and metrics,
  solution, functional requirements, risks, out of scope.
- Paste notes/transcript input; clickable domain example inputs at the
  bottom (Fintech fraud triage, Healthcare discharge summary, B2B SaaS
  churn copilot, AI Meeting Assistant) fill the form in one click.
- Downloads: Markdown, Word (.doc), Excel (.xls), plus copy/download
  exports for Notion (Markdown), Confluence (wiki markup) and Jira
  (stories text / CSV for Jira's CSV importer). Copy/download only —
  no direct Notion/Confluence/Jira API integration, no OAuth, nothing
  is sent to those tools.
- Decision pack (PM review 76/100, 27 Dec 2026; local, not yet deployed):
  deterministic `lib/decision.js` surfaces evidence vs assumptions
  (validation/owner/risk), problem→feature→metric→acceptance
  traceability, extracted Given/When/Then criteria with measurability
  flags, and a transparent Reviewer score rubric/caps with explicit
  “not externally calibrated, not correctness proof” validation status.
  Included in UI and all downloads; no extra model call/cost.
- Freemium: 3 free generations per browser, enforced server-side via a
  signed httpOnly cookie carrying the used-count (`lib/limit.js`);
  premium planned at €3 per PRD or €9/month with a fair-use limit of 15 PRDs/month on the monthly plan (at ~$0.12–0.25 model cost per PRD, 15/month protects margin after Malay review (€9/30 left very little at ~$0.22/run); enforce the cap in the usage store when login/billing land). Set `USAGE_COOKIE_SECRET`
  in Vercel env (long random value). Honest limit: deleting cookies /
  incognito resets the count until login + persistent store land.
- Anthropic API via environment variables only. With no key set it runs
  in free mock/demo mode (sample content, no cost) for safe testing.
- Every generation logs stage, model tier, tokens, latency and estimated
  cost on the server, and returns the same as `result.meta` in the API
  response (no keys, no user content in logs).
- Stripe TEST mode (27 Dec 2026, local): €3/PRD Checkout Session via
  `POST /api/checkout`, success/cancel pages, `/api/checkout/verify`
  grants 1 signed-cookie test credit idempotently, webhook stub
  `POST /api/stripe/webhook` verifies signature when
  `STRIPE_WEBHOOK_SECRET` is set. Live keys are refused. TEST payments
  are not paid customers/revenue. Login/persistent credits still needed
  before live charging.
- Privacy (footer, plain English): idea/notes go to the Anthropic API
  only to generate the PRD, under Anthropic's API terms. Verified in
  code 26 Dec 2026: the app saves no idea/notes/PRD in a database,
  files or browser storage after the response; server logs hold only
  stage/tokens/latency/cost, never user content. Usage cookie kept up
  to 1 year, counts free PRDs only. No data sale; beta by Mehreen
  Himani; contact via github.com/mehreenhimani. Full Impressum,
  privacy notice and consumer terms must be checked/published before
  charging in Germany — no legal entity/address is claimed yet.
- Real progress: generation streams server stage events (SSE) as each
  agent actually runs; "revising" is shown only when the server
  confirms a revision started. Final meta lists actual stages/scores.
- Spend protection: global daily generation cap per server instance
  (`DAILY_GENERATION_CAP`, default 40 attempts/day UTC, in-memory —
  resets on restart, parallel instances count separately). It slows
  abuse but does NOT close the cookie-reset loophole. The real
  backstop is the Anthropic Console monthly limit ($10/month).
  Login + persistent store required before charging.

## Hybrid routing and cost per PRD

| Stage | Tier | Default model | Price per 1M tokens | Job |
|---|---|---|---|---|
| Discovery | cheap | `claude-haiku-5-5` | $0.10 in / $0.50 out | Extract brief from idea/notes, separate evidence vs assumptions |
| Writer | strong | `claude-sonnet-5-6` | $2 in / $10 out | Write the full 4D or Classic PRD |
| Reviewer | strong | `claude-sonnet-5-6` | $2 in / $10 out | Strict-rubric score, strengths, concrete gaps |
| Writer patch revision (only if score < 90) | strong | `claude-sonnet-5-6` | $2 in / $10 out | Rewrite ONLY the flagged rows/sections (patch JSON, 6k output cap) |
| Writer full revision (fallback only) | strong | `claude-sonnet-5-6` | $2 in / $10 out | Full rewrite, only if no patch applies and cost headroom remains (16k cap) |
| Reviewer final (only after revision) | strong | `claude-sonnet-5-6` | $2 in / $10 out | Re-score the revised PRD |

Prices checked Dec 2026. Note: Haiku's cheap rate applies to prompts up
to 100k tokens (our discovery prompts are far below that; notes input is
capped in code). Model names and prices are env vars
(`ANTHROPIC_STRONG_MODEL`, `ANTHROPIC_CHEAP_MODEL`, optional
`ANTHROPIC_*_PRICE_PER_1M`), so they can change without a code change.
Check the model names in your Anthropic Console before deploying.

Quality loop: if the strict Reviewer scores the first draft below 90/100,
a TARGETED PATCH revision rewrites only the flagged rows/sections
(reviewer gaps name Phase/Topic; `selectPatchTargets` + `applyPatches`
in `lib/ai.js` validate every patch before merging), then the Reviewer
re-scores the full PRD. Max two patch attempts, second only while the
running estimated cost leaves headroom under the typical-cost target
(`GENERATION_COST_TARGET_USD`, default $0.25). Full-document rewrite is
only a fallback when no patch applies and cost headroom remains — the
old always-full-rewrite loop produced a $0.42 / ~4-minute run whose
revision was discarded (Claude retest 26 Dec 2026, 85/100). Every
rejection is logged server-side (reason/counts/scores/cost, no user
content) and recorded in `result.meta.revision.failureReason`
(e.g. `patch_no_improvement:81->80`, `patch_failed:patch_target_not_found;full_revision_skipped:cost_budget`).
If a revision fails or reviewer gaps remain, the result carries
`openIssues` and the UI/downloads show a prominent
"This PRD has N open issues" banner listing them — never small grey text.
Reviewer resilience: the Reviewer gets a compact document (title,
summary, topic/response only), a 6k output cap and a concise-output
rule (max 3 strengths, max 6 short gaps). Any reviewer failure
(truncation, API error, invalid JSON, no numeric score) retries ONCE
with a shorter compact prompt, logging the reason; usage from both
attempts is counted. If the retry also fails, the PRD, executive
summary and open-issues banner are still returned with
`reviewer.score: null` and "Score unavailable — review manually" in
UI/downloads/meta — never 0/100.
Every PRD starts with a half-page executive summary (problem, solution,
primary metric + baseline, timeline, top risks, decision needed) in the
UI and all downloads; a deterministic fallback fills any field the
Writer omits, without inventing numbers.

Estimated cost: live audit generations without revision measured
~$0.05–0.06 per PRD; a Claude retest run with the old full-rewrite
loop cost $0.42. With targeted patch revision (small output) + re-score,
aim for **under $0.25 per PRD typical** (`GENERATION_COST_TARGET_USD`
guard stops second attempts/fallbacks that would breach it) — estimate
only, to be confirmed by live re-test; per-generation logs are truth. Beta of 5 PMs × 3 PRDs ≈
$1.35–2.10 total at that rate. At €3 per PRD the margin is very healthy; the real
risk is abuse, which is why the 3-free limit and a spending limit
matter. Actual cost per generation is logged — trust the logs and the
Anthropic invoice over this estimate. Output caps (`max_tokens` per
stage in `lib/ai.js`) also bound worst-case spend per call.

**Honest limits**
- AI output can hallucinate. Verify metrics/market/legal claims.
- Usage counting: signed cookie count (`lib/limit.js`, HMAC with
  `USAGE_COOKIE_SECRET`). Fixed 26 Dec 2026 after the old file/memory
  store lost counts on Vercel's ephemeral serverless filesystem
  (counter stuck, server reported 0 used). Editing the count breaks
  the signature; deleting cookies/incognito still resets it — real
  enforcement needs login + persistent store before charging.
- Every real generation costs Anthropic usage. Keep the free limit on,
  share privately first, set a spending limit (below).
- The real Anthropic path is code-complete but untested with a live key
  (no key existed at build time). First real generation is the test:
  check output, logs and Console usage together.

## Run locally (free, demo mode)
```bash
cd prdforge-ai-app
npm install
npm run dev
# open http://localhost:3000
```
No keys needed: you will see "Demo mode" sample PRDs.

## Add real AI (Anthropic Console) — Mehreen does this herself
1. Create an Anthropic Console account at console.anthropic.com (this is
   the developer API account, separate from a Claude.ai subscription).
2. Add billing / buy a small amount of API credit first (e.g. $5–10 is
   plenty for beta). Ask before any larger amount.
3. **Set a spending limit before sharing:** Console → Settings → Limits
   (workspace spend limit / monthly limit) — set e.g. $10/month for beta,
   plus usage alerts if offered. This caps worst-case cost.
4. Create an API key: Console → API Keys → Create Key. Copy it once;
   you will not see it again. Name it e.g. `prdforge-ai`.
5. Locally: copy `.env.example` to `.env.local`, set `ANTHROPIC_API_KEY`,
   and confirm `ANTHROPIC_STRONG_MODEL` / `ANTHROPIC_CHEAP_MODEL` match
   models available in your Console. Never commit `.env.local`, never
   paste the key in chat.
6. Test locally with one real generation (AI mode + Classic mode), check
   the server log line `[prdforge] generation` for tokens/estimated
   cost, and confirm the charge in Console → Usage.

## Deploy to Vercel — Mehreen does this herself
1. Create a free Vercel account (vercel.com) and a GitHub account if needed.
2. Push this folder to a GitHub repo (or use Vercel CLI `vercel` in folder).
   `.env.local` is git-ignored — keep it that way.
3. Vercel → Add New Project → import the repo. Framework: Next.js (auto).
4. Project Settings → Environment Variables: add
   `ANTHROPIC_API_KEY`, `ANTHROPIC_STRONG_MODEL`,
   `ANTHROPIC_CHEAP_MODEL`, `FREE_GENERATION_LIMIT=3`,
   `USAGE_COOKIE_SECRET` (long random value, signs the free-limit cookie),
   optionally `DAILY_GENERATION_CAP=40`.
5. Deploy. You get a public `https://….vercel.app` link — that is your
   live product link. Test it in a private/incognito window like a user:
   one AI PRD, one Classic PRD, downloads, and the 3-free limit block.
6. Share privately with 5 trusted PMs first (beta kit), collect feedback
   + would-you-pay. Do not post publicly yet.

## Before charging money (next steps, in order)
1. German business/tax check (Gewerbe, VAT, invoicing, Impressum, terms,
   privacy) — get proper advice before first sale.
2. Stripe account in Mehreen's name; test mode first.
3. Login (Auth.js) + persistent usage store (Vercel KV/Postgres).
4. Pricing page: €3 per PRD / €9 per month with fair-use limit 15 PRDs/month (freemium premium) (idea to test, vs ChatPRD $15).
5. Analytics (PostHog): activation, exports, conversion, cost per PRD.
6. Public launch (LinkedIn, Product Hunt). App Store only after paying
   users are proven on web.

## Env vars
See `.env.example`. Keys only in env, never in code, never in chat.

## Stripe TEST mode — Mehreen steps (no live charging)
1. Create/sign in Stripe Dashboard, turn ON **Test mode** (top toggle).
2. Developers → API keys: copy **test** secret key `sk_test_...` and
   publishable key `pk_test_...` yourself. Never paste in chat/GitHub.
3. Vercel project → Settings → Environment Variables: add
   `STRIPE_SECRET_KEY` (sk_test_), `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
   (pk_test_), optionally `STRIPE_PRICE_ID_PER_PRD` (test price €3;
   if empty, code creates €3 price_data), redeploy.
4. Webhook (optional): Developers → Webhooks → Add endpoint
   `https://prdforge-ai-gamma.vercel.app/api/stripe/webhook`, event
   `checkout.session.completed`; copy signing secret `whsec_...` into
   Vercel `STRIPE_WEBHOOK_SECRET`, redeploy.
5. Test: Buy 1 PRD credit — €3 TEST → card `4242 4242 4242 4242`,
   any future date/CVC → success page unlocks 1 test credit.
   Label screenshots TEST MODE. Do not claim paid customers/revenue.
6. Live mode later only after German legal/tax, Impressum/terms/privacy,
   login + persistent credit store, and Mehreen's explicit go-ahead.


## Malay review fixes (28 Dec 2026)
- Result order: Reviewer score + executive summary first; open issues lower.
- Short first-draft generation option plus Full/Short result view.
- Fix this gap button per open issue/reviewer gap: targeted patch + re-score, no whole regeneration and no extra PRD credit (daily beta cap still protects API budget).
- Pricing decision: €9/month with fair-use limit 15 PRDs/month (Mehreen chose €9; cap lowered from 30).
- Export: Copy for Notion, Notion Markdown download, Copy for Confluence, Confluence wiki download, Copy Jira stories, Jira CSV download. These are copy/download exports, not direct Notion/Confluence/Jira API integrations.
- Company template: paste template or upload .txt/.md; Writer follows headings/order where compatible.

## Guidance pack in every PRD (integrations, NFRs, eval, GDPR/EU AI Act)

Deterministic `lib/guidance.js` (no extra model call) appends a guidance
pack to every result — shown in the UI and included in Markdown, Word,
Excel, Notion and Confluence exports; the Writer/Reviewer prompts also
require these topics in the PRD body itself:

- **Integrations guidance:** step-by-step copy/download handover for
  Notion (paste Markdown / import .md), Confluence (wiki markup paste /
  .txt insert) and Jira (paste stories / import CSV, mapping Summary,
  Description, Issue Type, Labels), each with post-import checks
  (tables, permissions, project key/required fields). Explicitly
  copy/download only — no direct API integration, OAuth or workspace
  connection is claimed or implemented.
- **NFR section/checklist:** performance (p95), availability SLO,
  scalability/load, recovery (RTO/RPO, rollback), security, privacy,
  accessibility (WCAG 2.2 AA), internationalisation, observability,
  AI cost ceiling, compatibility and support SLA — each row asks for a
  numeric target, owner and test/evidence; placeholders are labelled
  to confirm, never presented as measured results.
- **Eval metrics guidance:** metrics by task type (precision/recall/F1
  + confusion matrix; recall@k/precision@k vs random k/N baseline;
  faithfulness/hallucination/completeness; safety/PII/injection failure
  rates), golden-set design, LLM-judge validation against human labels,
  slice analysis, numeric release gate with sample size, regression on
  prompt/model change, and live drift/override monitoring.
- **GDPR / EU AI Act guidance:** GDPR checklist (controller/processor,
  lawful basis, minimisation, retention/deletion, rights/erasure,
  DPA/subprocessors incl. model provider, residency/transfers, security,
  DPIA trigger, breach path) and EU AI Act checklist (provider vs
  deployer, prohibited-practice screen, Annex III high-risk screen,
  AI-interaction/content transparency, human oversight, logging,
  model/version record). Planning checklist only — not legal advice,
  not a compliance claim; DPO/legal must confirm applicability, risk
  class and current phase-in dates.
