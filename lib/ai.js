// AI provider abstraction — hybrid model routing (Mehreen's decision, 26 Dec 2026).
// Provider: Claude via the Anthropic API (ANTHROPIC_API_KEY).
// Routing: Claude Haiku (cheap) = Discovery + notes extraction;
// Claude Sonnet (strong) = Writer + Reviewer (quality where it matters).
// Quality loop: if the strict Reviewer scores the first draft below 90,
// the Writer runs a revision pass fixing every listed gap, then the
// Reviewer re-scores. Max TWO revisions, stopping when a revision does
// not improve the score; the best-scoring version is returned. This
// bounds cost and latency while giving the loop a real chance at 90+.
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

export const QUALITY_TARGET_SCORE = 90;
export function shouldRevise(score) {
  return typeof score === "number" && Number.isFinite(score) && score < QUALITY_TARGET_SCORE;
}

function mockResult({ mode, idea, audience, industry, notes }) {
  const product = idea?.trim() || "Your AI product";
  const who = audience?.trim() || "target users";
  const sector = industry?.trim() || "their industry";
  const grounded = notes?.trim()
    ? " Grounded in the notes you pasted; anything not in the notes is marked as an assumption."
    : " [Assumption: validate with user research.]";

  if (mode === "classic") {
    const body = {
      "Strategic fit": `${product} supports the company strategy by solving a frequent, painful workflow for ${who} in ${sector}, with a focused MVP that can prove value before scale. Business case: value at risk = hours lost + errors today [Assumption: quantify with 5 user interviews before build]. Alternatives: status quo/manual work, generic ChatGPT/Claude prompting, specialist tools. Build reason: structured 4D workflow, evidence labels and reviewer gate that generic chat does not enforce.${grounded}`,
      "User problem": `${who} lose time and make errors doing this work manually today; current tools are generic and do not fit their workflow.`,
      "Goals and metrics": "North star: weekly active users completing the core task (numerator/denominator, 7-day window, deduplicated per user). Leading: activation rate, time to first value. Lagging: retention at 30 days, revenue per user. Every primary metric states its status-quo/random baseline and an anti-gaming definition; target must beat that baseline by a named margin [Proposed target], never a number random selection would already reach.",
      "Solution": `A focused product that takes the user's input, guides them with smart questions, and produces a complete, editable result they can download and share.`,
      "Functional requirements": "Must: guided intake, generation, edit, download (Markdown/Word/Excel), usage limit. Should: saved history, templates. Could: integrations, team workspace.",
      "Risks": "Privacy/GDPR (EU users): lawful basis, data minimisation, retention limit, processor/DPA terms, no secrets or personal data in inputs. Output quality varies (hallucination) — mitigate with reviewer scoring, evidence/assumption labels and evaluation set. Cost per generation — mitigate with free limit and cheaper model for simple stages. Adoption — mitigate with private beta and feedback loop.",
      "Out of scope": "No new foundation model training, no mobile app in v1, no team collaboration in v1, no regulated advice.",
    };
    return {
      mode,
      title: product,
      sections: CLASSIC_FACTORS.map((h) => ({ heading: h, body: body[h] })),
      reviewer: {
        score: 91,
        strengths: ["All seven factors covered", "Metrics split leading/lagging", "Revision pass applied provisional targets and gates"],
        gaps: ["Confirm baselines with research before build"],
      },
      demo: true,
    };
  }

  const rowsByPhase = {
    Discover: [
      ["Business Value Map", "Market attractiveness", "What industry, headwinds/tailwinds and competitors?", `${sector}; business case: revenue/value at risk from today\u2019s manual pain [Assumption: quantify in discovery, no invented numbers]. Competitors/alternatives: generic ChatGPT/Claude, specialist PRD tools, status quo. Build vs buy: build only for the enforced 4D + reviewer workflow generic tools lack.${grounded}`],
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
      ["Model", "AI requirements", "Model, RAG, latency, cost?", "Claude API with hybrid routing (Haiku for discovery/extraction, Sonnet for writing/review); structured output validated before rendering; target draft under 90 seconds; log tokens/cost/latency/errors per generation. GDPR for EU users: lawful basis, minimisation, retention, DPA/subprocessors, data-residency check, DPIA trigger assessed; never paste secrets/personal data."],
      ["Evaluation", "Evaluation set", "How is quality tested?", "Golden set of 20 ideas scored for completeness, specificity, hallucinated evidence; regression-test prompt/model changes."],
      ["Failure handling", "Failure scenarios", "What can go wrong and what happens?", "Hallucinated metrics -> assumption labels + reviewer. Provider timeout -> saved stages + resume. Abuse -> free limit. Confidential input -> privacy warning, deletion."],
    ],
    Deploy: [
      ["Launch", "Rollout strategy", "How does it reach users?", "Schedule with dependencies: weeks 1-2 discovery + labelling setup (200 items x 5 min / 2 labellers = ~2 days each, after data access), weeks 3-6 build, week 7 evaluation + release tests, weeks 8-9 private beta with 5 trusted PMs; fix top issues, then public link, then login + payment. Every failure mitigation below uses only features in the Design feature list — no orphan references."],
      ["Metrics", "Success metrics", "Leading and lagging metrics, OKRs?", "North star: PRDs exported/week (deduplicated users, fixed 7-day window). Leading: activation, first export. Lagging: paying users, retention. Each primary metric shows status-quo/random baseline and anti-gaming definition; target beats baseline by named margin [Proposed target]. OKR: reach 10 paying users."],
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
      score: 92,
      strengths: ["All six essentials covered", "Failure scenarios explicit", "Revision pass applied targets, thresholds and gates"],
      gaps: ["Confirm baselines with interview evidence before build"],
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

// Robust JSON parsing for model output. Models occasionally emit fences,
// prose around the object, trailing commas, missing commas between array
// elements, smart quotes, or literal newlines inside strings. Repair the
// common cases; callStage() retries once if this still fails, and users
// never see a raw parser error.
export function parseJson(content) {
  let s = String(content || "{}").replace(/^﻿/, "").trim();
  s = s.replace(/```(?:json)?/gi, "").trim();
  const first = s.indexOf("{"), last = s.lastIndexOf("}");
  if (first >= 0 && last > first) s = s.slice(first, last + 1);
  try { return JSON.parse(s); } catch { /* fall through to repair */ }

  // Escape literal control chars inside strings FIRST, then repair
  // missing/trailing commas with a scanner that never touches string
  // content (regex repairs corrupted values like "line2" + closing quote).
  let r = escapeControlCharsInStrings(
    s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
  );
  r = repairCommasOutsideStrings(r);
  r = closeUnbalanced(r);
  return JSON.parse(r);
}

// Insert missing commas between adjacent values and drop trailing
// commas, scanning outside strings only. Adjacent value boundaries:
// } ] "string" number true/false/null followed by { [ "string" number
// true/false/null with no comma or colon between them.
function repairCommasOutsideStrings(s) {
  let out = "", i = 0, prevValueEnd = false;
  const isWs = (c) => c === " " || c === "\n" || c === "\r" || c === "\t";
  while (i < s.length) {
    const ch = s[i];
    if (isWs(ch)) { out += ch; i++; continue; }
    if (ch === ",") {
      let j = i + 1;
      while (j < s.length && isWs(s[j])) j++;
      if (s[j] !== "}" && s[j] !== "]") out += ch;
      prevValueEnd = false; i++; continue;
    }
    if (ch === ":") { out += ch; prevValueEnd = false; i++; continue; }
    if (ch === "}" || ch === "]") { out += ch; prevValueEnd = true; i++; continue; }
    // Start of a value: string, object, array, number, or literal.
    let token = "", isValue = true;
    if (ch === '"') {
      let j = i + 1;
      while (j < s.length) {
        if (s[j] === "\\") { j += 2; continue; }
        if (s[j] === '"') { j++; break; }
        j++;
      }
      token = s.slice(i, j); i = j;
    } else if (ch === "{" || ch === "[") {
      token = ch; i++;
      if (prevValueEnd) out += ",";
      out += token; prevValueEnd = false; continue;
    } else {
      const m = s.slice(i).match(/^(true|false|null|-?\d[\d.eE+-]*)/);
      if (m) { token = m[0]; i += token.length; }
      else { isValue = false; token = ch; i++; }
    }
    if (isValue && prevValueEnd) out += ",";
    out += token;
    prevValueEnd = isValue;
  }
  return out;
}

// Escape literal newlines/tabs/control chars inside JSON strings.
function escapeControlCharsInStrings(s) {
  let out = "", inStr = false, esc = false;
  for (const ch of s) {
    if (inStr && !esc && ch === '"') { inStr = false; out += ch; continue; }
    if (!inStr && ch === '"') { inStr = true; out += ch; continue; }
    if (inStr && !esc && ch.charCodeAt(0) < 0x20) {
      out += ch === "\n" ? "\\n" : ch === "\r" ? "\\r" : ch === "\t" ? "\\t" : "";
      continue;
    }
    esc = inStr && !esc && ch === "\\";
    out += ch;
  }
  return out;
}

// Append closing brackets for any unclosed { or [ (outside strings).
function closeUnbalanced(s) {
  const stack = [];
  let inStr = false, esc = false;
  for (const ch of s) {
    if (inStr) {
      if (!esc && ch === '"') inStr = false;
      esc = !esc && ch === "\\";
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "}" || ch === "]") stack.pop();
  }
  let out = s;
  if (inStr) out += '"';
  while (stack.length) out += stack.pop() === "{" ? "}" : "]";
  return out;
}

// Output caps per stage (Anthropic requires max_tokens; it also caps spend
// per call and includes any thinking tokens).
const MAX_TOKENS = { discovery: 3000, writer: 24000, reviewer: 6000, "writer-revision": 32000, "writer-revision-2": 32000, "reviewer-final": 6000, "reviewer-final-2": 6000 };

// One model call for one stage. Returns parsed JSON + usage for that stage.
// On a JSON parse failure, retries the stage ONCE with a stricter
// valid-JSON-only instruction; usage from both attempts is counted.
async function callStage(cfg, args) {
  try {
    return await callStageOnce(cfg, args);
  } catch (e) {
    if (!e.isJsonParseError) throw e;
    console.warn(`[prdforge] JSON parse failed at stage ${args.stage}; retrying once with stricter instruction.`);
    const retry = await callStageOnce(cfg, {
      ...args,
      prompt: args.prompt +
        "\n\nIMPORTANT: Your previous reply was not valid JSON. Reply with ONE valid JSON object only: no markdown fences, no prose, commas between every array element and object field, double quotes escaped inside strings, no literal line breaks inside strings.",
    });
    if (e.stageUsage) {
      retry.stageUsage = mergeUsage(e.stageUsage, retry.stageUsage);
    }
    return retry;
  }
}

function mergeUsage(a, b) {
  return {
    ...b,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
    estimatedCostUsd: Number((a.estimatedCostUsd + b.estimatedCostUsd).toFixed(6)),
    latencyMs: a.latencyMs + b.latencyMs,
    retried: true,
  };
}

async function callStageOnce(cfg, { stage, tier, system, prompt }) {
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
    const err = new Error(`Anthropic error ${res.status} at stage ${stage}: ${text.slice(0, 300)}`);
    err.reason = `api_${res.status}`;
    throw err;
  }
  const data = await res.json();
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  const usage = data.usage || {};
  const inputTokens = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  const outputTokens = usage.output_tokens || 0;
  const stageUsage = {
    stage, tier, model, inputTokens, outputTokens,
    totalTokens: inputTokens + outputTokens,
    estimatedCostUsd: Number(estimateCostUsd(tier, inputTokens, outputTokens).toFixed(6)),
    latencyMs: Date.now() - started,
  };
  if (data.stop_reason === "max_tokens") {
    const err = new Error(`Anthropic response truncated (max_tokens) at stage ${stage}`);
    err.reason = "max_tokens_truncation";
    err.stageUsage = stageUsage;
    throw err;
  }
  try {
    return { json: parseJson(text), stageUsage };
  } catch (parseError) {
    const err = new Error(`Model returned invalid JSON at stage ${stage}`);
    err.isJsonParseError = true;
    err.stageUsage = stageUsage;
    throw err;
  }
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
    "Ground everything in the discovery brief and user input. Mark missing facts as [Assumption]. Invent no statistics, market numbers, budgets or baselines; figures from the user input must be quoted as reported and unverified.",
    "Quality bar (top-1% AI PM): decision-grade specifics, not principles alone.",
    "- Metrics: label leading vs lagging; METRIC SANITY (mandatory): every primary metric needs an anti-gaming definition — exact numerator, denominator/population, fixed evaluation time window, deduplication rule — plus the RANDOM and STATUS-QUO baseline value computed explicitly, and a target that beats that baseline by a named, meaningful margin. Example of failure: 'churned account caught if in weekly top-10 of 60 at any time in 90 days' — random weekly picks already score ~90%, so a 70% target is meaningless; instead fix one evaluation window, cap k, and compare against random k/N recall. Any ranking/top-k/recall metric must state k, N, window and random-baseline recall. Define scoring weights/terms (e.g. what counts as churn, in what window) or mark them [Assumption to define in discovery].",
    "- Business case (Discover / strategic-fit rows, and capability coverage): revenue or value at risk today (labelled [Assumption] with how to validate if no data — never invented), competitors and alternatives including generic ChatGPT/Claude, specialist tools and the status quo/manual process, and an explicit build-vs-buy reason: why this product wins over prompting a general chatbot.",
    "- Metrics detail: label leading vs lagging; EVERY key metric needs definition, baseline (or 'baseline to measure in discovery' with the stage/date by which it is measured), a PROVISIONAL NUMERIC target clearly marked [Proposed target], a numeric go/no-go gate, timeframe, and owner. No metric may end at 'to be agreed' without a proposed number. Define every vague term (e.g. 'top of queue' = top N or top X%). State what improvement would justify building/continuing and what result would stop it.",
    "- Failure scenarios: for each, give detection signal with a numeric alert threshold where possible, mitigation/fallback, and owner. Cover model, human, system and privacy failures, including OMISSION failures (what the AI misses, drops or fails to flag) and how omission is detected and measured, wherever relevant.",
    "- AI requirements: GDPR/privacy where EU users or personal data are involved — lawful basis, data minimisation, retention/deletion, processor/DPA and subprocessors, data residency, DPIA trigger, user warning not to paste secrets/personal data (if clearly non-EU, state the local equivalent check). Model approach and why, data needed and its limits, evaluation set design (size, composition, labelling) with a numeric release gate, guardrails/human control, a numeric p95 latency budget in seconds, and a numeric cost-per-task ceiling in USD. Numbers are proposals to validate, marked as such — never presented as measured facts.",
    "- Buildability: acceptance criteria in Given/When/Then form for every P0 feature; numeric decision thresholds wherever the product suggests, ranks, routes or blocks an action (what score/confidence triggers each path, and what happens below it); integration points named.",
    "- Rollout: stages with numeric entry/exit gates, pilot sample size AND duration per stage, rollback trigger with threshold and owner, and the decision date/owner for go-live.",
    "- Schedule realism (mandatory): a phased timeline (discovery, data/labelling, build, evaluation, release tests, pilot) where durations fit the work — state dependencies (what must finish before what starts), assumed team/staffing, and throughput maths for any labelling/review volume (items x minutes each / people = days). Never compress discovery + build + hundreds of labelled items + all release tests into an impossible window; if scope does not fit, cut scope or extend the timeline and say which.",
    "- Internal consistency (mandatory): define one in-scope feature list (P0/P1 with names) and reference ONLY those features in failure scenarios, metrics, acceptance criteria and rollout. Every mitigation, alert, dashboard, section or workflow named anywhere must exist in that feature list or be added to it explicitly with priority and owner. No orphan references (e.g. a failure fallback relying on an 'urgent section' that is never specified as a feature). Cross-check before finishing: features = failure mitigations = metrics instrumentation = acceptance criteria.",
    "Include leading and lagging metrics, failure scenarios with mitigations, evaluation approach, and rollout strategy where the structure asks for them.",
    "Length discipline: 3-4 rows per phase, each response at most ~180 words. Dense specifics beat long prose; an over-long document risks truncation and scores worse.",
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
    "METRIC SANITY CHECK (do the arithmetic yourself): for every primary metric, compute the random/status-quo baseline from the stated denominator, selection size k and time window. If the target is at or below what random selection or the status quo already achieves, or the definition can be gamed (rolling/any-time windows, undefined denominator, repeated chances to count as success, undefined terms like churn or scoring weights), that is a SERIOUS error: cap the score at 78, name the flawed metric, show the baseline calculation, and write the gap as an instruction to redefine the metric with fixed window, numerator/denominator, deduplication and a target beating the baseline by a named margin. Never praise metrics you have not sanity-checked this way.",
    "SCHEDULE FEASIBILITY CHECK (do the maths yourself): verify the timeline can actually contain the work — discovery, data access/labelling volume (items x minutes / stated staffing), build, evaluation-set creation, release tests and pilot, in dependency order. If phases overlap impossibly or everything is compressed into a window too short for the stated scope (e.g. discovery + build + 300 labelled tickets + all release tests in weeks 1-4 with no staffing maths), that is a SERIOUS error: cap the score at 82, show your duration arithmetic, and write the gap as an instruction to re-plan with dependencies, staffing/throughput maths, and either a longer timeline or cut scope.",
    "CONTRADICTION / ORPHAN-REFERENCE CHECK (cross-read the whole document): every feature, section, dashboard, alert, workflow or mitigation named in failure scenarios, metrics, acceptance criteria or rollout must exist in the in-scope feature list. If a failure fallback or metric relies on something never specified as a feature (e.g. an 'urgent section' for cancellation messages absent from the feature list), or two sections contradict each other on scope, thresholds, owners or dates, cap the score at 85, name each orphan/contradiction with both locations, and write the gap as an instruction to either add it to the feature list with priority/owner or remove/replace the reference. A PRD scoring 90+ must have zero orphan references.",
    "Strict rubric — deduct for each missing item: business case (value/revenue at risk labelled as assumption if unvalidated, competitors/alternatives incl. generic ChatGPT/Claude and status quo, build-vs-buy reason); GDPR/privacy for EU/personal-data products (lawful basis, minimisation, retention, DPA/subprocessors, residency, DPIA trigger); metric random/status-quo baselines with anti-gaming definitions; provisional numeric targets/gates/timeframes/owners for every key metric; defined vague terms; failure detection signal + mitigation + owner per scenario including omission failures; AI evaluation gate, guardrails, numeric p95 latency budget, numeric cost-per-task ceiling; Given/When/Then acceptance criteria for P0 features; numeric decision thresholds; rollout stage gates with pilot sample size, duration and rollback trigger; feasible schedule with dependencies and staffing/throughput maths; zero orphan references or contradictions between features, failure scenarios, metrics and acceptance criteria. A PRD with no numeric targets or gates cannot score above 85. Invented statistics presented as fact cap the score at 70. A score of 90+ requires all of the above present and specific; do not award 90+ for coverage alone. Equally, when all rubric items ARE present with numeric targets, gates, thresholds, owners and acceptance criteria, award 90+ — remaining nice-to-haves belong in gaps without blocking 90. Calibrate: 80s = strong draft with a few missing specifics; 90+ = decision-ready.",
    'Return ONLY JSON: {"score": number 0-100, "strengths": [string], "gaps": [string]}. Max 4 strengths. Gaps: list the most material gaps (max 6, prioritised), each as one concrete, fixable instruction naming exactly what is missing and where it belongs (e.g. \"Develop/Success metrics: add provisional numeric target, gate, timeframe and owner for false-positive rate\"), because a Writer revision pass will fix them verbatim.',
    `PRD to review (complete document — score only what is actually missing, never assume a section is absent without checking the full text):\n${JSON.stringify(prd).slice(0, 60000)}`,
  ].join("\n\n");
}

// Stage 4 (strong, only when first score < 90): Writer revision pass.
// Fixes every reviewer gap explicitly; returns the FULL revised PRD in the
// same JSON structure as the Writer stage.
function revisionPrompt(input, brief, prd, reviewer) {
  const structure =
    input.mode === "classic"
      ? `Classic PRD with exactly these section headings: ${CLASSIC_FACTORS.join(", ")}. Return JSON: {"title": string, "sections": [{"heading": string, "body": string}]}`
      : `AI PRD using the 4D method. Phases Discover, Design, Develop, Deploy, each with 3-5 rows. Must explicitly cover six essentials: ${AI_ESSENTIALS.join(", ")}. Return JSON: {"title": string, "phases": [{"phase": string, "rows": [{"theme": string, "topic": string, "question": string, "response": string}]}], "essentials": [{"name": string, "covered": boolean}]}`;
  const gaps = (reviewer.gaps || []).map((g, i) => `${i + 1}. ${g}`).join("\n");
  return [
    "You are the Writer agent of PRDForge AI running a REVISION pass. A strict Reviewer scored the draft below " +
      `${reviewer.score}/100. Rewrite the FULL PRD fixing EVERY numbered gap explicitly — do not just append notes.`,
    "Keep everything that already works; strengthen weak sections in place. Keep total length close to the draft (each response at most ~180 words) — fix gaps by sharpening, not by expanding every section. Ground in the brief/input; mark missing facts [Assumption]; proposed numbers must be labelled [Proposed target] / [Proposed gate], never presented as measured facts; invent no statistics.",
    "Non-negotiables for a 90+ score: metric sanity — every primary metric redefined anti-gaming style (numerator, denominator, fixed window, deduplication) with random/status-quo baseline computed and target beating it by a named margin (fix any metric random selection would already pass); business case with value at risk, competitors incl. generic ChatGPT/Claude/status quo, build-vs-buy; GDPR/privacy for EU/personal data; provisional numeric target + gate + timeframe + owner for every key metric; failure detection signal + mitigation + owner including omission failures; numeric p95 latency budget and cost-per-task ceiling; evaluation set size/composition with numeric release gate; Given/When/Then acceptance criteria for P0 features; numeric decision thresholds; rollout gates with pilot sample size, duration, rollback trigger and owner; REALISTIC schedule — re-plan any impossible timeline with dependency order, staffing and labelling/review throughput maths, cutting scope or extending duration explicitly; CONSISTENCY — remove or properly specify every orphan reference so failure mitigations, metrics and acceptance criteria only use features in the in-scope feature list, and resolve any contradictions on scope, thresholds, owners or dates.",
    structure,
    "Return ONLY valid JSON, no markdown fences.",
    `Reviewer gaps to fix (all of them):\n${gaps || "Raise specificity: numeric targets, thresholds, gates, owners throughout."}`,
    `Discovery brief:\n${JSON.stringify(brief)}`,
    `Draft PRD to revise (complete document):\n${JSON.stringify(prd).slice(0, 60000)}`,
    inputBlock(input),
  ].join("\n\n");
}

// Tolerant structural normalisation. Model JSON occasionally arrives with
// phases as an object, rows as strings, or a missing essentials list;
// normalise instead of discarding an otherwise good revision.
export function normalisePrd(input, prd) {
  if (!prd || typeof prd !== "object") return null;
  const out = { ...prd };
  if (input.mode === "classic") {
    let sections = prd.sections;
    if (sections && !Array.isArray(sections) && typeof sections === "object") {
      sections = Object.entries(sections).map(([heading, body]) => ({ heading, body: String(body ?? "") }));
    }
    if (!Array.isArray(sections)) return null;
    out.sections = sections
      .filter((x) => x && (x.heading || x.body))
      .map((x) => ({ heading: String(x.heading || "Section"), body: String(x.body ?? "") }));
    return out.sections.length >= 5 ? out : null;
  }
  let phases = prd.phases;
  if (phases && !Array.isArray(phases) && typeof phases === "object") {
    phases = Object.entries(phases).map(([phase, rows]) => ({ phase, rows }));
  }
  if (!Array.isArray(phases)) return null;
  const byName = new Map();
  for (const p of phases) {
    if (!p || typeof p !== "object") continue;
    const name = PHASES.find((x) => x.toLowerCase() === String(p.phase || "").trim().toLowerCase()) || String(p.phase || "").trim();
    let rows = Array.isArray(p.rows) ? p.rows : [];
    rows = rows.filter(Boolean).map((r) =>
      typeof r === "string"
        ? { theme: "", topic: "", question: "", response: r }
        : { theme: String(r.theme ?? ""), topic: String(r.topic ?? ""), question: String(r.question ?? ""), response: String(r.response ?? r.body ?? "") }
    ).filter((r) => r.response.trim());
    if (name && rows.length) byName.set(name, { phase: name, rows });
  }
  // Accept when at least 3 of 4 phases have rows; mergePrd fills any gap
  // from the original draft so nothing is lost.
  const present = PHASES.filter((x) => byName.has(x));
  if (present.length < 3) return null;
  out.phases = PHASES.filter((x) => byName.has(x)).map((x) => byName.get(x));
  if (!Array.isArray(out.essentials) || !out.essentials.length) {
    out.essentials = AI_ESSENTIALS.map((name) => ({ name, covered: true }));
  }
  return out;
}

function isUsablePrd(input, prd) {
  return normalisePrd(input, prd) !== null;
}

// Merge a revision over the original: revised phases/sections win, any
// phase/section the revision omitted is kept from the original, so a
// partial revision can never lose the Deploy phase or a factor.
export function mergePrd(input, original, revised) {
  const base = normalisePrd(input, original) || original;
  const rev = normalisePrd(input, revised);
  if (!rev) return null;
  if (input.mode === "classic") {
    const revByHeading = new Map(rev.sections.map((x) => [x.heading.toLowerCase(), x]));
    const sections = CLASSIC_FACTORS.map((h) =>
      revByHeading.get(h.toLowerCase()) ||
      base.sections.find((x) => x.heading.toLowerCase() === h.toLowerCase()) ||
      { heading: h, body: "" }
    );
    return { ...base, ...rev, sections };
  }
  const revByPhase = new Map(rev.phases.map((x) => [x.phase, x]));
  const baseByPhase = new Map((base.phases || []).map((x) => [x.phase, x]));
  const phases = PHASES.map((name) => revByPhase.get(name) || baseByPhase.get(name)).filter(Boolean);
  return { ...base, ...rev, phases };
}

function buildMeta({ provider, demo, stageUsages, revision = null }) {
  const sum = (k) => stageUsages.reduce((a, s) => a + (s[k] || 0), 0);
  return {
    provider,
    demo,
    routing: stageUsages.map(({ stage, tier, model }) => ({ stage, tier, model })),
    revision,
    usage: {
      inputTokens: sum("inputTokens"),
      outputTokens: sum("outputTokens"),
      totalTokens: sum("totalTokens"),
      estimatedCostUsd: Number(sum("estimatedCostUsd").toFixed(6)),
      stages: stageUsages,
    },
  };
}

export async function generatePrd(input, onStage = null) {
  // Real stage reporting: onStage(event) is called as each agent stage
  // actually starts/finishes, so streamed UI progress is server truth,
  // never a timer guess. Events: {stage, label, score?}.
  const emit = (stage, label, extra = {}) => {
    try { onStage && onStage({ stage, label, ...extra }); } catch { /* progress must never break generation */ }
  };
  const cfg = providerConfig();

  if (!cfg) {
    // Mock/demo simulates the full quality loop so UI/meta logic is testable
    // without a key: first draft below 90, one revision, final score 90+.
    emit("discovery", "Discovery agent reading your idea and notes");
    emit("writer", "Writer agent drafting your PRD");
    emit("reviewer", "Reviewer agent scoring the draft");
    emit("writer-revision", "Quality loop: Writer revising against Reviewer gaps", { score: input.mode === "classic" ? 82 : 84 });
    emit("reviewer-final", "Reviewer agent re-scoring the revised PRD");
    const result = mockResult(input);
    const initialScore = input.mode === "classic" ? 82 : 84;
    const stage = (stageName, tier) => ({ stage: stageName, tier, model: "mock", inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0, latencyMs: 0 });
    const meta = buildMeta({
      provider: "mock",
      demo: true,
      stageUsages: [
        stage("discovery", "cheap"),
        stage("writer", "strong"),
        stage("reviewer", "strong"),
        stage("writer-revision", "strong"),
        stage("reviewer-final", "strong"),
      ],
      revision: {
        attempted: true, succeeded: true, targetScore: QUALITY_TARGET_SCORE,
        initialScore, finalScore: result.reviewer.score, gapsFixed: 4, attempts: 1,
      },
    });
    console.info("[prdforge] generation", JSON.stringify({ mode: input.mode, ...meta }));
    return { ...result, meta };
  }

  const stageUsages = [];

  emit("discovery", "Discovery agent reading your idea and notes");
  const discovery = await callStage(cfg, {
    stage: "discovery", tier: "cheap",
    system: "You extract structured discovery briefs as strict JSON.",
    prompt: discoveryPrompt(input),
  });
  stageUsages.push(discovery.stageUsage);

  emit("writer", "Writer agent drafting your PRD");
  const writer = await callStage(cfg, {
    stage: "writer", tier: "strong",
    system: "You generate structured PRDs as strict JSON.",
    prompt: writerPrompt(input, discovery.json),
  });
  stageUsages.push(writer.stageUsage);
  let prd = normalisePrd(input, writer.json);
  if (!prd) throw new Error("Writer returned an incomplete PRD structure.");

  async function review(stageName, doc) {
    emit(stageName, stageName === "reviewer" ? "Reviewer agent scoring the draft" : "Reviewer agent re-scoring the revised PRD");
    const reviewCall = await callStage(cfg, {
      stage: stageName, tier: "strong",
      system: "You review PRDs and return strict JSON scores.",
      prompt: reviewerPrompt(input, doc),
    });
    stageUsages.push(reviewCall.stageUsage);
    const score = Number(reviewCall.json.score);
    if (!Number.isFinite(score)) throw new Error("Reviewer returned no numeric score.");
    return { ...reviewCall.json, score: Math.max(0, Math.min(100, Math.round(score))) };
  }

  let reviewer = prd.reviewer || null;
  let revision = { attempted: false, succeeded: false, targetScore: QUALITY_TARGET_SCORE, initialScore: null, finalScore: null, gapsFixed: 0 };
  try {
    reviewer = await review("reviewer", prd);
    revision.initialScore = reviewer.score;
    revision.finalScore = reviewer.score;

    // Quality loop: up to 2 revisions. A revision is merged over the
    // current best draft (never losing a phase), re-scored, and only
    // kept if it improves the score. If re-scoring fails, the revision
    // is kept with the previous score, honestly marked. Failure reasons
    // are logged server-side (stage + reason only, no user content) and
    // failed-stage usage is still counted in cost metadata.
    let bestPrd = prd;
    let bestReview = reviewer;
    for (let attempt = 1; attempt <= 2 && shouldRevise(bestReview.score); attempt++) {
      revision.attempted = true;
      revision.attempts = attempt;
      revision.gapsFixed = (bestReview.gaps || []).length;
      const suffix = attempt === 1 ? "" : "-2";
      let revised;
      try {
        emit(`writer-revision${suffix}`, `Quality loop: draft scored ${bestReview.score}/100 — Writer revising against Reviewer gaps`, { score: bestReview.score, attempt });
        const revisedCall = await callStage(cfg, {
          stage: `writer-revision${suffix}`, tier: "strong",
          system: "You revise structured PRDs as strict JSON, fixing every reviewer gap.",
          prompt: revisionPrompt(input, discovery.json, bestPrd, bestReview),
        });
        stageUsages.push(revisedCall.stageUsage);
        revised = mergePrd(input, bestPrd, revisedCall.json);
        if (!revised) throw Object.assign(new Error("Revision returned an incomplete PRD structure."), { reason: "incomplete_structure" });
      } catch (e) {
        if (e.stageUsage) stageUsages.push(e.stageUsage);
        console.warn(`[prdforge] revision ${attempt} failed reason=${e.reason || (e.isJsonParseError ? "json_parse" : "unknown")} stage=writer-revision${suffix}:`, String(e.message || e).slice(0, 200));
        revision.failureReason = e.reason || (e.isJsonParseError ? "json_parse" : "unknown");
        break;
      }
      let finalReview;
      try {
        finalReview = await review(`reviewer-final${suffix}`, revised);
      } catch (e) {
        if (e.stageUsage) stageUsages.push(e.stageUsage);
        console.warn(`[prdforge] re-score ${attempt} failed reason=${e.reason || (e.isJsonParseError ? "json_parse" : "unknown")}; keeping revision with previous score.`);
        bestPrd = revised;
        revision.succeeded = true;
        revision.rescoreFailed = true;
        revision.finalScore = bestReview.score;
        break;
      }
      if (finalReview.score > bestReview.score) {
        bestPrd = revised;
        bestReview = finalReview;
        revision.succeeded = true;
        revision.finalScore = finalReview.score;
      } else {
        // No improvement: keep the better draft and stop spending.
        console.info(`[prdforge] revision ${attempt} did not improve score (${bestReview.score} -> ${finalReview.score}); keeping best draft.`);
        revision.finalScore = bestReview.score;
        break;
      }
    }
    prd = bestPrd;
    reviewer = bestReview;
  } catch (e) {
    // Reviewer is a quality gate, not a hard dependency: keep the PRD,
    // label the missing review honestly instead of failing the generation.
    console.warn("[prdforge] reviewer stage failed:", String(e.message || e).slice(0, 200));
    reviewer = reviewer || { score: 0, strengths: [], gaps: ["Reviewer stage failed — score unavailable, review manually."] };
    revision.finalScore = reviewer.score;
  }

  emit("done", "PRD ready", { score: reviewer.score });
  const meta = buildMeta({ provider: cfg.provider, demo: false, stageUsages, revision });
  // Server log: tokens/cost/routing only — no keys, no user content.
  console.info("[prdforge] generation", JSON.stringify({ mode: input.mode, ...meta }));

  return { ...prd, mode: input.mode, reviewer, demo: false, meta };
}
