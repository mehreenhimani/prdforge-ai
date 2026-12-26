// AI provider abstraction — hybrid model routing (Mehreen's decision, 26 Dec 2026).
// Provider: Claude via the Anthropic API (ANTHROPIC_API_KEY).
// Routing: Claude Haiku (cheap) = Discovery + notes extraction;
// Claude Sonnet (strong) = Writer + Reviewer (quality where it matters).
// Model names come from env vars, so they can change without a code change.
// Keys only from env, never logged. No key set = mock/demo mode, no cost.
// Extension point: callStage() dispatches on cfg.provider — an OpenAI or
// Azure OpenAI provider can be added there later without touching stages.

export const AI_ESSENTIALS = [
  "User problems",
  "Product features",
  "Success metrics",
  "AI requirements",
  "Failure scenarios",
  "Rollout strategy",
];

export const CLASSIC_FACTORS = [
  "Strategic fit",
  "User problem",
  "Goals and metrics",
  "Solution",
  "Functional requirements",
  "Risks",
  "Out of scope",
];

const PHASES = ["Discover", "Design", "Develop", "Deploy"];

function mockResult({ mode, idea, audience, industry, notes }) {
  const product = idea?.trim() || "Your AI product";
  const who = audience?.trim() || "target users";
  const sector = industry?.trim() || "their industry";
  const grounded = notes?.trim()
    ? " Grounded in the notes you pasted; anything not in the notes is marked as an assumption."
    : " [Assumption: validate with user research.]";

  if (mode === "classic") {
    const body = {
      "Strategic fit": `${product} supports the company strategy by solving a frequent, painful workflow for ${who} in ${sector}, with a focused MVP that can prove value before scale.${grounded}`,
      "User problem": `${who} lose time and make errors doing this work manually today; current tools are generic and do not fit their workflow.`,
      "Goals and metrics": "North star: weekly active users completing the core task. Leading: activation rate, time to first value. Lagging: retention at 30 days, revenue per user. Target numbers to set with baseline data — do not invent.",
      "Solution": `A focused product that takes the user's input, guides them with smart questions, and produces a complete, editable result they can download and share.`,
      "Functional requirements": "Must: guided intake, generation, edit, download (Markdown/Word/Excel), usage limit. Should: saved history, templates. Could: integrations, team workspace.",
      "Risks": "Output quality varies (hallucination) — mitigate with reviewer scoring, evidence/assumption labels and evaluation set. Cost per generation — mitigate with free limit and cheaper model for simple stages. Adoption — mitigate with private beta and feedback loop.",
      "Out of scope": "No new foundation model training, no mobile app in v1, no team collaboration in v1, no regulated advice.",
    };
    return {
      mode,
      title: product,
      sections: CLASSIC_FACTORS.map((h) => ({ heading: h, body: body[h] })),
      reviewer: {
        score: 82,
        strengths: ["All seven factors covered", "Metrics split leading/lagging"],
        gaps: ["Add baseline numbers from research", "Name first beta users"],
      },
      demo: true,
    };
  }

  const rowsByPhase = {
    Discover: [
      ["Business Value Map", "Market attractiveness", "What industry, headwinds/tailwinds and competitors?", `${sector}; competitors are generic tools that do not force AI PM thinking. Validate market size with research — no invented numbers.${grounded}`],
      ["User Value Map", "User problems", "Who has the pain, how often, how severe?", `${who} struggle with slow, inconsistent manual work; most severe pain is quality gaps found late.`],
      ["User Value Map", "AI opportunities", "Which pain points can AI uniquely solve, ranked?", "1) Generate structured first draft. 2) Check quality and flag gaps. 3) Reuse context from notes."],
      ["AI Solution Hypothesis", "Diverge / Converge", "Top 3 solutions, which one and why?", "Chosen: multi-agent generator (Discover/Design/Develop/Deploy + Reviewer) for quality and explainability."],
    ],
    Design: [
      ["Target workflow", "Product features", "What is the ideal workflow and feature set?", "Intake or paste notes -> guided questions -> generated PRD -> reviewer score -> edit -> download Markdown/Word/Excel."],
      ["AI interaction", "Inputs / outputs", "What goes in, what comes out?", "Input: idea, audience, industry, notes. Output: 4D table, six essentials checklist, reviewer score."],
      ["Master prompt", "Initial master prompt", "What is the core prompt design?", "Role + template rules + 'mark assumptions, invent no metrics' + structured JSON output per phase."],
    ],
    Develop: [
      ["Model", "AI requirements", "Model, RAG, latency, cost?", "Claude API with hybrid routing (Haiku for discovery/extraction, Sonnet for writing/review); structured output validated before rendering; target draft under 90 seconds; log tokens/cost/latency/errors per generation."],
      ["Evaluation", "Evaluation set", "How is quality tested?", "Golden set of 20 ideas scored for completeness, specificity, hallucinated evidence; regression-test prompt/model changes."],
      ["Failure handling", "Failure scenarios", "What can go wrong and what happens?", "Hallucinated metrics -> assumption labels + reviewer. Provider timeout -> saved stages + resume. Abuse -> free limit. Confidential input -> privacy warning, deletion."],
    ],
    Deploy: [
      ["Launch", "Rollout strategy", "How does it reach users?", "Private beta with 5 trusted PMs, fix top issues, then public link, then login + payment, then Product Hunt/LinkedIn launch."],
      ["Metrics", "Success metrics", "Leading and lagging metrics, OKRs?", "North star: PRDs exported/week. Leading: activation, first export. Lagging: paying users, retention. OKR: reach 10 paying users."],
      ["Legal / GTM", "Legal and feedback loops", "Legal checks and improvement loop?", "Terms, privacy, Impressum, German business/tax check before charging; weekly feedback review and iteration log."],
    ],
  };

  return {
    mode,
    title: product,
    phases: PHASES.map((phase) => ({
      phase,
      rows: rowsByPhase[phase].map(([theme, topic, question, response]) => ({
        theme, topic, question, response,
      })),
    })),
    essentials: AI_ESSENTIALS.map((name) => ({ name, covered: true })),
    reviewer: {
      score: 84,
      strengths: ["All six essentials covered", "Failure scenarios explicit"],
      gaps: ["Add interview evidence", "Set metric baselines"],
    },
    demo: true,
  };
}


