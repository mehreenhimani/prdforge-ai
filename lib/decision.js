// Decision-support pack (PM review 27 Dec 2026, 76/100).
// Deterministic, no extra model call/cost: surfaces evidence vs
// assumptions, problem -> feature -> metric traceability, testable
// acceptance criteria, and how the Reviewer score is produced.
// Anything inferred here is labelled as such; it never upgrades an
// assumption into evidence.

const clean = (x, cap = 420) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, cap);
const list = (v, max = 8) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => clean(x)).filter(Boolean).slice(0, max);
const uniq = (arr) => [...new Map(arr.map((x) => [x.toLowerCase(), x])).values()];

function documentTexts(prd) {
  const out = [];
  for (const p of prd?.phases || []) for (const r of p.rows || []) out.push({ where: `${p.phase} / ${r.topic}`, text: clean(r.response, 4000) });
  for (const s of prd?.sections || []) out.push({ where: s.heading, text: clean(s.body, 6000) });
  return out;
}
function sentences(text) {
  return clean(text, 12000).split(/(?<=[.!?])\s+(?=[A-Z0-9\[])/).map((x) => clean(x)).filter((x) => x.length > 18);
}
function validationFor(claim) {
  const t = claim.toLowerCase();
  if (/metric|baseline|target|conversion|retention|revenue|pay|price|€|\$/.test(t)) return "Measure baseline in discovery/pilot; confirm target, owner and go/no-go gate before build.";
  if (/user|customer|pain|interview|workflow|adoption/.test(t)) return "Validate with 5 target-user interviews plus workflow observation; record frequency and severity.";
  if (/gdpr|privacy|legal|regulat|compliance|data/.test(t)) return "Confirm with privacy/legal owner; document lawful basis, retention and DPIA trigger.";
  if (/model|accuracy|latency|cost|hallucin|evaluation/.test(t)) return "Test on a labelled golden set; set numeric quality, latency and cost gates before release.";
  return "Name an owner, test method and decision date in discovery; do not build on it until checked.";
}

export function buildEvidenceAssumptions(input, prd, brief = {}) {
  const evidence = [];
  for (const claim of list(brief.evidence, 6)) evidence.push({ claim, source: "Discovery brief from your input", status: "Reported in input — not independently verified" });
  if (input?.idea) evidence.push({ claim: `Product idea: ${clean(input.idea, 180)}`, source: "Your form input", status: "Stated by you" });
  if (input?.audience) evidence.push({ claim: `Target users: ${clean(input.audience, 180)}`, source: "Your form input", status: "Stated by you" });
  if (input?.notes) {
    for (const s of sentences(input.notes).slice(0, 4)) evidence.push({ claim: s, source: "Your pasted notes/transcript", status: "Reported in input — verify source and date" });
  }
  const assumptions = list(brief.assumptions, 6).map((claim) => ({ claim, validation: validationFor(claim), owner: "Product Manager", risk: "Decision risk if wrong: scope, metric or launch gate may change" }));
  for (const { where, text } of documentTexts(prd)) {
    for (const s of sentences(text)) {
      if (/\[assumption|\[proposed|assumption:|to validate|validate with|baseline to measure/i.test(s)) {
        assumptions.push({ claim: `${where}: ${s}`, validation: validationFor(s), owner: "Product Manager", risk: "Do not present as fact until validated" });
      }
    }
  }
  if (!assumptions.length) assumptions.push({
    claim: "No explicit assumptions were labelled in the generated PRD — treat unmeasured baselines, targets and user pain severity as assumptions.",
    validation: "Add evidence links or run discovery interviews and baseline measurement before build.",
    owner: "Product Manager", risk: "Hidden assumptions are a hallucination/decision risk",
  });
  const dedupe = (rows, key) => [...new Map(rows.map((r) => [r[key].toLowerCase(), r])).values()];
  return { evidence: dedupe(evidence, "claim").slice(0, 8), assumptions: dedupe(assumptions, "claim").slice(0, 8) };
}

function findText(prd, patterns, fallback) {
  const hit = documentTexts(prd).find(({ where, text }) => patterns.some((p) => p.test(where) || p.test(text.slice(0, 240))));
  return hit ? clean(hit.text, 360) : fallback;
}

export function extractAcceptanceCriteria(prd) {
  const found = [];
  for (const { where, text } of documentTexts(prd)) {
    const matches = text.match(/Given\b[^.]{10,420}?\bWhen\b[^.]{5,320}?\bThen\b[^.]{5,420}?(?:\.|$)/gi) || [];
    for (const m of matches) found.push({ feature: where, criterion: clean(m, 700), source: "Generated PRD" });
  }
  return uniq(found.map((x) => x.criterion)).slice(0, 8).map((criterion, i) => {
    const row = found.find((x) => x.criterion === criterion);
    return {
      id: `AC-${i + 1}`, feature: row.feature, criterion,
      measurable: /\d|%|seconds?|minutes?|hours?|days?|threshold|at least|at most|within/i.test(criterion),
      source: row.source,
    };
  });
}

export function buildDecisionPack(input, prd, brief = {}) {
  const evidenceAssumptions = buildEvidenceAssumptions(input, prd, brief);
  let acceptanceCriteria = extractAcceptanceCriteria(prd);
  const problems = uniq([...list(brief.userProblems, 4), clean(prd?.summary?.problem || input?.idea || "User problem to validate")]).slice(0, 4);
  const features = uniq([...list(brief.aiOpportunities, 4),
    findText(prd, [/product features/i, /^Solution$/i, /functional requirements/i], clean(prd?.summary?.solution || "P0 feature set in PRD"))]).slice(0, 4);
  const metric = clean(prd?.summary?.primaryMetric || findText(prd, [/success metrics/i, /goals and metrics/i], "Primary metric and baseline to confirm in discovery"), 420);
  if (!acceptanceCriteria.length) {
    acceptanceCriteria = features.slice(0, 3).map((feature, i) => ({
      id: `AC-${i + 1}`, feature: `P0 feature ${i + 1}`,
      criterion: `Given a target user with valid input, When they use this feature, Then the result is shown with evidence/assumption labels and any failure is flagged for human review [Proposed criterion — add numeric threshold, latency and owner before build]. Feature: ${clean(feature, 220)}`,
      measurable: false, source: "Proposed by PRDForge because no Given/When/Then criteria were found",
    }));
  }
  const traceability = problems.map((problem, i) => ({
    id: `T-${i + 1}`, problem,
    feature: features[i] || features[0] || "Feature to specify",
    metric,
    acceptanceId: acceptanceCriteria[i % acceptanceCriteria.length]?.id || "AC-1",
    status: i === 0 ? "Primary chain — verify evidence" : "Inferred link — PM to confirm",
  }));
  return {
    ...evidenceAssumptions,
    traceability,
    acceptanceCriteria,
    acceptanceQuality: {
      total: acceptanceCriteria.length,
      measurable: acceptanceCriteria.filter((x) => x.measurable).length,
      note: acceptanceCriteria.some((x) => x.source.startsWith("Proposed"))
        ? "Some criteria are proposed templates because the PRD lacked Given/When/Then. Add numeric thresholds before engineering handoff."
        : "Criteria extracted from the PRD. Check each has a numeric threshold, owner and test data set.",
    },
    scoreRubric: {
      method: "Strict LLM-as-judge (Claude Sonnet Reviewer) scoring the complete PRD holistically against the rubric below, with hard caps. It is not a correctness proof and not yet externally calibrated.",
      categories: [
        { name: "Problem, business case, differentiation", checks: "Value at risk, alternatives incl. generic ChatGPT/Claude/status quo, build-vs-buy" },
        { name: "Evidence and assumptions", checks: "Facts separated from [Assumption]/[Proposed target]; no invented statistics" },
        { name: "Metrics and traceability", checks: "Problem → feature → metric chain, anti-gaming definitions, random/status-quo baseline, target/gate/owner" },
        { name: "Buildability", checks: "P0 feature list, Given/When/Then acceptance criteria, numeric thresholds, integrations" },
        { name: "AI quality and safety", checks: "Failure + omission scenarios, detection/mitigation/owner, eval gate, guardrails, latency/cost ceilings, GDPR" },
        { name: "Rollout and schedule", checks: "Pilot size/duration, gates, rollback, feasible dependencies/staffing maths, zero orphan references" },
      ],
      caps: [
        "Invented statistics as fact: max 70",
        "Primary metric gameable or at/below random/status-quo baseline: max 78",
        "Impossible schedule: max 82",
        "Orphan references/contradictions or no numeric targets/gates: max 85",
        "90+ only when all rubric areas are present, specific and internally consistent",
      ],
      interpretation: "80s = strong draft with missing specifics. 90+ = decision-ready draft, still requiring human evidence checks. Below 90 triggers targeted patch revision; remaining gaps stay visible as open issues.",
      validation: "Validation pending: compare PRDForge vs expert-written PRD on the same fintech brief, blind-score completeness, factual accuracy, testability and time saved; then calibrate reviewer scores against human PM scores.",
    },
    roadmap: [
      "Editable PRDs with version history (needs login + persistent storage)",
      "Jira/Confluence export first (CSV/copy), API integration after pay-intent proof",
      "Saved projects, templates and collaboration for €9/month recurring value",
    ],
  };
}
