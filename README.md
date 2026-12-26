# PRDForge AI — deployable public version

A working AI PRD generator real users can open from a public link.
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
- Paste notes/transcript input, one-click "AI Meeting Assistant" example.
- Downloads: Markdown, Word (.doc), Excel (.xls).
- Free limit: 3 generations per user, enforced server-side.
- Anthropic API via environment variables only. With no key set it runs
  in free mock/demo mode (sample content, no cost) for safe testing.
- Every generation logs stage, model tier, tokens, latency and estimated
  cost on the server, and returns the same as `result.meta` in the API
  response (no keys, no user content in logs).
- Login and Stripe are marked stubs (`lib/next-steps.js`), not active.

## Hybrid routing and cost per PRD

| Stage | Tier | Default model | Price per 1M tokens | Job |
|---|---|---|---|---|
| Discovery | cheap | `claude-haiku-5-5` | $0.10 in / $0.50 out | Extract brief from idea/notes, separate evidence vs assumptions |
| Writer | strong | `claude-sonnet-5-6` | $2 in / $10 out | Write the full 4D or Classic PRD |
| Reviewer | strong | `claude-sonnet-5-6` | $2 in / $10 out | Score, strengths, gaps |

Prices checked Dec 2026. Note: Haiku's cheap rate applies to prompts up
to 100k tokens (our discovery prompts are far below that; notes input is
capped in code). Model names and prices are env vars
(`ANTHROPIC_STRONG_MODEL`, `ANTHROPIC_CHEAP_MODEL`, optional
`ANTHROPIC_*_PRICE_PER_1M`), so they can change without a code change.
Check the model names in your Anthropic Console before deploying.

Estimated cost: assuming ~10k input + ~8k output tokens per PRD across
stages, hybrid routing lands around **$0.03–0.05 per PRD** (Sonnet-only
would be ~$0.10, Haiku-only under $0.01). Beta of 5 PMs × 3 PRDs ≈
$0.50–0.75 total. At €5 per PRD the margin is very healthy; the real
risk is abuse, which is why the 3-free limit and a spending limit
matter. Actual cost per generation is logged — trust the logs and the
Anthropic invoice over this estimate. Output caps (`max_tokens` per
stage in `lib/ai.js`) also bound worst-case spend per call.

**Honest limits**
- AI output can hallucinate. Verify metrics/market/legal claims.
- Usage counting uses an anonymous cookie + simple store
  (`lib/limit.js`). On Vercel the filesystem is ephemeral: before public
  launch, replace it with Vercel KV/Postgres/Supabase (same functions).
  Clearing browser storage can reset a guest's free count until login.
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
   `ANTHROPIC_CHEAP_MODEL`, `FREE_GENERATION_LIMIT=3`.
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
4. Pricing page: €5 per PRD / €15 per month (idea to test, vs ChatPRD $15).
5. Analytics (PostHog): activation, exports, conversion, cost per PRD.
6. Public launch (LinkedIn, Product Hunt). App Store only after paying
   users are proven on web.

## Env vars
See `.env.example`. Keys only in env, never in code, never in chat.
