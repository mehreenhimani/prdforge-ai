// Deterministic guidance appended to every generated PRD (no extra
// model call, no invented product facts). These are checklists and
// questions for the product team to confirm — not legal advice, not a
// compliance claim, and not evidence that any target has been met.

export const INTEGRATION_GUIDANCE = {
  title: "Integrations: copy / download into Notion, Confluence and Jira",
  disclaimer:
    "Copy/download exports only. PRDForge has no direct Notion, Confluence or Jira API integration: no OAuth, no workspace connection, and nothing is sent to those tools. You paste or import the file yourself, so check the destination space/project and permissions before sharing.",
  tools: [
    {
      name: "Notion",
      action: "Use “Copy for Notion” and paste into a Notion page, or download “Notion Markdown” (.md) and use Notion's import.",
      check: "After pasting, check tables, checkboxes and long cells; fix heading levels and add owners/dates in Notion properties if your team tracks them there.",
    },
    {
      name: "Confluence",
      action: "Use “Copy for Confluence” (wiki markup) or download “Confluence wiki” (.txt), then insert it via your Confluence editor's markup/insert option or paste and reformat.",
      check: "After inserting, check tables and headings, add page labels/owners, and confirm the space permissions before notifying stakeholders.",
    },
    {
      name: "Jira",
      action: "Use “Copy Jira stories” to paste one story at a time, or download “Jira CSV” and import it with Jira's CSV importer (map Summary, Description, Issue Type and Labels).",
      check: "Before import, confirm the project key, issue types, required custom fields and workflow; review each story's acceptance criteria — the CSV is a starting draft, not a ready backlog.",
    },
  ],
};

export const NFR_CHECKLIST = [
  { area: "Performance", confirm: "p50/p95 latency per user task (incl. model time), timeout and what the user sees while waiting", owner: "Engineering" },
  { area: "Availability & reliability", confirm: "Uptime SLO, error budget, degraded/fallback behaviour when a model or dependency is down", owner: "Engineering" },
  { area: "Scalability & load", confirm: "Expected peak users/requests, rate limits, queueing and load-test target", owner: "Engineering" },
  { area: "Recovery", confirm: "Backup, restore test, RTO/RPO and rollback trigger/owner", owner: "Engineering" },
  { area: "Security", confirm: "AuthN/AuthZ, least-privilege roles, encryption in transit/at rest, secrets handling, audit log, pen-test trigger", owner: "Security / Engineering" },
  { area: "Privacy & data", confirm: "Data inventory, minimisation, retention/deletion, export/erasure path (see GDPR guidance below)", owner: "Product / DPO" },
  { area: "Accessibility", confirm: "WCAG 2.2 AA target, keyboard/screen-reader checks, error messages not by colour alone", owner: "Design / Engineering" },
  { area: "Internationalisation", confirm: "Languages, date/number formats, time zones, right-to-left needs if any", owner: "Product / Design" },
  { area: "Observability", confirm: "Logs, metrics, traces, dashboards and alerts for quality, latency, cost and errors — without logging secrets/personal data", owner: "Engineering" },
  { area: "AI cost & limits", confirm: "Cost per task ceiling, per-user/global caps, cheaper-model routing and spend alerts", owner: "Product / Engineering" },
  { area: "Compatibility", confirm: "Supported browsers/devices, API/versioning policy and deprecation notice period", owner: "Engineering" },
  { area: "Support & operations", confirm: "Support channel/SLA, incident owner, status communication and runbook", owner: "Product / Support" },
];

export const EVAL_METRICS_GUIDANCE = {
  title: "AI evaluation metrics: how to prove quality before launch",
  intro:
    "Pick metrics by task type, set the gate before you run the eval, and compare against a baseline (status quo, human-only, or a generic chatbot) — a single average score hides the failures that matter.",
  items: [
    "Golden set: representative real cases (incl. edge, adversarial and omission cases), labelled by a named owner; state size, composition and how labels were agreed (inter-rater check for human labels).",
    "Classification / triage: precision, recall, F1 and the confusion matrix per class — state which error costs more (false positive vs missed case) and gate on that one.",
    "Ranking / retrieval: recall@k and precision@k (state k and N), plus the random-baseline recall k/N so the target is provably better than chance; add citation/faithfulness checks for RAG answers.",
    "Generation: task success, completeness against a rubric, faithfulness/groundedness, hallucination rate, format validity and refusal correctness — scored per slice (user type, language, difficulty), not only overall.",
    "Safety: harmful-output rate, PII leakage, prompt-injection success and over-refusal rate on a dedicated safety set; any critical failure blocks release regardless of the average.",
    "LLM-as-judge: only after validating the judge against human labels on the same set (report agreement); keep a human-reviewed sample in every release eval.",
    "Release gate: numeric threshold per metric + sample size / confidence interval, regression suite run on every prompt/model change, and a rollback trigger if live quality, latency (p95) or cost per task breaches its ceiling.",
    "Live monitoring: drift in inputs/outputs, user corrections/overrides, complaint rate and guardrail metrics next to the success metric, reviewed on a named cadence by a named owner.",
  ],
};