// ---- Provider + routing configuration (env only) ----
// Defaults checked Dec 2026: Sonnet 5.6 $2 in / $10 out per 1M tokens;
// Haiku 5.5 $0.10 in / $0.50 out per 1M (prompts up to 100k tokens; our
// discovery prompts are far below that). Verify in Anthropic Console.
const DEFAULT_STRONG_MODEL = "claude-sonnet-5-6";
const DEFAULT_CHEAP_MODEL = "claude-haiku-5-5";

function providerConfig() {
  if (!process.env.ANTHROPIC_API_KEY) return null; // mock/demo mode
  return {
    provider: "anthropic",
    apiKey: process.env.ANTHROPIC_API_KEY,
    models: {
      strong: process.env.ANTHROPIC_STRONG_MODEL || DEFAULT_STRONG_MODEL,
      cheap: process.env.ANTHROPIC_CHEAP_MODEL || DEFAULT_CHEAP_MODEL,
    },
  };
  // To add OpenAI/Azure later: return { provider: "openai" | "azure-openai",
  // apiKey, models: { strong, cheap } } here and add a branch in callStage().
}

// USD per 1M tokens, used only to ESTIMATE cost in logs/metadata.
// Override in env when prices/models change; the Anthropic invoice is truth.
function pricePer1M(tier) {
  const env = (name, dflt) => {
    const v = Number(process.env[name]);
    return Number.isFinite(v) && v >= 0 && process.env[name] ? v : dflt;
  };
  return tier === "strong"
    ? { input: env("ANTHROPIC_STRONG_INPUT_PRICE_PER_1M", 2), output: env("ANTHROPIC_STRONG_OUTPUT_PRICE_PER_1M", 10) }
    : { input: env("ANTHROPIC_CHEAP_INPUT_PRICE_PER_1M", 0.1), output: env("ANTHROPIC_CHEAP_OUTPUT_PRICE_PER_1M", 0.5) };
}

