// AI provider abstraction — hybrid model routing (Mehreen's decision, 26 Dec 2026).
// Provider: Claude via the Anthropic API (ANTHROPIC_API_KEY).
// Routing: Claude Haiku (cheap) = Discovery + notes extraction;
// Claude Sonnet (strong) = Writer + Reviewer (quality where it matters).
// Quality loop: if the strict Reviewer scores the first draft below 90,
// a TARGETED PATCH revision fixes only the flagged rows/sections (the
// old full-document rewrite was slow, expensive — $0.42 / ~4 min in the
// 26 Dec 2026 Claude retest — and often discarded for no improvement),
// then the Reviewer re-scores the full PRD. Full rewrite is only a
// cost-budgeted fallback when no patch applies. Max TWO patch attempts,
// stopping when a revision does not improve the score; the best-scoring
// version is returned and every rejection reason is logged + in meta.
// Model names come from env vars, so they can change without a code change.
// Keys only from env, never logged. No key set = mock/demo mode, no cost.
// Extension point: callStage() dispatches on cfg.provider — an OpenAI or
// Azure OpenAI provider can be added there later without touching stages.

import { buildDecisionPack } from "./decision.js";
import { buildGuidancePack, GUIDANCE_PROMPT } from "./guidance.js";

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

// Typical total-cost target per generation. The patch loop checks the
// running estimated cost before a second attempt or a full-rewrite
// fallback, so a bad run cannot quietly cost $0.42 again.
export const GENERATION_COST_TARGET_USD = (() => {
  const v = Number(process.env.GENERATION_COST_TARGET_USD);
  return Number.isFinite(v) && v > 0 ? v : 0.25;
})();

const SUMMARY_FIELDS = ["problem", "solution", "primaryMetric", "timeline", "decisionNeeded"];

export function normaliseSummary(summary) {
  if (!summary || typeof summary !== "object") return null;
  const out = {};
  for (const f of SUMMARY_FIELDS) {
    const v = String(summary[f] ?? "").trim();
    if (v) out[f] = v.slice(0, 900);
  }
  const risks = Array.isArray(summary.topRisks)
    ? summary.topRisks.map((x) => String(x).trim()).filter(Boolean).slice(0, 4)
    : String(summary.topRisks ?? "").trim()
      ? [String(summary.topRisks).trim().slice(0, 500)]
      : [];
  if (risks.length) out.topRisks = risks;
  return Object.keys(out).length ? out : null;
}

function firstTextMatching(texts, patterns) {
  for (const pattern of patterns) {
    const hit = texts.find((t) => pattern.test(t));
    if (hit) return hit.length > 700 ? `${hit.slice(0, 697)}…` : hit;
  }
  return "";
}