export const COMPLIANCE_GUIDANCE = {
  title: "GDPR & EU AI Act guidance (checklist — not legal advice)",
  disclaimer:
    "Planning checklist only: it does not make the product GDPR- or EU-AI-Act-compliant and is not legal advice. Confirm applicability, risk class and current phase-in dates with your DPO/legal owner before launch.",
  gdpr: [
    "Roles & basis: who is controller vs processor, lawful basis per purpose, and a separate condition if special-category data (health, biometrics…) is processed.",
    "Minimisation & retention: collect only what the feature needs, set a retention/deletion period, and never paste secrets or unnecessary personal data into prompts.",
    "Transparency & rights: privacy notice, access/erasure/portability path, and human review where automated decisions significantly affect people (Art. 22 check).",
    "Processors & transfers: DPA and subprocessor list for every vendor (incl. model provider), data-residency/transfer mechanism, and no training on customer data unless explicitly agreed.",
    "Security & DPIA: technical/organisational measures, breach-notification path (72-hour clock), and a DPIA where processing is large-scale, systematic monitoring or special-category.",
  ],
  euAiAct: [
    "Role & scope: are you the provider (building/placing the AI system on the market) or deployer (using it in your organisation)? Duties differ — record the answer and owner.",
    "Prohibited-practice screen: confirm the use case is not a banned practice (e.g. manipulative/subliminal techniques, certain biometric or social-scoring uses) before any build.",
    "High-risk screen: check Annex III areas (employment, credit, education, essential services, law enforcement…); if high-risk, plan risk management, data governance, logging, human oversight, accuracy/robustness/cybersecurity, documentation and conformity/registration steps with legal.",
    "Transparency: tell users when they interact with AI (chatbots/agents) and label AI-generated/edited content where required; keep human override and an audit trail for consequential actions.",
    "General-purpose models: if you build on a third-party model, record the provider/model/version, its documentation and your deployer duties; re-check classification when the model or use case changes.",
  ],
};

export function buildGuidancePack() {
  return {
    integrations: INTEGRATION_GUIDANCE,
    nfrChecklist: NFR_CHECKLIST,
    evalMetrics: EVAL_METRICS_GUIDANCE,
    compliance: COMPLIANCE_GUIDANCE,
  };
}

// Prompt fragment so the Writer weaves these into the PRD body itself;
// the deterministic pack above is appended regardless, so the sections
// exist even if the model compresses them.
export const GUIDANCE_PROMPT =
  "- Non-functional requirements (mandatory, explicit): include an NFR checklist — performance (numeric p95 latency), availability/SLO, scalability/load, recovery (RTO/RPO, rollback), security (auth, encryption, audit log), privacy, accessibility (WCAG target), internationalisation, observability (logs/metrics/traces/alerts), AI cost ceiling, compatibility and support/SLA. In AI mode put it in a Develop row (topic: 'Non-functional requirements (NFRs)'); in Classic mode inside Functional requirements. Each item: proposed numeric target marked [Proposed target] or [Confirm with owner], never a measured claim.\n" +
  "- Evaluation metrics (mandatory, explicit): name metrics by task type — precision/recall/F1 + confusion matrix for classification, recall@k/precision@k with k, N and random baseline for ranking/retrieval, faithfulness/hallucination/completeness for generation, safety/PII/injection failure rates — plus golden-set size/composition/labelling owner, human-vs-LLM-judge agreement if a judge is used, slice analysis, numeric release gate with sample size, regression on prompt/model change, and live drift/override monitoring.\n" +
  "- GDPR + EU AI Act (mandatory where EU users/personal data/AI decisions are involved): GDPR — controller/processor roles, lawful basis, minimisation, retention/deletion, rights/erasure, DPA/subprocessors incl. model provider, residency/transfers, security measures, DPIA trigger, breach path. EU AI Act — provider vs deployer role, prohibited-practice screen, Annex III high-risk screen (employment/credit/education/essential services), transparency duties (users told they interact with AI; AI-generated content labelled where required), human oversight/override, logging/audit trail, model/version record. Label as checklist for DPO/legal confirmation, never claim compliance; if clearly out of scope, say why in one line.\n" +
  "- Integrations & handover: state how the team will use the output — copy/download into Notion (Markdown), Confluence (wiki markup) and Jira (stories/CSV) — explicitly as copy/download, never claiming a direct API integration that does not exist; name any real product integrations separately with owner and auth/permission checks.";