function estimateCostUsd(tier, inputTokens, outputTokens) {
  const p = pricePer1M(tier);
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}

function parseJson(content) {
  const cleaned = String(content || "{}").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  // Tolerate any prose around the JSON object.
  const first = cleaned.indexOf("{"), last = cleaned.lastIndexOf("}");
  return JSON.parse(first >= 0 && last > first ? cleaned.slice(first, last + 1) : cleaned);
}

// Output caps per stage (Anthropic requires max_tokens; it also caps spend
// per call and includes any thinking tokens).
const MAX_TOKENS = { discovery: 3000, writer: 16000, reviewer: 3000 };

// One model call for one stage. Returns parsed JSON + usage for that stage.
async function callStage(cfg, { stage, tier, system, prompt }) {
  const model = cfg.models[tier];
  const started = Date.now();
  if (cfg.provider !== "anthropic") throw new Error(`Unsupported provider: ${cfg.provider}`);
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": cfg.apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: MAX_TOKENS[stage] || 4000,
      system,
      messages: [{ role: "user", content: prompt }],
      // No temperature: current Claude models require it omitted.
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Anthropic error ${res.status} at stage ${stage}: ${text.slice(0, 300)}`);
  }
  const data = await res.json();
  if (data.stop_reason === "max_tokens") {
    throw new Error(`Anthropic response truncated (max_tokens) at stage ${stage}; raise MAX_TOKENS.${stage}.`);
  }
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  const usage = data.usage || {};
  const inputTokens = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  const outputTokens = usage.output_tokens || 0;
  return {
    json: parseJson(text),
    stageUsage: {
      stage, tier, model, inputTokens, outputTokens,
      totalTokens: inputTokens + outputTokens,
      estimatedCostUsd: Number(estimateCostUsd(tier, inputTokens, outputTokens).toFixed(6)),
      latencyMs: Date.now() - started,
    },
  };
}

function inputBlock(input) {
  return [
    `Product idea: ${input.idea || ""}`,
    `Audience: ${input.audience || ""}`,
    `Industry: ${input.industry || ""}`,
    input.notes ? `User notes/transcript (source of truth):\n${input.notes.slice(0, 12000)}` : "No notes provided.",
  ].join("\n\n");
}

// Stage 1 (cheap): Discovery + notes extraction -> compact brief for Writer.
function discoveryPrompt(input) {
  return [
    "You are the Discovery agent of PRDForge AI. Extract and structure only; do not write the PRD.",
    "Ground everything in the user input. Separate evidence (stated in input) from assumptions. Invent no market numbers, budgets or metrics.",
    'Return ONLY JSON: {"product": string, "audience": string, "industry": string, "userProblems": [string], "evidence": [string], "assumptions": [string], "aiOpportunities": [string], "constraints": [string]}',
    inputBlock(input),
  ].join("\n\n");
}

// Stage 2 (strong): Writer -> full PRD document.
function writerPrompt(input, brief) {
  const structure =
    input.mode === "classic"
      ? `Classic PRD with exactly these section headings: ${CLASSIC_FACTORS.join(", ")}. Return JSON: {"title": string, "sections": [{"heading": string, "body": string}]}`
      : `AI PRD using the 4D method. Phases Discover, Design, Develop, Deploy, each with 3-5 rows. Must explicitly cover six essentials: ${AI_ESSENTIALS.join(", ")}. Return JSON: {"title": string, "phases": [{"phase": string, "rows": [{"theme": string, "topic": string, "question": string, "response": string}]}], "essentials": [{"name": string, "covered": boolean}]}`;
  return [
    "You are the Writer agent of PRDForge AI, a multi-agent product (Discover -> Design -> Develop -> Deploy -> Reviewer score).",
    "Think like an AI Product Manager, not just someone prompting a model. Be specific and practical; generic filler is a failure.",
    "Ground everything in the discovery brief and user input. Mark missing facts as [Assumption]. Invent no market numbers, budgets or metrics; propose metric definitions and say baselines must be measured.",
    "Include leading and lagging metrics, failure scenarios with mitigations, evaluation approach, and rollout strategy where the structure asks for them.",
    structure,
    "Return ONLY valid JSON, no markdown fences.",
    `Discovery brief (from cheap-model extraction):\n${JSON.stringify(brief)}`,
    inputBlock(input),
  ].join("\n\n");
}

// Stage 3 (strong): Reviewer -> score, strengths, gaps.
function reviewerPrompt(input, prd) {
  const checks =
    input.mode === "classic"
      ? `Check all seven factors are present and substantive: ${CLASSIC_FACTORS.join(", ")}.`
      : `Check all four phases and all six essentials are present and substantive: ${AI_ESSENTIALS.join(", ")}. Penalise missing failure scenarios, vague metrics, invented numbers and generic content.`;
  return [
    "You are the Reviewer agent of PRDForge AI. Score this PRD honestly, like a senior AI PM reviewing a colleague's work.",
    checks,
    'Return ONLY JSON: {"score": number 0-100, "strengths": [string], "gaps": [string]}. Max 4 strengths, max 4 gaps, each one short sentence.',
    `PRD to review:\n${JSON.stringify(prd).slice(0, 16000)}`,
  ].join("\n\n");
}

function buildMeta({ provider, demo, stageUsages }) {
  const sum = (k) => stageUsages.reduce((a, s) => a + (s[k] || 0), 0);
  return {
    provider,
    demo,
    routing: stageUsages.map(({ stage, tier, model }) => ({ stage, tier, model })),
    usage: {
      inputTokens: sum("inputTokens"),
      outputTokens: sum("outputTokens"),
      totalTokens: sum("totalTokens"),
      estimatedCostUsd: Number(sum("estimatedCostUsd").toFixed(6)),
      stages: stageUsages,
    },
  };
}

export async function generatePrd(input) {
  const cfg = providerConfig();

  if (!cfg) {
    const result = mockResult(input);
    const meta = buildMeta({
      provider: "mock",
      demo: true,
      stageUsages: [
        { stage: "discovery", tier: "cheap", model: "mock", inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0, latencyMs: 0 },
        { stage: "writer", tier: "strong", model: "mock", inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0, latencyMs: 0 },
        { stage: "reviewer", tier: "strong", model: "mock", inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0, latencyMs: 0 },
      ],
    });
    console.info("[prdforge] generation", JSON.stringify({ mode: input.mode, ...meta }));
    return { ...result, meta };
  }

  const stageUsages = [];

  const discovery = await callStage(cfg, {
    stage: "discovery", tier: "cheap",
    system: "You extract structured discovery briefs as strict JSON.",
    prompt: discoveryPrompt(input),
  });
  stageUsages.push(discovery.stageUsage);

  const writer = await callStage(cfg, {
    stage: "writer", tier: "strong",
    system: "You generate structured PRDs as strict JSON.",
    prompt: writerPrompt(input, discovery.json),
  });
  stageUsages.push(writer.stageUsage);
  const prd = writer.json;

  let reviewer = prd.reviewer || null;
  try {
    const review = await callStage(cfg, {
      stage: "reviewer", tier: "strong",
      system: "You review PRDs and return strict JSON scores.",
      prompt: reviewerPrompt(input, prd),
    });
    stageUsages.push(review.stageUsage);
    if (typeof review.json.score === "number") reviewer = review.json;
  } catch (e) {
    // Reviewer is a quality gate, not a hard dependency: keep the PRD,
    // label the missing review honestly instead of failing the generation.
    console.warn("[prdforge] reviewer stage failed:", String(e.message || e).slice(0, 200));
    reviewer = reviewer || { score: 0, strengths: [], gaps: ["Reviewer stage failed — score unavailable, review manually."] };
  }

  const meta = buildMeta({ provider: cfg.provider, demo: false, stageUsages });
  // Server log: tokens/cost/routing only — no keys, no user content.
  console.info("[prdforge] generation", JSON.stringify({ mode: input.mode, ...meta }));

  return { ...prd, mode: input.mode, reviewer, demo: false, meta };
}