// Half-page executive summary at the top of every PRD. The Writer is
// asked for one; this deterministic fallback fills any missing field
// from the document itself so the summary is never absent, and never
// invents numbers the document does not contain.
export function buildExecutiveSummary(input, prd) {
  const provided = normaliseSummary(prd?.summary) || {};
  const rowTexts = [];
  const sectionTexts = [];
  for (const p of prd?.phases || []) {
    for (const r of p.rows || []) rowTexts.push(`${p.phase} / ${r.topic}: ${r.response}`);
  }
  for (const s of prd?.sections || []) sectionTexts.push(`${s.heading}: ${s.body}`);
  const all = [...rowTexts, ...sectionTexts];
  const pick = (patterns, fallback) => firstTextMatching(all, patterns) || fallback;
  const product = String(input?.idea || prd?.title || "This product").trim();
  const audience = String(input?.audience || "target users").trim();
  return {
    problem: provided.problem || pick([/user problem/i, /pain/i], `${audience} have the problem described in this PRD; validate severity and frequency in discovery.`),
    solution: provided.solution || pick([/product features/i, /^Design \//i, /^Solution:/i], `${product} — see the feature/spec sections for the proposed solution and scope.`),
    primaryMetric: provided.primaryMetric || pick([/success metrics/i, /north star/i, /primary metric/i, /goals and metrics/i], "Primary metric, random/status-quo baseline and target: see Success metrics — confirm the baseline before build."),
    timeline: provided.timeline || pick([/rollout/i, /schedule|timeline|weeks? \d/i], "Timeline: see Rollout strategy — confirm dependencies, staffing and pilot duration before committing dates."),
    topRisks: provided.topRisks?.length
      ? provided.topRisks
      : [pick([/failure scenarios/i, /^Risks:/i, /privacy|gdpr/i], "Top risks: output quality, privacy/compliance and adoption — see Failure scenarios / Risks.")],
    decisionNeeded: provided.decisionNeeded || "Decision needed: approve scope and pilot, or name what evidence is missing before build starts.",
  };
}

// Open issues = reviewer gaps still standing at the end. Surfaced as a
// prominent banner (not small grey text) whenever a revision failed or
// gaps remain, so users never mistake an unrevised draft for a clean one.
export function deriveOpenIssues(reviewer, revision) {
  const gaps = (reviewer?.gaps || []).map((g) => String(g).trim()).filter(Boolean);
  if (!gaps.length) return [];
  const revisionFailed = Boolean(revision?.attempted && !revision?.succeeded);
  // Score null = reviewer unavailable: its gap is an open issue by definition.
  if (reviewer?.score == null || revisionFailed || reviewer.score < QUALITY_TARGET_SCORE || gaps.length) return gaps;
  return [];
}

// Honest placeholder when the Reviewer cannot score even after its
// retry. Score is null — NEVER 0, which users read as "terrible PRD"
// rather than "not reviewed" (live B2B retest, 26 Dec 2026).
export function unavailableReviewer(reason) {
  return {
    score: null,
    scoreUnavailable: true,
    strengths: [],
    gaps: ["Score unavailable — review manually. The Reviewer stage failed" +
      (reason ? ` (${reason})` : "") +
      ", so this PRD has not been quality-scored. Check metrics, schedule, failure scenarios and contradictions yourself before building."],
  };
}

export function normaliseReviewer(json) {
  const raw = json?.score;
  // Guard the Number("") === 0 / Number(null) === 0 trap: a missing or
  // non-numeric score must be invalid (trigger retry / unavailable),
  // never a real 0/100.
  if (raw == null || typeof raw === "boolean") return null;
  if (typeof raw === "string" && !/\d/.test(raw)) return null;
  const score = typeof raw === "string" ? Number((raw.match(/-?\d+(?:\.\d+)?/) || [])[0]) : Number(raw);
  if (!Number.isFinite(score)) return null;
  const list = (v, max, cap) => (Array.isArray(v) ? v : v ? [v] : [])
    .map((x) => String(x).trim()).filter(Boolean).slice(0, max)
    .map((x) => (x.length > cap ? `${x.slice(0, cap - 1)}…` : x));
  return {
    score: Math.max(0, Math.min(100, Math.round(score))),
    strengths: list(json.strengths, 4, 300),
    gaps: list(json.gaps, 6, 600),
  };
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
      "Functional requirements": "NFR checklist [Confirm numeric targets with owners]: p95 latency, availability SLO, load/rate limits, RTO/RPO + rollback, auth/encryption/audit log, WCAG 2.2 AA, observability (logs/metrics/traces/alerts), cost-per-task ceiling, browser support, support SLA. P0 F1 guided intake/generation, F2 reviewer/open issues, F3 downloads, usage limit. AC-1: Given valid input, When user generates, Then result with evidence/assumption labels returns within 150 seconds or friendly error. AC-2: Given score below 90, When revision ends, Then open issues are shown in 100% of results. Should: saved history/templates. Could: integrations/team workspace.",
      "Risks": "Privacy/GDPR (EU users): lawful basis, data minimisation, retention limit, processor/DPA terms, no secrets or personal data in inputs. EU AI Act checklist (DPO/legal to confirm, no compliance claim): provider vs deployer role, prohibited-practice and Annex III high-risk screen, AI-interaction transparency, human override, logging. Handover is copy/download into Notion/Confluence/Jira — no direct API integration claimed. Output quality varies (hallucination) — mitigate with reviewer scoring, evidence/assumption labels and evaluation set. Cost per generation — mitigate with free limit and cheaper model for simple stages. Adoption — mitigate with private beta and feedback loop.",
      "Out of scope": "No new foundation model training, no mobile app in v1, no team collaboration in v1, no regulated advice.",
    };
    return {
      mode,
      title: product,
      summary: {
        problem: `${who} lose time and make errors doing this work manually in ${sector}; current tools are generic.`,
        solution: `${product}: guided intake, generated result, edit and download, with reviewer scoring and evidence labels.`,
        primaryMetric: "North star: weekly active users completing the core task (7-day window, deduplicated), compared with the status-quo/random baseline stated in Goals and metrics; target must beat that baseline by a named margin [Proposed target].",
        timeline: "Discovery and baseline measurement first, then MVP build, evaluation gate, private beta; confirm dates and staffing in the rollout plan.",
        topRisks: ["Hallucinated output — reviewer gate and assumption labels", "Privacy/GDPR — minimisation, retention, no secrets in inputs", "Adoption — private beta feedback before public launch"],
        decisionNeeded: "Approve MVP scope and beta cohort, or name the missing evidence needed before build.",
      },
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
      ["Target workflow", "Product features", "What is the ideal workflow and feature set?", "P0 F1 guided intake + generation; F2 reviewer/open issues; F3 downloads. AC-1: Given valid idea/notes, When user generates, Then a structured PRD with evidence/assumption labels is returned within 150 seconds or a friendly error is shown. AC-2: Given reviewer score below 90, When patch revision finishes, Then remaining gaps are listed as open issues in 100% of results."],
      ["AI interaction", "Inputs / outputs", "What goes in, what comes out?", "Input: idea, audience, industry, notes. Output: 4D table, six essentials checklist, reviewer score."],
      ["Master prompt", "Initial master prompt", "What is the core prompt design?", "Role + template rules + 'mark assumptions, invent no metrics' + structured JSON output per phase."],
    ],
    Develop: [
      ["Model", "AI requirements", "Model, RAG, latency, cost?", "Claude API with hybrid routing (Haiku for discovery/extraction, Sonnet for writing/review); structured output validated before rendering; target draft under 90 seconds; log tokens/cost/latency/errors per generation. GDPR for EU users: lawful basis, minimisation, retention, DPA/subprocessors, data-residency check, DPIA trigger assessed; never paste secrets/personal data."],
      ["Evaluation", "Evaluation set", "How is quality tested?", "Golden set of representative ideas scored for completeness, faithfulness, hallucination rate and format validity (precision/recall/F1 for any classification, recall@k vs random k/N baseline for ranking); safety/PII/injection failure rates gated separately; LLM-judge validated against human labels; numeric release gate + regression-test prompt/model changes; live drift/override monitoring."],
      ["Non-functional requirements", "Non-functional requirements (NFRs)", "Performance, reliability, security, accessibility, observability?", "NFR checklist [Confirm numeric target + owner each]: p95 latency budget, availability SLO, peak load/rate limits, RTO/RPO + rollback, auth/encryption/audit log, WCAG 2.2 AA, languages/time zones, logs/metrics/traces/alerts (no secrets/personal data in logs), cost-per-task ceiling, browser support, support SLA."],
      ["Failure handling", "Failure scenarios", "What can go wrong and what happens?", "Hallucinated metrics -> assumption labels + reviewer. Provider timeout -> saved stages + resume. Abuse -> free limit. Confidential input -> privacy warning, deletion."],
    ],
    Deploy: [
      ["Launch", "Rollout strategy", "How does it reach users?", "Schedule with dependencies: weeks 1-2 discovery + labelling setup (200 items x 5 min / 2 labellers = ~2 days each, after data access), weeks 3-6 build, week 7 evaluation + release tests, weeks 8-9 private beta with 5 trusted PMs; fix top issues, then public link, then login + payment. Every failure mitigation below uses only features in the Design feature list — no orphan references."],
      ["Metrics", "Success metrics", "Leading and lagging metrics, OKRs?", "North star: PRDs exported/week (deduplicated users, fixed 7-day window). Leading: activation, first export. Lagging: paying users, retention. Each primary metric shows status-quo/random baseline and anti-gaming definition; target beats baseline by named margin [Proposed target]. OKR: reach 10 paying users."],
      ["Legal / GTM", "Legal and feedback loops", "Legal checks and improvement loop?", "GDPR: lawful basis, minimisation, retention/deletion, rights/erasure, DPA/subprocessors incl. model provider, residency, DPIA trigger. EU AI Act checklist (DPO/legal confirm, no compliance claim): provider vs deployer, prohibited-practice + Annex III high-risk screen, tell users they interact with AI, human override, logging. Terms/Impressum/German tax check before charging. Handover: copy/download to Notion/Confluence/Jira (no direct API integration). Weekly feedback review."],
    ],
  };

  return {
    mode,
    title: product,
    summary: {
      problem: `${who} struggle with slow, inconsistent manual work in ${sector}; quality gaps are found late.`,
      solution: `${product}: multi-agent generator (Discover → Design → Develop → Deploy → Reviewer) producing a downloadable, reviewer-scored PRD.`,
      primaryMetric: "North star: PRDs exported/week (deduplicated users, fixed 7-day window) vs the status-quo/random baseline in Success metrics; target beats baseline by a named margin [Proposed target].",
      timeline: "Weeks 1–2 discovery + labelling setup, weeks 3–6 build, week 7 evaluation/release tests, weeks 8–9 private beta with 5 PMs (see Rollout for dependencies).",
      topRisks: ["Hallucinated metrics — assumption labels + reviewer gate", "Provider timeout/abuse — saved stages, free limit, daily cap", "Confidential input — privacy warning, no storage after response"],
      decisionNeeded: "Approve beta scope and the 5-PM cohort, or name missing evidence before public launch.",
    },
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
  r = r.replace(/([{,\s])([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":');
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
// per call and includes any thinking tokens). Patch revision is small by
// design: a few replacement rows, not a whole document. The full-rewrite
// fallback cap was cut 32k -> 16k after the $0.42 / 4-minute retest run.
const MAX_TOKENS = {
  discovery: 3000,
  writer: 18000,
  "writer-retry": 24000,
  "writer-classic-fallback": 12000,
  "discovery-retry": 3000,
  // Reviewer cap raised 4k -> 6k (26 Dec 2026 live failure): the cap
  // includes thinking tokens, and 4k left too little room for the JSON
  // after reasoning over a full PRD. Output itself is kept concise by
  // the prompt (max 3 strengths, max 6 short gaps).
  reviewer: 6000,
  "reviewer-retry": 6000,
  "writer-patch": 6000,
  "writer-patch-2": 6000,
  "writer-revision": 16000,
  "writer-revision-2": 16000,
  "reviewer-final": 6000,
  "reviewer-final-retry": 6000,
  "reviewer-final-2": 6000,
  "reviewer-final-2-retry": 6000,
};

// One model call for one stage. Returns parsed JSON + usage for that stage.
// On a JSON parse failure, retries the stage ONCE with a stricter
// valid-JSON-only instruction; usage from both attempts is counted.
async function callStage(cfg, args) {
  try {
    return await callStageOnce(cfg, args);
  } catch (e) {
    const retryable = e.isJsonParseError || e.reason === "max_tokens_truncation";
    if (!retryable) throw e;
    console.warn(`[prdforge] ${e.reason || "json_parse"} at stage ${args.stage}; retrying once shorter.`);
    const retryStage = MAX_TOKENS[`${args.stage}-retry`] ? `${args.stage}-retry` : args.stage;
    const retry = await callStageOnce(cfg, {
      ...args,
      stage: retryStage,
      prompt: (args.retryPrompt || args.prompt) +
        "\n\nRETRY SHORTER: Previous reply was unreadable or truncated. Reply ONE valid JSON object only, no fences/prose. Keep every string concise (max 90 words), max 3 rows per phase / short sections, escape quotes, no literal line breaks in strings. Completeness of JSON structure beats detail.",
    });
    if (e.stageUsage) retry.stageUsage = mergeUsage(e.stageUsage, retry.stageUsage);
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
    `Requested length: ${input.length === "short" ? "SHORT first-draft version" : "standard full version"}.`,
    input.template ? `Company template supplied by user (follow its headings, order and naming where compatible with required PRD structure; do not copy placeholder/example text as facts):\n${String(input.template).slice(0, 12000)}` : "No company template supplied.",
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
      ? `Classic PRD with exactly these section headings: ${CLASSIC_FACTORS.join(", ")}. Return JSON: {"title": string, "summary": {"problem": string, "solution": string, "primaryMetric": string, "timeline": string, "topRisks": [string], "decisionNeeded": string}, "sections": [{"heading": string, "body": string}]}`
      : `AI PRD using the 4D method. Phases Discover, Design, Develop, Deploy, each with ${input.length === "short" ? "2-3 concise rows" : "3-4 rows"}. Must explicitly cover six essentials: ${AI_ESSENTIALS.join(", ")}. Return JSON: {"title": string, "summary": {"problem": string, "solution": string, "primaryMetric": string, "timeline": string, "topRisks": [string], "decisionNeeded": string}, "phases": [{"phase": string, "rows": [{"theme": string, "topic": string, "question": string, "response": string}]}], "essentials": [{"name": string, "covered": boolean}]}`;
  return [
    "You are the Writer agent of PRDForge AI, a multi-agent product (Discover -> Design -> Develop -> Deploy -> Reviewer score).",
    "Executive summary (mandatory, half a page max, shown first): problem in 1-2 sentences; solution in 1-2 sentences; primaryMetric naming the metric definition, its random/status-quo baseline value and the proposed target; timeline with phases and dependencies in 1-2 sentences; topRisks as 3 short strings; decisionNeeded naming the decision, owner role and by when. The summary must match the document body exactly — no metric, date or feature may appear in the summary that is not in the body.",
    "Think like an AI Product Manager, not just someone prompting a model. Be specific and practical; generic filler is a failure.",
    "Ground everything in the discovery brief and user input. Mark missing facts as [Assumption]. Invent no statistics, market numbers, budgets or baselines; figures from the user input must be quoted as reported and unverified.",
    "Quality bar (top-1% AI PM): decision-grade specifics, not principles alone.",
    "- Metrics: label leading vs lagging; METRIC SANITY (mandatory): every primary metric needs an anti-gaming definition — exact numerator, denominator/population, fixed evaluation time window, deduplication rule — plus the RANDOM and STATUS-QUO baseline value computed explicitly, and a target that beats that baseline by a named, meaningful margin. Example of failure: 'churned account caught if in weekly top-10 of 60 at any time in 90 days' — random weekly picks already score ~90%, so a 70% target is meaningless; instead fix one evaluation window, cap k, and compare against random k/N recall. Any ranking/top-k/recall metric must state k, N, window and random-baseline recall. Define scoring weights/terms (e.g. what counts as churn, in what window) or mark them [Assumption to define in discovery].",
    "- Business case (Discover / strategic-fit rows, and capability coverage): revenue or value at risk today (labelled [Assumption] with how to validate if no data — never invented), competitors and alternatives including generic ChatGPT/Claude, specialist tools and the status quo/manual process, and an explicit build-vs-buy reason: why this product wins over prompting a general chatbot.",
    "- Metrics detail: label leading vs lagging; EVERY key metric needs definition, baseline (or 'baseline to measure in discovery' with the stage/date by which it is measured), a PROVISIONAL NUMERIC target clearly marked [Proposed target], a numeric go/no-go gate, timeframe, and owner. No metric may end at 'to be agreed' without a proposed number. Define every vague term (e.g. 'top of queue' = top N or top X%). State what improvement would justify building/continuing and what result would stop it.",
    "- Failure scenarios: for each, give detection signal with a numeric alert threshold where possible, mitigation/fallback, and owner. Cover model, human, system and privacy failures, including OMISSION failures (what the AI misses, drops or fails to flag) and how omission is detected and measured, wherever relevant.",
    "- AI requirements: GDPR/privacy where EU users or personal data are involved — lawful basis, data minimisation, retention/deletion, processor/DPA and subprocessors, data residency, DPIA trigger, user warning not to paste secrets/personal data (if clearly non-EU, state the local equivalent check). Model approach and why, data needed and its limits, evaluation set design (size, composition, labelling) with a numeric release gate, guardrails/human control, a numeric p95 latency budget in seconds, and a numeric cost-per-task ceiling in USD. Numbers are proposals to validate, marked as such — never presented as measured facts.",
    GUIDANCE_PROMPT,
    "- Buildability: acceptance criteria in Given/When/Then form for every P0 feature; numeric decision thresholds wherever the product suggests, ranks, routes or blocks an action (what score/confidence triggers each path, and what happens below it); integration points named.",
    "- Rollout: stages with numeric entry/exit gates, pilot sample size AND duration per stage, rollback trigger with threshold and owner, and the decision date/owner for go-live.",
    "- Schedule realism (mandatory): a phased timeline (discovery, data/labelling, build, evaluation, release tests, pilot) where durations fit the work — state dependencies (what must finish before what starts), assumed team/staffing, and throughput maths for any labelling/review volume (items x minutes each / people = days). Never compress discovery + build + hundreds of labelled items + all release tests into an impossible window; if scope does not fit, cut scope or extend the timeline and say which.",
    "- Traceability + evidence (mandatory): use stable IDs in the text — P1/P2 for user problems, F1/F2 for P0/P1 features, M1 for primary metric, AC-1/AC-2 for acceptance criteria. Every P0 feature must name the problem ID it solves, the metric ID it moves, and its AC ID. Label facts from user input [Evidence: user input] and everything else [Assumption: validation method + owner] or [Proposed target]; never blend them.",
    "- Internal consistency (mandatory): define one in-scope feature list (P0/P1 with names) and reference ONLY those features in failure scenarios, metrics, acceptance criteria and rollout. Every mitigation, alert, dashboard, section or workflow named anywhere must exist in that feature list or be added to it explicitly with priority and owner. No orphan references (e.g. a failure fallback relying on an 'urgent section' that is never specified as a feature). Cross-check before finishing: features = failure mitigations = metrics instrumentation = acceptance criteria.",
    "Include leading and lagging metrics, failure scenarios with mitigations, evaluation approach, and rollout strategy where the structure asks for them.",
    input.length === "short"
      ? "SHORT VERSION (Malay review): first-draft length only. 2-3 rows per phase, each response max ~70 words, whole document max ~900 words plus summary. Keep metric sanity, human control, failure handling and rollout gate, but compress schedule detail: no 36-week heavy plan unless user evidence requires it; give phased ranges and dependencies briefly."
      : "Length discipline: 3-4 rows per phase, each response at most ~150 words, whole document at most ~2,200 words plus the half-page summary. Dense specifics beat long prose; an over-long document risks truncation, costs more, reads worse on phones and scores worse.",
    input.template ? "COMPANY TEMPLATE: follow the supplied template headings/order/naming as closely as the required JSON structure allows; map template sections into phases/sections and name template headings in topic/heading fields where possible. Missing template facts stay [Assumption]." : "No company template: use the standard PRDForge structure.",
    structure,
    "Return ONLY valid JSON, no markdown fences.",
    `Discovery brief (from cheap-model extraction):\n${JSON.stringify(brief)}`,
    inputBlock(input),
  ].join("\n\n");
}

// Compact document for the Reviewer: title + summary + topic/response
// (or heading/body) only. The full PRD JSON also carries themes,
// questions, essentials and reviewer fields — sending all of it made
// the reviewer prompt ~60k chars and, with a 4k output cap that
// includes thinking tokens, truncation/parse failure likely (live
// B2B retest 26 Dec 2026: reviewer failed, score showed 0/100).
// Nothing substantive is dropped: every response/body is included in
// full, so schedule/contradiction/metric checks still see everything.
export function reviewerDocument(input, prd) {
  if (input.mode === "classic") {
    return {
      title: prd?.title || "",
      summary: prd?.summary || null,
      sections: (prd?.sections || []).map((s) => ({ heading: s.heading, body: s.body })),
    };
  }
  return {
    title: prd?.title || "",
    summary: prd?.summary || null,
    phases: (prd?.phases || []).map((p) => ({
      phase: p.phase,
      rows: (p.rows || []).map((r) => ({ topic: r.topic, response: r.response })),
    })),
  };
}

const REVIEWER_OUTPUT_RULE =
  'Return ONLY JSON: {"score": number 0-100, "strengths": [string], "gaps": [string]}. ' +
  "Be concise so the reply cannot truncate: max 3 strengths, each max 12 words; max 6 gaps, " +
  "prioritised, each ONE concrete fixable instruction of max 35 words starting with the exact " +
  "location — Phase/Topic using the document own phase and topic names (Classic: section heading) — " +
  "because a targeted patch revision will rewrite only those named rows/sections. " +
  "No prose outside the JSON.";

// Retry prompt: same checks, a fraction of the words. Used once when
// the full reviewer call fails (truncation, API error, bad JSON, or
// no numeric score).
export function compactReviewerPrompt(input, prd) {
  const structure = input.mode === "classic"
    ? `all seven factors present/substantive: ${CLASSIC_FACTORS.join(", ")}`
    : `all four phases and six essentials present/substantive: ${AI_ESSENTIALS.join(", ")}`;
  return [
    "You are the Reviewer agent of PRDForge AI. Score this PRD honestly like a senior AI PM. A previous review attempt failed, so keep reasoning brief and output short.",
    `Check: ${structure}.`,
    "Caps: primary metric at/below random or status-quo baseline, or gameable definition (rolling window, undefined denominator/terms) = max 78, show baseline maths in the gap. Impossible schedule (work does not fit timeline/dependencies/staffing maths) = max 82. Orphan reference, contradiction, missing problem->feature->metric traceability, or evidence/assumptions blended = max 85. No numeric targets/gates = max 85. Invented statistics as fact = max 70. 90+ only if all present: business case (value at risk, competitors incl. generic ChatGPT/Claude/status quo, build-vs-buy), GDPR + EU AI Act checklist if EU/personal data (roles, lawful basis, DPA, DPIA; provider/deployer, prohibited/high-risk screen, transparency, human oversight), explicit NFR checklist (p95, SLO, load, recovery, security, accessibility, observability, cost), eval metrics by task type with release gate, copy/download integration handover without false API claims, metric baselines + anti-gaming definitions, numeric target/gate/timeframe/owner per key metric, failure detection+mitigation+owner incl. omission, eval gate, guardrails, numeric p95 latency + cost ceiling, Given/When/Then for P0, decision thresholds, rollout gates with pilot size/duration/rollback, feasible schedule, zero orphans, summary consistent with body. If all present, award 90+.",
    REVIEWER_OUTPUT_RULE,
    `PRD (complete responses):\n${JSON.stringify(reviewerDocument(input, prd)).slice(0, 60000)}`,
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
    "Strict rubric — deduct for each missing item: evidence vs assumptions clearly separated with validation/owner; traceability from user problem to feature to success metric to acceptance criterion; business case (value/revenue at risk labelled as assumption if unvalidated, competitors/alternatives incl. generic ChatGPT/Claude and status quo, build-vs-buy reason); GDPR + EU AI Act for EU/personal-data/AI-decision products (controller/processor, lawful basis, minimisation, retention, DPA/subprocessors, residency, DPIA trigger; provider/deployer role, prohibited-practice and Annex III high-risk screen, AI transparency, human oversight — checklist for legal, never a compliance claim); explicit NFR checklist (p95 latency, availability SLO, load, RTO/RPO, security, WCAG, observability, cost ceiling, support SLA) with proposed targets/owners; eval metrics matched to task type (precision/recall/F1, recall@k vs random baseline, faithfulness/hallucination, safety failure rates) with golden set, judge-vs-human agreement and numeric release gate; integration handover as copy/download (Notion/Confluence/Jira) with no invented API integration; metric random/status-quo baselines with anti-gaming definitions; provisional numeric targets/gates/timeframes/owners for every key metric; defined vague terms; failure detection signal + mitigation + owner per scenario including omission failures; AI evaluation gate, guardrails, numeric p95 latency budget, numeric cost-per-task ceiling; Given/When/Then acceptance criteria for P0 features; numeric decision thresholds; rollout stage gates with pilot sample size, duration and rollback trigger; feasible schedule with dependencies and staffing/throughput maths; zero orphan references or contradictions between features, failure scenarios, metrics and acceptance criteria. A PRD with no numeric targets or gates cannot score above 85. Invented statistics presented as fact cap the score at 70. A score of 90+ requires all of the above present and specific; do not award 90+ for coverage alone. Equally, when all rubric items ARE present with numeric targets, gates, thresholds, owners and acceptance criteria, award 90+ — remaining nice-to-haves belong in gaps without blocking 90. Calibrate: 80s = strong draft with a few missing specifics; 90+ = decision-ready.",
    REVIEWER_OUTPUT_RULE + " Also check the executive summary matches the body on metric, baseline, timeline and risks; a summary/body contradiction is a gap located at the body row that must change.",
    `PRD to review (complete responses — score only what is actually missing, never assume a section is absent without checking the full text):\n${JSON.stringify(reviewerDocument(input, prd)).slice(0, 60000)}`,
  ].join("\n\n");
}

// Stage 4 (strong, only when first score < 90): Writer revision pass.
// Fixes every reviewer gap explicitly; returns the FULL revised PRD in the
// same JSON structure as the Writer stage.
function revisionPrompt(input, brief, prd, reviewer) {
  const structure =
    input.mode === "classic"
      ? `Classic PRD with exactly these section headings: ${CLASSIC_FACTORS.join(", ")}. Return JSON: {"title": string, "summary": {"problem": string, "solution": string, "primaryMetric": string, "timeline": string, "topRisks": [string], "decisionNeeded": string}, "sections": [{"heading": string, "body": string}]}`
      : `AI PRD using the 4D method. Phases Discover, Design, Develop, Deploy, each with ${input.length === "short" ? "2-3 concise rows" : "3-4 rows"}. Must explicitly cover six essentials: ${AI_ESSENTIALS.join(", ")}. Return JSON: {"title": string, "summary": {"problem": string, "solution": string, "primaryMetric": string, "timeline": string, "topRisks": [string], "decisionNeeded": string}, "phases": [{"phase": string, "rows": [{"theme": string, "topic": string, "question": string, "response": string}]}], "essentials": [{"name": string, "covered": boolean}]}`;
  const gaps = (reviewer.gaps || []).map((g, i) => `${i + 1}. ${g}`).join("\n");
  return [
    "You are the Writer agent of PRDForge AI running a REVISION pass. A strict Reviewer scored the draft below " +
      `${reviewer.score}/100. Rewrite the FULL PRD fixing EVERY numbered gap explicitly — do not just append notes.`,
    "Keep everything that already works; strengthen weak sections in place. Keep total length close to the draft (each response at most ~150 words, whole document at most ~2,200 words plus summary) — fix gaps by sharpening, not by expanding every section. Ground in the brief/input; mark missing facts [Assumption]; proposed numbers must be labelled [Proposed target] / [Proposed gate], never presented as measured facts; invent no statistics.",
    "Non-negotiables for a 90+ score: metric sanity — every primary metric redefined anti-gaming style (numerator, denominator, fixed window, deduplication) with random/status-quo baseline computed and target beating it by a named margin (fix any metric random selection would already pass); business case with value at risk, competitors incl. generic ChatGPT/Claude/status quo, build-vs-buy; GDPR/privacy for EU/personal data; provisional numeric target + gate + timeframe + owner for every key metric; failure detection signal + mitigation + owner including omission failures; numeric p95 latency budget and cost-per-task ceiling; evaluation set size/composition with numeric release gate; Given/When/Then acceptance criteria for P0 features; numeric decision thresholds; rollout gates with pilot sample size, duration, rollback trigger and owner; REALISTIC schedule — re-plan any impossible timeline with dependency order, staffing and labelling/review throughput maths, cutting scope or extending duration explicitly; CONSISTENCY — remove or properly specify every orphan reference so failure mitigations, metrics and acceptance criteria only use features in the in-scope feature list, and resolve any contradictions on scope, thresholds, owners or dates.",
    structure,
    "Return ONLY valid JSON, no markdown fences.",
    `Reviewer gaps to fix (all of them):\n${gaps || "Raise specificity: numeric targets, thresholds, gates, owners throughout."}`,
    `Discovery brief:\n${JSON.stringify(brief)}`,
    `Draft PRD to revise (complete document):\n${JSON.stringify(prd).slice(0, 60000)}`,
    inputBlock(input),
  ].join("\n\n");
}

// ---- Targeted patch revision (26 Dec 2026, Claude retest 85/100) ----
// The Reviewer correctly found schedule/orphan/statistics issues in a
// draft scored 81, but the full-document rewrite was discarded
// ("Revision attempted, original draft kept") after ~4 min / $0.42.
// Patch revision sends only the flagged rows/sections + gaps and asks
// for replacement text for those rows only: far fewer output tokens,
// far less chance to introduce new errors elsewhere, and each patch is
// validated before it is merged. Full rewrite remains only as a
// cost-budgeted fallback when no patch applies.

function normKey(x) {
  return String(x ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Keyword -> topic/heading fragments, so gaps that do not name a row
// still land on the rows a senior PM would edit.
const GAP_TOPIC_HINTS = [
  [/schedule|timeline|dependenc|labell|staffing|throughput|weeks?\b/i, ["rollout", "launch", "schedule"]],
  [/metric|baseline|target|statistic|sample|power|recall|precision|denominator|random/i, ["success metrics", "evaluation", "goals and metrics"]],
  [/orphan|contradict|feature list|not in.*feature|undefined feature/i, ["product features", "failure scenarios", "functional requirements", "solution"]],
  [/failure|fallback|omission|alert/i, ["failure scenarios", "risks"]],
  [/gdpr|privacy|retention|dpa|residency|dpia/i, ["ai requirements", "legal", "risks"]],
  [/business case|competitor|revenue|build.vs.buy|value at risk/i, ["market attractiveness", "business", "strategic fit"]],
  [/acceptance|given.when.then|threshold|confidence/i, ["product features", "functional requirements", "ai requirements", "evaluation"]],
  [/latency|cost.per|budget|guardrail|evaluation|eval set/i, ["ai requirements", "evaluation"]],
  [/rollout|pilot|rollback|go.live|launch gate/i, ["rollout", "launch"]],
  [/summary|executive/i, ["success metrics", "rollout", "user problems"]],
];

// Choose the rows/sections a patch may rewrite: explicit "Phase/Topic:"
// locations first, then keyword hints, then token overlap. Capped so
// the patch prompt stays small.
export function selectPatchTargets(input, prd, gaps, maxTargets = 6) {
  const gapList = (gaps || []).map(String);
  if (input.mode === "classic") {
    const sections = prd?.sections || [];
    const scored = sections.map((s) => {
      let score = 0;
      const heading = normKey(s.heading);
      for (const gap of gapList) {
        const g = normKey(gap);
        if (g.startsWith(heading) || g.includes(heading)) score += 10;
        for (const [re, hints] of GAP_TOPIC_HINTS) {
          if (re.test(gap) && hints.some((h) => heading.includes(normKey(h)))) score += 4;
        }
      }
      return { heading: s.heading, body: s.body, score };
    });
    const picked = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, maxTargets);
    const chosen = picked.length ? picked : scored.slice(0, Math.min(3, scored.length));
    return chosen.map(({ heading, body }) => ({ heading, body }));
  }
  const rows = [];
  for (const p of prd?.phases || []) {
    for (const r of p.rows || []) rows.push({ phase: p.phase, theme: r.theme, topic: r.topic, question: r.question, response: r.response });
  }
  const scored = rows.map((r) => {
    let score = 0;
    const topic = normKey(r.topic);
    const theme = normKey(r.theme);
    for (const gap of gapList) {
      const g = normKey(gap);
      // Explicit "Phase/Topic:" prefix from the Reviewer.
      if (topic && g.includes(topic)) score += g.startsWith(`${normKey(r.phase)} ${topic}`) ? 12 : 8;
      if (theme && g.includes(theme)) score += 3;
      for (const [re, hints] of GAP_TOPIC_HINTS) {
        if (re.test(gap) && hints.some((h) => topic.includes(normKey(h)) || theme.includes(normKey(h)))) score += 4;
      }
    }
    return { ...r, score };
  });
  const picked = scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, maxTargets);
  const chosen = picked.length
    ? picked
    : scored.filter((x) => AI_ESSENTIALS.some((e) => normKey(e) === normKey(x.topic))).slice(0, maxTargets);
  return chosen.map(({ score, ...row }) => row);
}

function patchPrompt(input, brief, prd, reviewer, targets) {
  const gaps = (reviewer.gaps || []).map((g, i) => `${i + 1}. ${g}`).join("\n");
  const shape =
    input.mode === "classic"
      ? '{"patches": [{"heading": string, "newBody": string, "fixesGaps": [number]}]}'
      : '{"patches": [{"phase": string, "topic": string, "newResponse": string, "fixesGaps": [number]}]} — to add a missing feature row instead, use {"phase": string, "topic": string, "theme": string, "question": string, "newResponse": string, "addRow": true, "fixesGaps": [number]}';
  return [
    `You are the Writer agent of PRDForge AI running a TARGETED PATCH revision. A strict Reviewer scored the draft ${reviewer.score}/100 and listed the gaps below. Rewrite ONLY the supplied rows/sections so every gap is fixed. Do not rewrite, summarise or repeat the rest of the document.`,
    "Each patch is the COMPLETE replacement text for that row/section (not a diff, not an appendix note), at most ~220 words, keeping everything in that row that already works. One patch per row; at most 8 patches. Use the exact phase/topic (or heading) strings supplied so patches can be applied mechanically.",
    "Fix rules: schedule gaps — re-plan with dependency order, staffing and throughput maths (items x minutes / people), cutting scope or extending duration explicitly; never start work before its dependency (e.g. no customer-data use before privacy clearance). Orphan/contradiction gaps — either add the missing feature (addRow patch in Design/Product features with priority and owner) or remove/replace the orphan reference in the patched row; patched text may only reference features named in the supplied rows. Statistics/metric gaps — redefine anti-gaming style (numerator, denominator, fixed window, deduplication), compute random/status-quo baseline, state sample size/event count and what improvement is actually detectable; if the pilot cannot prove the target, say so and change the gate to a detectable effect or a longer/larger pilot. Keep [Assumption]/[Proposed target] labels; invent no statistics.",
    `Return ONLY valid JSON, no markdown fences: ${shape}`,
    `Reviewer gaps to fix (all of them):\n${gaps || "Raise specificity: numeric targets, thresholds, gates, owners in the supplied rows."}`,
    `Rows/sections you may patch (complete current text):\n${JSON.stringify(targets)}`,
    `Document title: ${prd.title || ""}. Executive summary (must stay consistent with your patches; do not patch it directly):\n${JSON.stringify(prd.summary || {})}`,
    `Discovery brief:\n${JSON.stringify(brief)}`,
    inputBlock(input),
  ].join("\n\n");
}

// Apply patch JSON to a PRD. Returns { prd, applied, rejected } where
// rejected entries carry a machine-readable reason. prd is null when no
// patch applied (caller may then try the full-rewrite fallback).
export function applyPatches(input, prd, patchJson) {
  const patches = Array.isArray(patchJson?.patches) ? patchJson.patches.slice(0, 8) : [];
  const rejected = [];
  let applied = 0;
  if (!patches.length) return { prd: null, applied: 0, rejected: [{ reason: "no_patches_returned" }] };

  if (input.mode === "classic") {
    const sections = (prd.sections || []).map((s) => ({ ...s }));
    for (const patch of patches) {
      const heading = normKey(patch?.heading || patch?.topic || patch?.section);
      const newBody = String(patch?.newBody ?? patch?.newResponse ?? "").trim();
      if (!heading || !newBody) { rejected.push({ reason: "patch_missing_heading_or_body" }); continue; }
      if (newBody.length > 6000) { rejected.push({ reason: "patch_too_long", heading: patch.heading }); continue; }
      const idx = sections.findIndex((s) => normKey(s.heading) === heading);
      if (idx < 0) { rejected.push({ reason: "patch_target_not_found", heading: patch.heading }); continue; }
      sections[idx] = { ...sections[idx], body: newBody };
      applied++;
    }
    return applied ? { prd: { ...prd, sections }, applied, rejected } : { prd: null, applied: 0, rejected };
  }

  const phases = (prd.phases || []).map((p) => ({ ...p, rows: (p.rows || []).map((r) => ({ ...r })) }));
  for (const patch of patches) {
    const phaseName = PHASES.find((x) => normKey(x) === normKey(patch?.phase));
    const topic = normKey(patch?.topic);
    const newResponse = String(patch?.newResponse ?? patch?.newBody ?? "").trim();
    if (!phaseName || !topic || !newResponse) { rejected.push({ reason: "patch_missing_phase_topic_or_response" }); continue; }
    if (newResponse.length > 5000) { rejected.push({ reason: "patch_too_long", phase: phaseName, topic: patch.topic }); continue; }
    const phase = phases.find((p) => p.phase === phaseName);
    if (!phase) { rejected.push({ reason: "patch_phase_not_found", phase: phaseName }); continue; }
    let idx = phase.rows.findIndex((r) => normKey(r.topic) === topic);
    if (idx < 0) {
      // Unique containment match (model shortened/expanded the topic).
      const candidates = phase.rows
        .map((r, i) => ({ i, t: normKey(r.topic) }))
        .filter(({ t }) => t && (t.includes(topic) || topic.includes(t)));
      if (candidates.length === 1) idx = candidates[0].i;
      else if (candidates.length > 1) { rejected.push({ reason: "patch_target_ambiguous", phase: phaseName, topic: patch.topic }); continue; }
    }
    if (idx >= 0) {
      phase.rows[idx] = { ...phase.rows[idx], response: newResponse };
      applied++;
    } else if (patch.addRow === true && phase.rows.length < 6) {
      phase.rows.push({
        theme: String(patch.theme || "Added by revision").slice(0, 120),
        topic: String(patch.topic).slice(0, 160),
        question: String(patch.question || "What was missing and who owns it?").slice(0, 300),
        response: newResponse,
      });
      applied++;
    } else {
      rejected.push({ reason: "patch_target_not_found", phase: phaseName, topic: patch.topic });
    }
  }
  return applied ? { prd: { ...prd, phases }, applied, rejected } : { prd: null, applied: 0, rejected };
}

// Tolerant structural normalisation. Model JSON occasionally arrives with
// phases as an object, rows as strings, or a missing essentials list;
// normalise instead of discarding an otherwise good revision.
export function normalisePrd(input, prd) {
  if (!prd || typeof prd !== "object") return null;
  const out = { ...prd };
  const summary = normaliseSummary(prd.summary);
  if (summary) out.summary = summary; else delete out.summary;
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
  // Summary merges field-by-field so a revision cannot drop it.
  const summary = { ...(base.summary || {}), ...(rev.summary || {}) };
  if (input.mode === "classic") {
    const revByHeading = new Map(rev.sections.map((x) => [x.heading.toLowerCase(), x]));
    const sections = CLASSIC_FACTORS.map((h) =>
      revByHeading.get(h.toLowerCase()) ||
      base.sections.find((x) => x.heading.toLowerCase() === h.toLowerCase()) ||
      { heading: h, body: "" }
    );
    return { ...base, ...rev, summary, sections };
  }
  const revByPhase = new Map(rev.phases.map((x) => [x.phase, x]));
  const baseByPhase = new Map((base.phases || []).map((x) => [x.phase, x]));
  const phases = PHASES.map((name) => revByPhase.get(name) || baseByPhase.get(name)).filter(Boolean);
  return { ...base, ...rev, summary, phases };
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


export function fallbackBrief(input){return {product:input.idea||"Product",audience:input.audience||"target users",industry:input.industry||"",userProblems:[input.idea||"Problem to validate"],evidence:input.notes?[input.notes.slice(0,500)]:[],assumptions:["Pain frequency, baseline and willingness to pay need validation"],aiOpportunities:["Structured AI workflow with human review"],constraints:["Privacy, cost and latency limits to confirm"]};}
export function fallbackClassicPrd(input,brief){const b=brief||fallbackBrief(input);const body={"Strategic fit":`${b.product} for ${b.audience}. [Assumption: validate business case, competitors incl generic chat/status quo, build-vs-buy.]`,"User problem":(b.userProblems||[]).join("; ")||"Validate user problem.","Goals and metrics":"M1 primary metric with numerator/denominator, fixed window, deduplication, random/status-quo baseline and [Proposed target] beating baseline; leading activation, lagging retention.","Solution":"F1 guided AI workflow solving P1 and moving M1; F2 human review/open issues; F3 export.","Functional requirements":"AC-1 Given valid input, When user generates, Then structured result or friendly error within 150 seconds in 100% of attempts. AC-2 Given low confidence, When review completes, Then open issues shown.","Risks":"Hallucination, privacy/GDPR, cost, adoption; detection, mitigation and owner to confirm.","Out of scope":"No foundation-model training, regulated advice, or team collaboration in v1."};return {title:b.product,summary:{problem:body["User problem"],solution:body.Solution,primaryMetric:body["Goals and metrics"],timeline:"Discovery, build, evaluation gate, pilot; confirm dates/dependencies.",topRisks:["Hallucination","Privacy/GDPR","Adoption"],decisionNeeded:"Approve pilot or name missing evidence."},sections:CLASSIC_FACTORS.map(h=>({heading:h,body:body[h]})),fallback:true};}
export function templateHeadings(template){return String(template||"").split(/\n+/).map(x=>x.replace(/^#{1,6}\s*/,"").replace(/[:\-]\s*$/,"").trim()).filter(x=>x.length>=3&&x.length<=80&&!/^(template|example|placeholder)/i.test(x)).slice(0,12);}
function shortenText(x,max=420){const t=String(x||"");return t.length<=max?t:`${t.slice(0,max-1).replace(/\s+\S*$/,"")}…`;}
export function shortenResult(result){const out={...result,length:"short"};if(out.phases)out.phases=out.phases.map(p=>({...p,rows:p.rows.slice(0,3).map(r=>({...r,response:shortenText(r.response)}))}));if(out.sections)out.sections=out.sections.map(x=>({...x,body:shortenText(x.body,520)}));return out;}
function compactWriterPrompt(input,brief){return writerPrompt(input,brief)+"\n\nCOMPACT MODE: exactly 3 rows per phase or short classic sections, each response/body max 90 words, summary fields max 35 words. Keep IDs P1/F1/M1/AC-1 but no extra detail.";}

export async function generatePrd(input, onStage = null) {
  // Real stage reporting: onStage(event) is called as each agent stage
  // actually starts/finishes, so streamed UI progress is server truth,
  // never a timer guess. Events: {stage, label, score?}.
  const emit = (stage, label, extra = {}) => {
    try { onStage && onStage({ stage, label, ...extra }); } catch { /* progress must never break generation */ }
  };
  const cfg = providerConfig();

  if (!cfg) {
    // Mock/demo simulates the patch quality loop so UI/meta logic is
    // testable without a key: draft below 90, targeted patch, 90+.
    emit("discovery", "Discovery agent reading your idea and notes");
    emit("writer", "Writer agent drafting your PRD");
    emit("reviewer", "Reviewer agent scoring the draft");
    emit("writer-patch", "Quality loop: patching the flagged rows against Reviewer gaps", { score: input.mode === "classic" ? 82 : 84 });
    emit("reviewer-final", "Reviewer agent re-scoring the patched PRD");
    const result = mockResult(input);
    const initialScore = input.mode === "classic" ? 82 : 84;
    const stage = (stageName, tier) => ({ stage: stageName, tier, model: "mock", inputTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0, latencyMs: 0 });
    const revision = {
      attempted: true, succeeded: true, method: "patch", targetScore: QUALITY_TARGET_SCORE,
      targetReached: result.reviewer.score >= QUALITY_TARGET_SCORE,
      initialScore, finalScore: result.reviewer.score, gapsFixed: 4, attempts: 1,
      patchesApplied: 3, patchesRejected: 0, failureReason: null,
      costTargetUsd: GENERATION_COST_TARGET_USD,
    };
    const meta = buildMeta({
      provider: "mock",
      demo: true,
      stageUsages: [
        stage("discovery", "cheap"),
        stage("writer", "strong"),
        stage("reviewer", "strong"),
        stage("writer-patch", "strong"),
        stage("reviewer-final", "strong"),
      ],
      revision,
    });
    console.info("[prdforge] generation", JSON.stringify({ mode: input.mode, ...meta }));
    const summary = buildExecutiveSummary(input, result);
    const mockBrief = { evidence: input.notes ? [input.notes.slice(0, 300)] : [], assumptions: ["User pain frequency/severity and metric baseline need discovery validation"], userProblems: [summary.problem], aiOpportunities: [summary.solution] };
    const shaped = input.length === "short" ? shortenResult(result) : result;
    return { ...shaped, length: input.length === "short" ? "short" : "standard", templateUsed: Boolean(input.template?.trim()), templateHeadings: templateHeadings(input.template), summary, decisionPack: buildDecisionPack(input, { ...shaped, summary }, mockBrief), guidancePack: buildGuidancePack(), openIssues: deriveOpenIssues(result.reviewer, revision), meta };
  }

  const stageUsages = [];
  const runningCostUsd = () => stageUsages.reduce((a, s) => a + (s.estimatedCostUsd || 0), 0);

  emit("discovery", "Discovery agent reading your idea and notes");
  let discovery;
  try {
    discovery = await callStage(cfg, {stage:"discovery",tier:"cheap",system:"You extract structured discovery briefs as strict JSON.",prompt:discoveryPrompt(input),retryPrompt:discoveryPrompt({...input,notes:(input.notes||"").slice(0,3000)})});
    stageUsages.push(discovery.stageUsage);
  } catch(e){ if(e.stageUsage)stageUsages.push(e.stageUsage); console.warn("[prdforge] discovery fallback",e.reason||e.message); discovery={json:fallbackBrief(input)}; }
  emit("writer", "Writer agent drafting your PRD");
  let prd=null;
  try {
    const writer = await callStage(cfg, {stage:"writer",tier:"strong",system:"You generate structured PRDs as strict JSON.",prompt:writerPrompt(input,discovery.json),retryPrompt:compactWriterPrompt(input,discovery.json)});
    stageUsages.push(writer.stageUsage); prd=normalisePrd(input,writer.json);
    if(!prd) throw Object.assign(new Error("Writer incomplete"),{reason:"incomplete_structure"});
  } catch(e){
    if(e.stageUsage)stageUsages.push(e.stageUsage);
    console.warn("[prdforge] writer fallback classic",e.reason||e.message);
    try{
      const classicInput={...input,mode:"classic"};
      const fb=await callStage(cfg,{stage:"writer-classic-fallback",tier:"strong",system:"You generate structured PRDs as strict JSON.",prompt:compactWriterPrompt(classicInput,discovery.json),retryPrompt:compactWriterPrompt(classicInput,discovery.json)});
      stageUsages.push(fb.stageUsage); prd=normalisePrd(classicInput,fb.json);
      if(prd){input={...input,mode:"classic"}; prd={...prd,fallbackMode:"classic"};}
    }catch(e2){ if(e2.stageUsage)stageUsages.push(e2.stageUsage); console.warn("[prdforge] classic fallback deterministic",e2.reason||e2.message); }
    if(!prd){input={...input,mode:"classic"}; prd=fallbackClassicPrd(input,discovery.json);}
  }
  prd = { ...prd, summary: buildExecutiveSummary(input, prd) };

  async function review(stageName, doc) {
    // One retry with the compact prompt on ANY reviewer failure
    // (truncation, API error, invalid JSON after callStage's own
    // parse retry, or no numeric score). Usage from both attempts is
    // counted exactly once. If the retry also fails, the error
    // propagates and the caller returns the PRD with score null.
    const attempts = [
      { stage: stageName, prompt: reviewerPrompt(input, doc), label: stageName === "reviewer" ? "Reviewer agent scoring the draft" : "Reviewer agent re-scoring the revised PRD" },
      { stage: `${stageName}-retry`, prompt: compactReviewerPrompt(input, doc), label: "Reviewer agent retrying with a shorter check" },
    ];
    let lastError = null;
    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      emit(attempt.stage, attempt.label);
      try {
        const reviewCall = await callStage(cfg, {
          stage: attempt.stage, tier: "strong",
          system: "You review PRDs and return strict JSON scores. Keep reasoning brief and output concise.",
          prompt: attempt.prompt,
        });
        stageUsages.push(reviewCall.stageUsage);
        const normalised = normaliseReviewer(reviewCall.json);
        if (!normalised) {
          throw Object.assign(new Error("Reviewer returned no numeric score."), { reason: "invalid_score" });
        }
        if (i > 0) console.info(`[prdforge] reviewer retry succeeded stage=${attempt.stage} score=${normalised.score}`);
        return normalised;
      } catch (e) {
        if (e.stageUsage && !e.usageRecorded) {
          stageUsages.push(e.stageUsage);
          e.usageRecorded = true;
        }
        lastError = e;
        const reason = e.reason || (e.isJsonParseError ? "json_parse" : "unknown");
        console.warn(`[prdforge] reviewer attempt ${i + 1} failed stage=${attempt.stage} reason=${reason}${i === 0 ? "; retrying once with compact prompt" : "; no score available"}:`, String(e.message || e).slice(0, 200));
      }
    }
    throw lastError;
  }

  let reviewer = prd.reviewer || null;
  let revision = {
    attempted: false, succeeded: false, method: null, targetScore: QUALITY_TARGET_SCORE,
    targetReached: false, initialScore: null, finalScore: null, gapsFixed: 0, attempts: 0,
    patchesApplied: 0, patchesRejected: 0, failureReason: null, patchFailureReason: null,
    costTargetUsd: GENERATION_COST_TARGET_USD,
  };
  try {
    reviewer = await review("reviewer", prd);
    revision.initialScore = reviewer.score;
    revision.finalScore = reviewer.score;
    revision.targetReached = reviewer.score >= QUALITY_TARGET_SCORE;

    // Quality loop: targeted PATCH first (only flagged rows/sections),
    // re-score the full PRD, keep only if the score improves. Full
    // rewrite is a fallback ONLY when no patch applies and the running
    // cost still leaves headroom under the typical-cost target. Every
    // rejection reason is logged (reason/counts/scores/cost only, no
    // user content) and recorded in meta.revision.failureReason.
    let bestPrd = prd;
    let bestReview = reviewer;
    for (let attempt = 1; attempt <= 2 && shouldRevise(bestReview.score); attempt++) {
      // Cost guard: a second attempt only while typical-cost headroom remains.
      if (attempt > 1 && runningCostUsd() >= GENERATION_COST_TARGET_USD * 0.72) {
        revision.failureReason = revision.succeeded ? "target_not_reached_cost_budget" : "cost_budget";
        console.warn(`[prdforge] revision attempt ${attempt} skipped reason=cost_budget runningCostUsd=${runningCostUsd().toFixed(4)} targetUsd=${GENERATION_COST_TARGET_USD}`);
        break;
      }
      revision.attempted = true;
      revision.attempts = attempt;
      revision.gapsFixed = (bestReview.gaps || []).length;
      const suffix = attempt === 1 ? "" : "-2";
      let revised = null;
      let method = "patch";

      // --- Targeted patch attempt ---
      try {
        const targets = selectPatchTargets(input, bestPrd, bestReview.gaps);
        emit(`writer-patch${suffix}`, `Quality loop: draft scored ${bestReview.score}/100 — patching ${targets.length} flagged ${input.mode === "classic" ? "sections" : "rows"}`, { score: bestReview.score, attempt });
        const patchCall = await callStage(cfg, {
          stage: `writer-patch${suffix}`, tier: "strong",
          system: "You patch only the supplied PRD rows/sections and return strict JSON patches.",
          prompt: patchPrompt(input, discovery.json, bestPrd, bestReview, targets),
        });
        stageUsages.push(patchCall.stageUsage);
        const appliedResult = applyPatches(input, bestPrd, patchCall.json);
        revision.patchesApplied += appliedResult.applied;
        revision.patchesRejected += appliedResult.rejected.length;
        if (appliedResult.rejected.length) {
          console.warn(`[prdforge] patch attempt ${attempt} rejected=${appliedResult.rejected.length} reasons=${[...new Set(appliedResult.rejected.map((r) => r.reason))].join(",")} applied=${appliedResult.applied}`);
        }
        if (appliedResult.prd) {
          revised = normalisePrd(input, appliedResult.prd) || appliedResult.prd;
        } else {
          revision.patchFailureReason =
            appliedResult.rejected[0]?.reason || "patch_invalid";
          console.warn(`[prdforge] patch attempt ${attempt} invalid reason=${revision.patchFailureReason} applied=0 runningCostUsd=${runningCostUsd().toFixed(4)}`);
        }
      } catch (e) {
        if (e.stageUsage) stageUsages.push(e.stageUsage);
        revision.patchFailureReason = e.reason || (e.isJsonParseError ? "json_parse" : "unknown");
        console.warn(`[prdforge] patch attempt ${attempt} failed reason=${revision.patchFailureReason} stage=writer-patch${suffix} runningCostUsd=${runningCostUsd().toFixed(4)}:`, String(e.message || e).slice(0, 200));
      }

      // --- Full-rewrite fallback, only if patch produced nothing ---
      if (!revised) {
        if (runningCostUsd() >= GENERATION_COST_TARGET_USD * 0.6) {
          revision.failureReason = `patch_failed:${revision.patchFailureReason || "patch_invalid"};full_revision_skipped:cost_budget`;
          console.warn(`[prdforge] full-revision fallback skipped reason=cost_budget runningCostUsd=${runningCostUsd().toFixed(4)} targetUsd=${GENERATION_COST_TARGET_USD}`);
          break;
        }
        method = "full-revision-fallback";
        try {
          emit(`writer-revision${suffix}`, "Quality loop: patch did not apply — Writer revising the full draft", { score: bestReview.score, attempt });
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
          const reason = e.reason || (e.isJsonParseError ? "json_parse" : "unknown");
          revision.failureReason = `patch_failed:${revision.patchFailureReason || "patch_invalid"};full_revision_failed:${reason}`;
          console.warn(`[prdforge] full-revision fallback ${attempt} failed reason=${reason} patchReason=${revision.patchFailureReason} runningCostUsd=${runningCostUsd().toFixed(4)}:`, String(e.message || e).slice(0, 200));
          break;
        }
      }

      revised = { ...revised, summary: buildExecutiveSummary(input, revised) };
      let finalReview;
      try {
        finalReview = await review(`reviewer-final${suffix}`, revised);
      } catch (e) {
        if (e.stageUsage && !e.usageRecorded) stageUsages.push(e.stageUsage);
        const reason = e.reason || (e.isJsonParseError ? "json_parse" : "unknown");
        console.warn(`[prdforge] re-score ${attempt} failed after retry reason=${reason} method=${method}; keeping revision with previous score.`);
        bestPrd = revised;
        revision.succeeded = true;
        revision.method = method;
        revision.rescoreFailed = true;
        revision.failureReason = `rescore_failed:${reason}`;
        revision.finalScore = bestReview.score;
        break;
      }
      if (finalReview.score > bestReview.score) {
        console.info(`[prdforge] revision ${attempt} method=${method} improved score ${bestReview.score} -> ${finalReview.score} patchesApplied=${revision.patchesApplied} runningCostUsd=${runningCostUsd().toFixed(4)}`);
        bestPrd = revised;
        bestReview = finalReview;
        revision.succeeded = true;
        revision.method = method;
        revision.finalScore = finalReview.score;
        revision.targetReached = finalReview.score >= QUALITY_TARGET_SCORE;
        revision.failureReason = revision.targetReached ? null : "target_not_reached";
        // Loop again only if still below target (cost guard at top).
      } else {
        // No improvement: keep the better draft, record WHY the revision
        // was rejected, and stop spending (no full-rewrite retry).
        revision.failureReason = `${method}_no_improvement:${bestReview.score}->${finalReview.score}`;
        console.warn(`[prdforge] revision ${attempt} rejected reason=${revision.failureReason} method=${method} patchesApplied=${revision.patchesApplied} runningCostUsd=${runningCostUsd().toFixed(4)}; keeping best draft.`);
        revision.finalScore = bestReview.score;
        break;
      }
    }
    prd = bestPrd;
    reviewer = bestReview;
    revision.finalScore = reviewer.score;
    revision.targetReached = reviewer.score >= QUALITY_TARGET_SCORE;
    if (revision.targetReached && revision.succeeded) revision.failureReason = null;
  } catch (e) {
    // Reviewer is a quality gate, not a hard dependency: keep the PRD,
    // executive summary and open-issues banner, label the missing
    // review honestly instead of failing the generation. Score is
    // null (unavailable) — never 0/100, which reads as a terrible PRD.
    const reason = e.reason || (e.isJsonParseError ? "json_parse" : "unknown");
    console.warn(`[prdforge] reviewer stage failed after retry reason=${reason}:`, String(e.message || e).slice(0, 200));
    if (e.stageUsage && !e.usageRecorded) stageUsages.push(e.stageUsage);
    if (!reviewer || typeof reviewer.score !== "number") {
      reviewer = unavailableReviewer(reason);
      revision.initialScore = null;
      revision.finalScore = null;
      revision.targetReached = false;
    } else {
      revision.finalScore = reviewer.score;
    }
    revision.failureReason = revision.failureReason || `reviewer_failed:${reason}`;
  }

  prd = { ...prd, summary: buildExecutiveSummary(input, prd) };
  const openIssues = deriveOpenIssues(reviewer, revision);
  emit("done", "PRD ready", { score: reviewer.score });
  const meta = buildMeta({ provider: cfg.provider, demo: false, stageUsages, revision });
  // Server log: tokens/cost/routing/revision outcome only — no keys,
  // no user content, no gap text.
  console.info("[prdforge] generation", JSON.stringify({ mode: input.mode, openIssues: openIssues.length, ...meta }));

  return { ...prd, mode: input.mode, length: input.length === "short" ? "short" : "standard", templateUsed: Boolean(input.template?.trim()), templateHeadings: templateHeadings(input.template), reviewer, decisionPack: buildDecisionPack(input, prd, discovery.json), guidancePack: buildGuidancePack(), openIssues, demo: false, meta };
}


// Fix ONE reviewer gap without regenerating the whole PRD or spending
// another PRD credit (Malay review, 28 Dec 2026). Targeted patch only;
// real mode re-scores, mock mode labels itself and does not fake a score rise.
export async function fixPrdGap(input, result, gap) {
  const cleanGap = String(gap || "").trim().slice(0, 1000);
  if (!result || typeof result !== "object" || !cleanGap) throw new Error("Missing PRD or gap.");
  const mode = result.mode === "classic" || result.sections ? "classic" : "ai";
  const cleanInput = { ...input, mode };
  const cfg = providerConfig();
  const removeGap = (list) => (list || []).filter((g) => String(g).trim() !== cleanGap);
  if (!cfg) {
    const targets = selectPatchTargets(cleanInput, result, [cleanGap], 1);
    let patched = null;
    if (mode === "classic" && targets[0]) {
      patched = applyPatches(cleanInput, result, { patches: [{ heading: targets[0].heading, newBody: `${targets[0].body}\n\nFix applied (demo): ${cleanGap} — owner to confirm evidence, numeric threshold and date before build.` }] }).prd;
    } else if (targets[0]) {
      patched = applyPatches(cleanInput, result, { patches: [{ phase: targets[0].phase, topic: targets[0].topic, newResponse: `${targets[0].response}\n\nFix applied (demo): ${cleanGap} — owner to confirm evidence, numeric threshold and date before build.` }] }).prd;
    }
    if (!patched) throw new Error("Could not locate a section to patch for this gap.");
    const reviewer = { ...(result.reviewer || {}), gaps: removeGap(result.reviewer?.gaps) };
    return { ...patched, guidancePack: result.guidancePack || buildGuidancePack(), reviewer, openIssues: removeGap(result.openIssues), fixedGap: cleanGap, fixDemo: true, meta: { ...(result.meta || {}), lastFix: { gap: cleanGap, demo: true, estimatedCostUsd: 0, note: "Demo fix appended locally; score unchanged because mock mode does not re-score." } } };
  }
  const brief = fallbackBrief(cleanInput);
  const fakeReviewer = { score: result.reviewer?.score ?? 0, gaps: [cleanGap] };
  const targets = selectPatchTargets(cleanInput, result, [cleanGap], 3);
  const patchCall = await callStage(cfg, {
    stage: "writer-patch", tier: "strong",
    system: "You patch only the supplied PRD rows/sections and return strict JSON patches.",
    prompt: patchPrompt(cleanInput, brief, result, fakeReviewer, targets),
  });
  const applied = applyPatches(cleanInput, result, patchCall.json);
  if (!applied.prd) throw new Error("Patch did not apply cleanly. Your PRD is unchanged; try again or edit manually.");
  let patched = normalisePrd(cleanInput, applied.prd) || applied.prd;
  patched = { ...patched, summary: buildExecutiveSummary(cleanInput, patched) };
  const stageUsages = [patchCall.stageUsage];
  let reviewer = { ...(result.reviewer || {}), gaps: removeGap(result.reviewer?.gaps) };
  try {
    const reviewCall = await callStage(cfg, {
      stage: "reviewer-final", tier: "strong",
      system: "You review PRDs and return strict JSON scores. Keep reasoning brief and output concise.",
      prompt: compactReviewerPrompt(cleanInput, patched),
    });
    stageUsages.push(reviewCall.stageUsage);
    reviewer = normaliseReviewer(reviewCall.json) || reviewer;
  } catch (e) { if (e.stageUsage) stageUsages.push(e.stageUsage); }
  const fixCost = stageUsages.reduce((a, x) => a + (x.estimatedCostUsd || 0), 0);
  const oldUsage = result.meta?.usage || {};
  const meta = {
    ...(result.meta || {}),
    routing: [...(result.meta?.routing || []), ...stageUsages.map(({stage,tier,model})=>({stage,tier,model}))],
    usage: { ...oldUsage, totalTokens: (oldUsage.totalTokens || 0) + stageUsages.reduce((a,x)=>a+(x.totalTokens||0),0), estimatedCostUsd: Number(((oldUsage.estimatedCostUsd || 0) + fixCost).toFixed(6)), stages: [...(oldUsage.stages || []), ...stageUsages] },
    lastFix: { gap: cleanGap, demo: false, patchesApplied: applied.applied, estimatedCostUsd: Number(fixCost.toFixed(6)), note: "One-gap patch; no extra PRD credit used." },
  };
  return { ...patched, mode, reviewer, decisionPack: buildDecisionPack(cleanInput, patched, brief), guidancePack: buildGuidancePack(), openIssues: deriveOpenIssues(reviewer, { attempted: true, succeeded: true }), fixedGap: cleanGap, meta };
}
