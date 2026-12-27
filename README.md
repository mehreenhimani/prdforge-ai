# PRDForge AI — 0-to-1 B2B SaaS Multi-Agent AI PRD Platform

**Live beta:** https://prdforge-ai-gamma.vercel.app  
**Built by:** Mehreen Himani, Senior AI Product Manager, Stuttgart  
**Status:** 0-to-1 B2B SaaS (software-as-a-service) product in live public beta, pre-revenue. Freemium model: 3 free PRDs, pricing hypothesis €3/PRD, €9/month; Stripe Checkout verified in test mode (no real charge). No paying users or revenue claimed yet.

PRDForge AI is a hosted B2B SaaS platform for product managers and product teams, built 0-to-1 from product discovery and competitor analysis through positioning, specification, multi-agent build, evaluation and deployment to public beta and freemium monetisation design. It turns a product idea or pasted notes into a structured, downloadable PRD. It was built to close a gap in generic PRD generators: AI products need discovery, model/evaluation design, failure scenarios and rollout metrics — not only features and user stories.

## What it generates

- **AI PRD mode:** 41-row 4D Method table — Discover, Design, Develop, Deploy — covering user problems, product features, success metrics, AI requirements, failure scenarios and rollout strategy.
- **Classic PRD mode:** strategic fit, user problem, goals and metrics, solution, functional requirements, risks, out of scope.
- **PM capability pack:** strategy, vision, narrative, customer insight, leading/lagging metrics, roadmap, OKRs, product spec and design alignment.
- **Delivery packs:** user stories with Given/When/Then acceptance criteria and Jira/Linear CSV export; master prompt with variables/guardrails and an evaluation set.
- **Downloads:** Markdown, Word and Excel.
- **Clickable domain examples:** fintech fraud triage, healthcare discharge summary, B2B SaaS churn copilot and AI meeting assistant.

## Architecture

```mermaid
flowchart LR
    U[User: idea or notes] --> UI[Next.js UI<br/>forge design, examples, downloads]
    UI --> API[Next.js API routes<br/>SSE stage progress]
    API --> L[Signed-cookie free limit<br/>3 PRDs + daily cap]
    API --> D[Discovery agent<br/>Claude Haiku: evidence vs assumptions]
    D --> W[Writer agent<br/>Claude Sonnet: 4D / Classic PRD]
    W --> R[Reviewer agent<br/>Claude Sonnet: strict rubric score]
    R -->|score below 90| P[Targeted patch revision<br/>flagged rows only]
    P --> R2[Reviewer re-score]
    R --> O[Executive summary + open-issues banner]
    R2 --> O
    O --> DL[Markdown / Word / Excel downloads]
    API -.-> LOG[Server logs: stage, tokens,<br/>latency, estimated cost only]
```

### Model routing and cost

| Stage | Model tier | Why |
|---|---|---|
| Discovery / notes extraction | Claude Haiku | Cheap, fast extraction; separates evidence from assumptions |
| Writer | Claude Sonnet | Long-document quality and instruction following |
| Reviewer | Claude Sonnet | Strict scoring, metric anti-gaming, schedule/contradiction checks |
| Patch revision | Claude Sonnet | Rewrites only flagged rows, then re-scores |

Typical measured cost is about $0.12–0.25 per PRD with revision; every generation logs tokens, latency and estimated cost server-side. No user content or keys are logged.

## Quality and guardrails

- Evidence vs assumptions are labelled; invented metrics are challenged by the Reviewer.
- Metric anti-gaming checks compare targets with random baselines.
- If revision does not fix reviewer gaps, an **open-issues banner** lists them prominently.
- Reviewer failure retries once; if it still fails, the PRD is returned with “Score unavailable”, never 0/100.
- AI output can hallucinate — users must verify metrics, market and legal claims.
- Strict external Claude review improved from 74 → 82 → 85/100 across fix cycles in Dec 2026. Internal reviewer scores are not presented as external quality.

## Tech stack

- Next.js, React, Vercel Hobby deployment
- Anthropic Claude API via environment variables only
- Server-Sent Events for real stage progress
- Signed httpOnly cookie for free-limit counting; daily generation cap
- Provider abstraction in `lib/ai.js` for future OpenAI/Azure routing

## Screenshots

> Placeholder — add before making the repository public:
>
> - `docs/screenshots/home.png` — hero, agent pipeline and generator form
> - `docs/screenshots/architecture.png` — architecture/flow section
> - `docs/screenshots/result.png` — generated 4D PRD, reviewer score and downloads
> - `docs/screenshots/mobile.png` — phone result cards

![PRDForge AI home](docs/screenshots/home.png)

## Run locally

```bash
npm install
npm run dev
```

Without `ANTHROPIC_API_KEY`, demo/mock mode runs with sample content and no API cost. For real generation, copy `.env.example` to `.env.local`, add your own Anthropic key and model names, and set a provider spending limit first. Never commit `.env.local` or paste keys in chat/issues.

## Roadmap to paid

1. Collect PM beta reviews: score, gaps, willingness to pay.
2. Login and persistent usage store — close the cookie-reset limit.
3. German business/tax check, Impressum, privacy notice and consumer terms.
4. Stripe Checkout verified in test mode (€3 test checkout, +1 credit unlocked server-side, no real charge); live charging only after login/persistent credits and German legal/tax setup: €3/PRD, €9/month fair-use 30 PRDs/month. Login, teams/roles and multi-tenancy are the remaining steps from SaaS beta to full SaaS.
5. Analytics for activation, exports, conversion and cost per PRD.
6. Public launch only after paying-user proof; App Store wrapper after web payment works.

## Privacy

Ideas/notes are sent to the Anthropic API only to generate the PRD. The beta app does not save ideas, notes or PRDs in a database after the response. The usage cookie counts free PRDs only. Full legal pages must be published before charging in Germany.
