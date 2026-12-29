"use client";
import { useEffect, useRef, useState } from "react";
import { buildGuidancePack } from "../lib/guidance.js";

const ESSENTIALS = [
  { name: "User problems", phase: "Discover", text: "Whose pain, how often, and what it costs today." },
  { name: "Product features", phase: "Design", text: "The smallest lovable feature set, in priority order." },
  { name: "Success metrics", phase: "Develop", text: "Leading and lagging signals that prove value." },
  { name: "AI requirements", phase: "Develop", text: "Model, data, prompts, latency and cost guardrails." },
  { name: "Failure scenarios", phase: "Develop", text: "Hallucinations, edge cases and safe fallbacks." },
  { name: "Rollout strategy", phase: "Deploy", text: "Beta, feedback loops, launch and pricing path." },
];
const SKILLS = ["Product Discovery", "PRD Writing", "AI Strategy"];
const CAPABILITIES = ["Business case", "Product strategy", "Vision & narrative", "Customer insight", "Leading / lagging metrics", "Roadmap & OKRs", "Product spec", "Design alignment"];
const AGENTS = [
  { name: "Discover", role: "Finds the real problem", icon: "compass" },
  { name: "Design", role: "Shapes the solution", icon: "pen" },
  { name: "Develop", role: "Specs the build", icon: "code" },
  { name: "Deploy", role: "Plans the launch", icon: "rocket" },
  { name: "Reviewer", role: "Scores the gaps", icon: "shield" },
];
const EXAMPLES = [
  { idea: "AI Meeting Assistant", audience: "Product Managers in remote teams", industry: "SaaS", notes: "", blurb: "Notes, actions and decisions from every call." },
  { idea: "AI Support Copilot", audience: "Customer support agents", industry: "Financial Services", notes: "", blurb: "Draft replies with evidence and guardrails." },
  { idea: "Fraud Alert Triage Agent", audience: "Fraud operations analysts", industry: "Banking", notes: "", blurb: "Prioritise alerts, explain risk, cut false positives." },
];
// Clickable domain example INPUTS (audit-tested domains, 26 Dec 2026).
// Clicking fills the generator form; the PRD itself is generated live.
const DOMAIN_EXAMPLES = [
  {
    domain: "Fintech",
    idea: "AI fraud alert triage for retail banking",
    audience: "Fraud operations analysts at a European retail bank",
    industry: "Banking / fintech",
    notes: "Analysts review 400 alerts a day, most are false positives. Need explainable risk reasons, human approval before blocking a card, audit trail for regulators.",
    blurb: "Prioritise 400 daily alerts, explain risk, keep humans in control.",
  },
  {
    domain: "Healthcare",
    idea: "AI discharge summary assistant for hospitals",
    audience: "Hospital doctors and nurses",
    industry: "Healthcare",
    notes: "Doctors spend 45 minutes per discharge summary. Patient data is sensitive, doctor must review and sign, no diagnosis by AI, GDPR and medical record accuracy critical.",
    blurb: "Draft summaries doctors review and sign — no AI diagnosis.",
  },
  {
    domain: "B2B SaaS",
    idea: "AI churn risk copilot for customer success teams",
    audience: "Customer success managers at B2B SaaS companies",
    industry: "B2B SaaS",
    notes: "CSMs manage 60 accounts each, churn signals hidden in support tickets and usage data. Need weekly risk list with reasons and suggested next action, CRM integration later.",
    blurb: "Weekly churn-risk list with reasons and next actions.",
  },
  {
    domain: "Productivity",
    idea: "AI Meeting Assistant",
    audience: "Product Managers in remote teams",
    industry: "SaaS",
    notes: "Remote PMs lose decisions and action items across calls. Need transcript, decision log, action owners and due dates, with evidence links back to what was said.",
    blurb: "Notes, decisions and actions from every call.",
  },
];

function Icon({ name, size = 20 }) {
  const paths = {
    flame: <path d="M12 3c1 3-2 4.5-2 7a2 2 0 0 0 4 0c0-1-.5-1.8-.5-1.8S16 10 16 13a4.5 4.5 0 0 1-9 0c0-4 4-6 5-10Z" />,
    compass: <><circle cx="12" cy="12" r="9" /><path d="m15 9-1.8 4.2L9 15l1.8-4.2L15 9Z" /></>,
    pen: <path d="M4 20h4L19.5 8.5a2.1 2.1 0 0 0-3-3L5 17v3Z M13.5 6.5l3 3" />,
    code: <path d="m8 8-4 4 4 4 M16 8l4 4-4 4 M13.5 5l-3 14" />,
    rocket: <path d="M12 15c5-3 7-8 7-12-4 0-9 2-12 7l-2 5 5-2Z M9 12l3 3 M5 15c-1.5.5-2.5 2-3 4 2-.5 3.5-1.5 4-3" />,
    shield: <path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Z M9 12l2 2 4-4" />,
    check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
    download: <path d="M12 4v11 M7 11l5 5 5-5 M5 20h14" />,
    spark: <path d="M12 3v4 M12 17v4 M3 12h4 M17 12h4 M6 6l2.5 2.5 M15.5 15.5 18 18 M18 6l-2.5 2.5 M8.5 15.5 6 18" />,
  };
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
  );
}

function summaryMarkdown(r) {
  const s = r.summary;
  if (!s) return "";
  let md = `## Executive summary\n\n- **Problem:** ${s.problem || ""}\n- **Solution:** ${s.solution || ""}\n- **Primary metric + baseline:** ${s.primaryMetric || ""}\n- **Timeline:** ${s.timeline || ""}\n- **Top risks:** ${(s.topRisks || []).join("; ")}\n- **Decision needed:** ${s.decisionNeeded || ""}\n\n`;
  return md;
}
function hasScore(r) { return typeof r?.reviewer?.score === "number"; }
function openIssuesOf(r) {
  if (Array.isArray(r.openIssues)) return r.openIssues;
  // Score unavailable (reviewer failed): its gap is always an open issue.
  if (r.reviewer && !hasScore(r)) return r.reviewer.gaps || ["Score unavailable — review manually."];
  // Older results: derive from reviewer gaps when a revision was attempted.
  return r.meta?.revision?.attempted ? (r.reviewer?.gaps || []) : [];
}
function decisionMarkdown(r) {
  const d = r.decisionPack; if (!d) return "";
  let md = `## Evidence vs assumptions\n\n### Evidence (reported in input, not independently verified)\n${(d.evidence||[]).map(x=>`- ${x.claim} — Source: ${x.source}; ${x.status}`).join("\n")}\n\n### Assumptions to validate\n${(d.assumptions||[]).map(x=>`- ${x.claim}\n  - Validate: ${x.validation} Owner: ${x.owner}.`).join("\n")}\n\n`;
  md += `## Traceability: problem → feature → metric → acceptance\n\n| ID | User problem | Feature | Success metric | Acceptance | Status |\n|---|---|---|---|---|---|\n${(d.traceability||[]).map(x=>`| ${x.id} | ${String(x.problem).replaceAll("|","/")} | ${String(x.feature).replaceAll("|","/")} | ${String(x.metric).replaceAll("|","/")} | ${x.acceptanceId} | ${x.status} |`).join("\n")}\n\n`;
  md += `## Testable acceptance criteria\n\n${(d.acceptanceCriteria||[]).map(x=>`- **${x.id} (${x.feature})** ${x.criterion} [${x.measurable?"measurable":"add numeric threshold"}; ${x.source}]`).join("\n")}\n\n${d.acceptanceQuality?.note||""}\n\n`;
  const q=d.scoreRubric;
  if(q) md += `## How the Reviewer score is calculated\n\n${q.method}\n\n${q.categories.map(x=>`- **${x.name}:** ${x.checks}`).join("\n")}\n\nHard caps:\n${q.caps.map(x=>`- ${x}`).join("\n")}\n\n${q.interpretation}\n\n${q.validation}\n\n`;
  return md;
}

function guidanceOf(r) { return r.guidancePack || buildGuidancePack(); }
function guidanceMarkdown(r) {
  const g = guidanceOf(r);
  let md = `## ${g.integrations.title}\n\n${g.integrations.disclaimer}\n\n`;
  md += g.integrations.tools.map((t) => `- **${t.name}:** ${t.action} Check: ${t.check}`).join("\n") + "\n\n";
  md += `## Non-functional requirements (NFR) checklist\n\nConfirm a numeric target, owner and test/evidence for each row — placeholders are not measured results.\n\n| Area | Confirm | Owner |\n|---|---|---|\n`;
  md += g.nfrChecklist.map((x) => `| ${x.area} | ${x.confirm.replaceAll("|", "/")} | ${x.owner} |`).join("\n") + "\n\n";
  md += `## ${g.evalMetrics.title}\n\n${g.evalMetrics.intro}\n\n` + g.evalMetrics.items.map((x) => `- ${x}`).join("\n") + "\n\n";
  md += `## ${g.compliance.title}\n\n${g.compliance.disclaimer}\n\n### GDPR checklist\n` + g.compliance.gdpr.map((x) => `- ${x}`).join("\n");
  md += `\n\n### EU AI Act checklist\n` + g.compliance.euAiAct.map((x) => `- ${x}`).join("\n") + "\n\n";
  return md;
}
function guidanceHtml(r) {
  const g = guidanceOf(r);
  let h = `<h2>${escapeHtml(g.integrations.title)}</h2><p>${escapeHtml(g.integrations.disclaimer)}</p><ul>${g.integrations.tools.map((t) => `<li><strong>${escapeHtml(t.name)}:</strong> ${escapeHtml(t.action)} Check: ${escapeHtml(t.check)}</li>`).join("")}</ul>`;
  h += `<h2>Non-functional requirements (NFR) checklist</h2><p>Confirm a numeric target, owner and test/evidence for each row — placeholders are not measured results.</p><table border="1" cellspacing="0" cellpadding="6"><tr><th>Area</th><th>Confirm</th><th>Owner</th></tr>${g.nfrChecklist.map((x) => `<tr><td>${escapeHtml(x.area)}</td><td>${escapeHtml(x.confirm)}</td><td>${escapeHtml(x.owner)}</td></tr>`).join("")}</table>`;
  h += `<h2>${escapeHtml(g.evalMetrics.title)}</h2><p>${escapeHtml(g.evalMetrics.intro)}</p><ul>${g.evalMetrics.items.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`;
  h += `<h2>${escapeHtml(g.compliance.title)}</h2><p>${escapeHtml(g.compliance.disclaimer)}</p><h3>GDPR checklist</h3><ul>${g.compliance.gdpr.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul><h3>EU AI Act checklist</h3><ul>${g.compliance.euAiAct.map((x) => `<li>${escapeHtml(x)}</li>`).join("")}</ul>`;
  return h;
}
function guidanceWiki(r) {
  const g = guidanceOf(r);
  let w = `h2. ${g.integrations.title}\n${g.integrations.disclaimer}\n` + g.integrations.tools.map((t) => `* *${t.name}:* ${t.action} Check: ${t.check}`).join("\n") + "\n\n";
  w += `h2. Non-functional requirements (NFR) checklist\nConfirm a numeric target, owner and test/evidence for each row — placeholders are not measured results.\n||Area||Confirm||Owner||\n` + g.nfrChecklist.map((x) => `|${x.area}|${x.confirm.replaceAll("|", "/")}|${x.owner}|`).join("\n") + "\n\n";
  w += `h2. ${g.evalMetrics.title}\n${g.evalMetrics.intro}\n` + g.evalMetrics.items.map((x) => `* ${x}`).join("\n") + "\n\n";
  w += `h2. ${g.compliance.title}\n${g.compliance.disclaimer}\nh3. GDPR checklist\n` + g.compliance.gdpr.map((x) => `* ${x}`).join("\n") + `\nh3. EU AI Act checklist\n` + g.compliance.euAiAct.map((x) => `* ${x}`).join("\n") + "\n\n";
  return w;
}
function jiraStories(r) {
  const ac = r.decisionPack?.acceptanceCriteria || [];
  if (ac.length) return ac.map((x) => ({ summary: `${x.id}: ${x.feature}`, description: `${x.criterion}\n\nSource: ${x.source}. Confirm numeric threshold, owner and estimate before sprint planning.`, type: "Story", labels: "prdforge" }));
  const rows = (r.phases || []).flatMap((p) => p.rows.map((row) => ({ summary: `${p.phase}: ${row.topic}`, description: row.response, type: "Story", labels: "prdforge" })));
  if (rows.length) return rows;
  return (r.sections || []).map((x) => ({ summary: x.heading, description: x.body, type: "Story", labels: "prdforge" }));
}
function toJiraText(r) {
  return jiraStories(r).map((x) => `Summary: ${x.summary}\nIssue Type: ${x.type}\nLabels: ${x.labels}\nDescription:\n${x.description}`).join("\n\n---\n\n") + "\n";
}
function csvCell(x) { return `"${String(x ?? "").replaceAll('"', '""')}"`; }
function toJiraCsv(r) {
  return ["Summary,Description,Issue Type,Labels", ...jiraStories(r).map((x) => [x.summary, x.description, x.type, x.labels].map(csvCell).join(","))].join("\n") + "\n";
}
function toMarkdown(r) {
  let md = `# ${r.title || "PRD"}\n\n`;
  if (r.reviewer) md += hasScore(r) ? `**Reviewer score: ${r.reviewer.score}/100**\n\n` : `**Reviewer score: unavailable — review manually**\n\n`;
  md += summaryMarkdown(r);
  const issues = openIssuesOf(r);
  if (issues.length) {
    md += `## Open issues to fix (${issues.length})\n\n${issues.map((g) => `- ${g}`).join("\n")}\n\n`;
  }
  md += decisionMarkdown(r);
  md += guidanceMarkdown(r);
  if (r.phases) {
    md += `## Six essentials\n${ESSENTIALS.map((e) => `- [x] ${e.name}`).join("\n")}\n\n`;
    for (const p of r.phases) {
      md += `## ${p.phase.toUpperCase()}\n\n| Theme | Topic | Key Question | Your Response |\n|---|---|---|---|\n`;
      for (const row of p.rows) md += `| ${row.theme} | ${row.topic} | ${row.question} | ${String(row.response).replaceAll("|", "/").replaceAll("\n", "<br>")} |\n`;
      md += "\n";
    }
  }
  if (r.sections) for (const s of r.sections) md += `## ${s.heading}\n\n${s.body}\n\n`;
  if (r.reviewer) md += hasScore(r)
    ? `## Reviewer score: ${r.reviewer.score}/100\n\nStrengths: ${(r.reviewer.strengths || []).join("; ")}\n\nGaps: ${(r.reviewer.gaps || []).join("; ")}\n`
    : `## Reviewer score: unavailable — review manually\n\nGaps: ${(r.reviewer.gaps || []).join("; ")}\n`;
  return md;
}
function escapeHtml(x) { return String(x ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;"); }
function cellHtml(x) { return escapeHtml(x).replaceAll("\n", "<br>"); }
function toTableHtml(r) {
  let h = `<html><head><meta charset="utf-8"></head><body><h1>${escapeHtml(r.title || "PRD")}</h1>`;
  if (r.reviewer) h += hasScore(r) ? `<p><strong>Reviewer score: ${r.reviewer.score}/100</strong></p>` : `<p><strong>Reviewer score: unavailable — review manually</strong></p>`;
  if (r.summary) {
    const s = r.summary;
    h += `<h2>Executive summary</h2><ul><li><strong>Problem:</strong> ${cellHtml(s.problem)}</li><li><strong>Solution:</strong> ${cellHtml(s.solution)}</li><li><strong>Primary metric + baseline:</strong> ${cellHtml(s.primaryMetric)}</li><li><strong>Timeline:</strong> ${cellHtml(s.timeline)}</li><li><strong>Top risks:</strong> ${cellHtml((s.topRisks || []).join("; "))}</li><li><strong>Decision needed:</strong> ${cellHtml(s.decisionNeeded)}</li></ul>`;
  }
  const issues = openIssuesOf(r);
  if (issues.length) h += `<div style="border:2px solid #b91c1c;background:#fef2f2;padding:12px 16px"><strong>Open issues to fix (${issues.length})</strong><ul>${issues.map((g) => `<li>${escapeHtml(g)}</li>`).join("")}</ul></div>`;
  if (r.decisionPack) { const d=r.decisionPack; h += `<h2>Evidence vs assumptions</h2><h3>Evidence</h3><ul>${(d.evidence||[]).map(x=>`<li>${cellHtml(x.claim)} — ${cellHtml(x.source)}; ${cellHtml(x.status)}</li>`).join("")}</ul><h3>Assumptions to validate</h3><ul>${(d.assumptions||[]).map(x=>`<li>${cellHtml(x.claim)}<br>Validate: ${cellHtml(x.validation)} Owner: ${cellHtml(x.owner)}</li>`).join("")}</ul><h2>Traceability</h2><table border="1" cellspacing="0" cellpadding="6"><tr><th>ID</th><th>Problem</th><th>Feature</th><th>Metric</th><th>Acceptance</th><th>Status</th></tr>${(d.traceability||[]).map(x=>`<tr><td>${cellHtml(x.id)}</td><td>${cellHtml(x.problem)}</td><td>${cellHtml(x.feature)}</td><td>${cellHtml(x.metric)}</td><td>${cellHtml(x.acceptanceId)}</td><td>${cellHtml(x.status)}</td></tr>`).join("")}</table><h2>Acceptance criteria</h2><ul>${(d.acceptanceCriteria||[]).map(x=>`<li><strong>${cellHtml(x.id)}</strong> ${cellHtml(x.criterion)}</li>`).join("")}</ul><h2>How the Reviewer score is calculated</h2><p>${cellHtml(d.scoreRubric?.method)}</p><ul>${(d.scoreRubric?.caps||[]).map(x=>`<li>${cellHtml(x)}</li>`).join("")}</ul><p>${cellHtml(d.scoreRubric?.validation)}</p>`; }
  h += guidanceHtml(r);
  if (r.phases) for (const p of r.phases) {
    h += `<h2>${p.phase}</h2><table border="1" cellspacing="0" cellpadding="6"><tr><th>Theme</th><th>Topic</th><th>Key Question</th><th>Your Response</th></tr>`;
    for (const row of p.rows) h += `<tr><td>${cellHtml(row.theme)}</td><td>${cellHtml(row.topic)}</td><td>${cellHtml(row.question)}</td><td>${cellHtml(row.response)}</td></tr>`;
    h += "</table>";
  }
  if (r.sections) for (const s of r.sections) h += `<h2>${escapeHtml(s.heading)}</h2><p>${cellHtml(s.body)}</p>`;
  if (r.reviewer) h += hasScore(r) ? `<h2>Reviewer score: ${r.reviewer.score}/100</h2>` : `<h2>Reviewer score: unavailable — review manually</h2>`;
  return h + "</body></html>";
}
function toConfluenceWiki(r) {
  let w = `h1. ${r.title || "PRD"}\n\n`;
  if (r.reviewer) w += hasScore(r) ? `*Reviewer score: ${r.reviewer.score}/100*\n\n` : `*Reviewer score: unavailable — review manually*\n\n`;
  if (r.summary) { const x=r.summary; w += `h2. Executive summary\n* *Problem:* ${x.problem||""}\n* *Solution:* ${x.solution||""}\n* *Primary metric + baseline:* ${x.primaryMetric||""}\n* *Timeline:* ${x.timeline||""}\n* *Top risks:* ${(x.topRisks||[]).join("; ")}\n* *Decision needed:* ${x.decisionNeeded||""}\n\n`; }
  const issues=openIssuesOf(r); if(issues.length) w += `h2. Open issues to fix (${issues.length})\n${issues.map(g=>`* ${g}`).join("\n")}\n\n`;
  w += guidanceWiki(r);
  if (r.phases) for (const p of r.phases) { w += `h2. ${p.phase}\n||Theme||Topic||Key Question||Your Response||\n`; for (const row of p.rows) w += `|${String(row.theme).replaceAll("|","/")}|${String(row.topic).replaceAll("|","/")}|${String(row.question).replaceAll("|","/")}|${String(row.response).replaceAll("|","/").replaceAll("\n"," ")}|\n`; w += "\n"; }
  if (r.sections) for (const x of r.sections) w += `h2. ${x.heading}\n${x.body}\n\n`;
  return w;
}
function shortenForView(x,max=420){const t=String(x||"");return t.length<=max?t:`${t.slice(0,max-1).replace(/\s+\S*$/,"")}…`;}
function download(name, content, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Home() {
  const [mode, setMode] = useState("ai");
  const [idea, setIdea] = useState("");
  const [audience, setAudience] = useState("");
  const [industry, setIndustry] = useState("");
  const [notes, setNotes] = useState("");
  const [length, setLength] = useState("standard");
  const [template, setTemplate] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [viewLength, setViewLength] = useState("full");
  const [fixingGap, setFixingGap] = useState("");
  const [fixMsg, setFixMsg] = useState("");
  const [copyMsg, setCopyMsg] = useState("");
  const [result, setResult] = useState(null);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  // Real stage reported by the server over SSE as each agent actually
  // runs — never a timer guess. "Revising" is only shown when the
  // server confirms a revision started (with the draft score).
  const [serverStage, setServerStage] = useState(null);
  const resultRef = useRef(null);
  const AGENT_FOR_STAGE = { discovery: 0, writer: 2, reviewer: 4, "reviewer-retry": 4, "writer-patch": 2, "writer-patch-2": 2, "writer-revision": 2, "writer-revision-2": 2, "reviewer-final": 4, "reviewer-final-retry": 4, "reviewer-final-2": 4, "reviewer-final-2-retry": 4, done: 4 };
  const stage = !busy ? null
    : serverStage
      ? { label: serverStage.label, agent: AGENT_FOR_STAGE[serverStage.stage] ?? 0 }
      : { label: "Starting the forge — waiting for the first agent", agent: 0 };
  useEffect(() => {
    if (!busy) return;
    const t0 = Date.now(); setElapsed(0);
    const id = setInterval(() => setElapsed(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, [busy]);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  useEffect(() => { fetch("/api/usage").then((r) => r.json()).then((d) => setUsage(d.usage)).catch(() => {}); }, []);

  function applyExample(ex) {
    setMode("ai"); setIdea(ex.idea); setAudience(ex.audience); setIndustry(ex.industry); setNotes(ex.notes || "");
    document.getElementById("forge-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  const [checkoutMsg,setCheckoutMsg]=useState("");
  async function buyTestCredit(){
    setCheckoutMsg("Opening Stripe TEST checkout…");
    try{const r=await fetch("/api/checkout",{method:"POST"});const d=await r.json();
      if(d.url){location.href=d.url;}else setCheckoutMsg(d.message||d.error||"Stripe test mode not configured yet.");
    }catch{setCheckoutMsg("Network error opening Stripe TEST checkout.");}
  }
  async function onTemplateFile(e) {
    const file = e.target.files?.[0]; if (!file) return;
    if (file.size > 200000) { setError("Template file is too large. Upload a .txt or .md template under 200 KB, or paste the headings."); return; }
    const text = await file.text(); setTemplate(text.slice(0, 12000)); setTemplateName(file.name);
  }
  async function copyExport(label, text) {
    try { await navigator.clipboard.writeText(text); setCopyMsg(`${label} copied — paste it into ${label}. Copy/download only; no direct ${label} API integration.`); }
    catch { download({ Notion: "prdforge-notion.md", Confluence: "prdforge-confluence.txt", Jira: "prdforge-jira-stories.txt" }[label] || "prdforge-export.txt", text, "text/plain"); setCopyMsg(`${label} copy was blocked, so the file downloaded instead.`); }
  }
  async function fixGap(gap) {
    if (!result || fixingGap) return;
    setFixingGap(gap); setFixMsg("Patching this one gap — no extra PRD credit used…");
    try {
      const r = await fetch("/api/fix-gap", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, idea, audience, industry, notes, length, template, result, gap }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.result) setFixMsg(d.message || "Could not patch that gap. Your PRD is unchanged.");
      else { setResult(d.result); setFixMsg(d.message || "Gap patched. No extra PRD credit used."); }
    } catch { setFixMsg("Network error. Your PRD is unchanged; no PRD credit was used."); }
    setFixingGap("");
  }
  async function generate() {
    setBusy(true); setError(""); setResult(null); setServerStage(null); setFixMsg(""); setCopyMsg(""); setViewLength(length === "short" ? "short" : "full");
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify({ mode, idea, audience, industry, notes, length, template, stream: true }),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("text/event-stream") || !res.body) {
        // Non-streamed response (limit/cap/validation errors are JSON).
        const data = await res.json().catch(() => ({}));
        setError(data.message || data.error || "Something went wrong.");
        if (data.usage) setUsage(data.usage);
      } else {
        // Consume real server stage events (SSE), then the final result.
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let settled = false;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let split;
          while ((split = buffer.indexOf("\n\n")) >= 0) {
            const block = buffer.slice(0, split);
            buffer = buffer.slice(split + 2);
            const event = (block.match(/^event: (.+)$/m) || [])[1];
            const dataLine = (block.match(/^data: (.+)$/m) || [])[1];
            if (!event || !dataLine) continue;
            const data = JSON.parse(dataLine);
            if (event === "stage") setServerStage(data);
            else if (event === "result") {
              settled = true;
              setResult(data.result);
              setUsage(data.usage);
              // Set the httpOnly usage cookie (quota counts success only).
              if (data.completionToken) {
                fetch("/api/usage/confirm", {
                  method: "POST", headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ token: data.completionToken }),
                }).then((r) => r.json()).then((d) => { if (d.usage) setUsage(d.usage); }).catch(() => {});
              }
            } else if (event === "error") {
              settled = true;
              setError(data.message || data.error || "Something went wrong.");
              if (data.usage) setUsage(data.usage);
            }
          }
        }
        if (!settled) setError("Connection closed before your PRD finished. Your free PRD was not used — please try again.");
      }
    } catch { setError("Network error. Please try again."); }
    setBusy(false); setServerStage(null);
  }

  return (
    <main>
      <div className="hero">
        <header className="topbar">
          <p className="eyebrow"><Icon name="flame" size={16} /> PRDForge AI · B2B SaaS · Public beta</p>
          <p className="usage-pill">{usage ? `${usage.remaining} of ${usage.limit} free PRDs left${usage.credits?` · ${usage.credits} test credit${usage.credits===1?"":"s"}`:""}` : "Free beta · 3 PRDs"}</p>
        </header>

        <h1>AI Product Requirements Document (PRD), <em>forged</em> from your idea.</h1>
        <p className="intro">
          A 0-to-1 B2B SaaS (software-as-a-service) platform for product managers and product teams. Think like an AI Product Manager, not just someone prompting a model. A multi-agent forge runs{" "}
          <strong>Discover → Design → Develop → Deploy</strong>, then a Reviewer scores the gaps — and you download a PRD your team can actually build from.
        </p>

        <ol className="pipeline" aria-label="Agent pipeline">
          {AGENTS.map((a, i) => (
            <li key={a.name} className={busy && stage?.agent === i ? "agent active" : "agent"}>
              <span className="agent-icon"><Icon name={a.icon} /></span>
              <span className="agent-name">{a.name}</span>
              <span className="agent-role">{a.role}</span>
              {i < AGENTS.length - 1 && <span className="agent-arrow" aria-hidden="true">→</span>}
            </li>
          ))}
        </ol>

        <section className="essentials" aria-labelledby="essentials-title">
          <div className="essentials-head">
            <div>
              <p className="kicker">The six essentials</p>
              <h2 id="essentials-title">Every AI PRD, checked six ways.</h2>
            </div>
            <div className="skills" aria-label="Skills">
              <span className="skills-label">Skills</span>
              {SKILLS.map((s) => <span key={s} className="skill-pill">{s}</span>)}
            </div>
          </div>
          <div className="essentials-grid">
            {ESSENTIALS.map((e, i) => (
              <article key={e.name} className="essential-card">
                <p className="essential-meta"><span>{String(i + 1).padStart(2, "0")}</span><span className="essential-phase">{e.phase}</span></p>
                <h3>{e.name}</h3>
                <p>{e.text}</p>
              </article>
            ))}
          </div>
          <div className="see-strip">
            <p><strong>See it in action</strong><span>One click fills the form with a real example.</span></p>
            <button type="button" className="cta" onClick={() => applyExample(EXAMPLES[0])}>
              <Icon name="flame" size={18} /> Build an AI Meeting Assistant PRD
            </button>
          </div>
        </section>

        <section className="form-panel" id="forge-form" aria-labelledby="form-title">
          <h2 id="form-title" className="form-title">Forge your PRD</h2>
          <div className="mode-grid" role="group" aria-label="Document type">
            <button type="button" aria-pressed={mode === "ai"} className={mode === "ai" ? "mode-card selected" : "mode-card"} onClick={() => setMode("ai")}>
              <strong>AI PRD · 4D Method</strong>
              <span>Discover, Design, Develop, Deploy table with the six essentials.</span>
            </button>
            <button type="button" aria-pressed={mode === "classic"} className={mode === "classic" ? "mode-card selected" : "mode-card"} onClick={() => setMode("classic")}>
              <strong>Classic PRD · 7 factors</strong>
              <span>Strategic fit, problem, metrics, solution, requirements, risks, out of scope.</span>
            </button>
          </div>

          <ul className="capabilities" aria-label="PM capabilities covered">
            {CAPABILITIES.map((c) => <li key={c}><Icon name="check" size={13} /> {c}</li>)}
          </ul>

          <label htmlFor="idea">Your product / feature</label>
          <input id="idea" value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="e.g. AI Meeting Assistant" />
          <div className="field-grid">
            <div>
              <label htmlFor="audience">Target users</label>
              <input id="audience" value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="e.g. Product Managers" />
            </div>
            <div>
              <label htmlFor="industry">Industry</label>
              <input id="industry" value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="e.g. Financial Services" />
            </div>
          </div>
          <label htmlFor="notes">Or paste notes / transcript</label>
          <textarea id="notes" rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Paste meeting notes, customer notes or a call transcript. Do not paste secrets." />

          <p className="field-label">Length</p>
          <div className="mode-grid" role="group" aria-label="PRD length">
            <button type="button" aria-pressed={length === "standard"} className={length === "standard" ? "mode-card selected" : "mode-card"} onClick={() => setLength("standard")}><strong>Standard PRD</strong><span>Full decision-grade document.</span></button>
            <button type="button" aria-pressed={length === "short"} className={length === "short" ? "mode-card selected" : "mode-card"} onClick={() => setLength("short")}><strong>Short first draft</strong><span>Concise version for a first review — less heavy, faster to read.</span></button>
          </div>
          <label htmlFor="template">Company template (optional)</label>
          <textarea id="template" rows={4} value={template} onChange={(e) => { setTemplate(e.target.value); setTemplateName(""); }} placeholder="Paste your company PRD template headings here, or upload a .txt / .md template below. PRDForge will follow its headings and order where possible." />
          <div className="template-upload">
            <label className="download-pill" htmlFor="template-file">Upload template (.txt / .md)</label>
            <input id="template-file" type="file" accept=".txt,.md,text/plain,text/markdown" onChange={onTemplateFile} />
            {templateName && <span>Using template: {templateName}</span>}
            {template && <button type="button" className="download-pill" onClick={() => { setTemplate(""); setTemplateName(""); }}>Clear template</button>}
          </div>
          <div className="form-actions">
            <button type="button" className="cta cta-large" onClick={generate} disabled={busy} aria-live="polite">
              {busy ? <><span className="ember" aria-hidden="true" /> {stage.label}… {elapsed}s</> : <><Icon name="flame" size={18} /> Generate PRD</>}
            </button>
            {usage && <p className="form-usage">{usage.remaining} of {usage.limit} free PRDs left</p>}
          </div>
          {busy && <p className="fineprint" aria-live="polite">Usually 75–150 seconds with the quality loop. The stage above is reported live by the server as each agent runs. Please keep this tab open — your PRD will appear below and scroll into view.</p>}
          {error && <p className="err" role="alert">{error}</p>}
          <p className="fineprint">Quality loop: if the Reviewer scores a draft below 90, a targeted patch revision rewrites only the flagged rows and the Reviewer re-scores; any gaps that remain are shown as open issues below the score and summary, each with a Fix this gap button. AI output can still hallucinate — verify metrics, market claims and legal points before use. Freemium beta: 3 free PRDs, no card. Stripe TEST checkout €3 per PRD credit (no real charge); live premium planned €3/PRD or €9/month (fair-use limit: 15 PRDs/month on the monthly plan).</p>
        </section>

        <div className="examples" aria-label="Example ideas">
          {EXAMPLES.map((ex) => (
            <button key={ex.idea} type="button" className="example-card" onClick={() => applyExample(ex)}>
              <strong>{ex.idea}</strong>
              <span>{ex.blurb}</span>
              <small>{ex.audience} · {ex.industry}</small>
            </button>
          ))}
        </div>
      </div>

      {result && (
        <section className="result" ref={resultRef} aria-labelledby="result-title">
          <p className="kicker dark">Your forged PRD</p>
          <h2 id="result-title">{result.title}</h2>
          {result.demo && <p className="result-note">Demo mode: sample content, no AI cost. Add an Anthropic (Claude) API key to generate real content.</p>}
          {result.meta && !result.demo && <p className="result-note">Hybrid routing: {result.meta.routing.map((r) => `${r.stage} (${r.tier}: ${r.model})`).join(" → ")} · {result.meta.usage.totalTokens.toLocaleString()} tokens · est. ${result.meta.usage.estimatedCostUsd.toFixed(4)}{result.meta.revision?.succeeded ? ` · ${result.meta.revision.method === "patch" ? "Patch-revised" : "Auto-revised"}${result.meta.revision.attempts > 1 ? ` ${result.meta.revision.attempts} times` : " once"}${result.meta.revision.patchesApplied ? ` (${result.meta.revision.patchesApplied} row${result.meta.revision.patchesApplied === 1 ? "" : "s"} patched)` : ""}${typeof result.meta.revision.initialScore === "number" && typeof result.meta.revision.finalScore === "number" ? `: ${result.meta.revision.initialScore} → ${result.meta.revision.finalScore}/100` : ""}${result.meta.revision.rescoreFailed ? " (re-score unavailable, previous score shown)" : ""}` : result.meta.revision?.attempted ? " · Revision attempted but not kept — see open issues below" : ""}</p>}
          {result.meta?.revision?.succeeded && result.demo && <p className="result-note">Demo simulates the quality loop: draft {result.meta.revision.initialScore}/100 → targeted patch revision → {result.meta.revision.finalScore}/100.</p>}
          <div className="result-score-hero" aria-label="Reviewer score and result options">
            {result.reviewer && (hasScore(result)
              ? <p className="reviewer-score"><span>{result.reviewer.score}</span><small>/100<br />Reviewer score</small></p>
              : <p className="reviewer-score reviewer-unavailable"><span>—</span><small>Score unavailable<br />review manually</small></p>)}
            <div>
              <p><strong>{result.length === "short" ? "Short first-draft PRD" : "Standard PRD"}{result.templateUsed ? " · company template used" : ""}</strong></p>
              <p>Score and summary first. Open issues and fix buttons are below the summary.</p>
              <div className="view-toggle" role="group" aria-label="Result view length">
                <button type="button" aria-pressed={viewLength === "full"} className={viewLength === "full" ? "download-pill selected-pill" : "download-pill"} onClick={() => setViewLength("full")}>Full view</button>
                <button type="button" aria-pressed={viewLength === "short"} className={viewLength === "short" ? "download-pill selected-pill" : "download-pill"} onClick={() => setViewLength("short")}>Short view</button>
              </div>
            </div>
          </div>
          {result.summary && (
            <div className="exec-summary" aria-label="Executive summary">
              <h3>Executive summary</h3>
              <div className="exec-grid">
                <div><h4>Problem</h4><p>{result.summary.problem}</p></div>
                <div><h4>Solution</h4><p>{result.summary.solution}</p></div>
                <div><h4>Primary metric + baseline</h4><p>{result.summary.primaryMetric}</p></div>
                <div><h4>Timeline</h4><p>{result.summary.timeline}</p></div>
                <div><h4>Top risks</h4><ul>{(result.summary.topRisks || []).map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                <div><h4>Decision needed</h4><p>{result.summary.decisionNeeded}</p></div>
              </div>
            </div>
          )}
          {openIssuesOf(result).length > 0 && (
            <div className="open-issues" role="alert">
              <h3>⚠ This PRD has {openIssuesOf(result).length} open issue{openIssuesOf(result).length === 1 ? "" : "s"}</h3>
              <p>{!hasScore(result)
                ? "The Reviewer could not score this PRD, so it has not been quality-checked. Review it manually before building — or regenerate."
                : result.meta?.revision?.attempted && !result.meta?.revision?.succeeded
                ? "The automatic revision could not fix these Reviewer gaps, so the best draft is shown unchanged. Fix one gap below, add evidence, or regenerate."
                : "These Reviewer gaps still remain in the PRD below. Fix one gap below, add evidence, or regenerate."}</p>
              <ol>{openIssuesOf(result).map((g, i) => <li key={i}><span>{g}</span> <button type="button" className="fix-gap-btn" disabled={Boolean(fixingGap)} onClick={() => fixGap(g)}>{fixingGap === g ? "Fixing…" : "Fix this gap"}</button></li>)}</ol>
              <p className="fix-note">Fix this gap patches only the flagged rows/sections and re-scores. It does not regenerate the whole PRD and does not use another PRD credit.</p>
              {fixMsg && <p role="status">{fixMsg}</p>}
            </div>
          )}
          {result.decisionPack && (
            <div className="decision-pack" aria-label="Evidence, traceability and acceptance criteria">
              <h3>Decision pack — evidence, traceability, testability</h3>
              <p className="decision-intro">PRDForge is a quality and decision-support tool, not only a document generator. Check evidence before you build; assumptions are never upgraded into facts.</p>
              <div className="decision-grid">
                <div className="decision-card evidence-card"><h4>✓ Evidence</h4><p className="decision-note">Reported in your input — not independently verified.</p><ul>{result.decisionPack.evidence.map((x,i)=><li key={i}><strong>{x.claim}</strong><span>{x.source} · {x.status}</span></li>)}</ul></div>
                <div className="decision-card assumption-card"><h4>⚠ Assumptions to validate</h4><ul>{result.decisionPack.assumptions.map((x,i)=><li key={i}><strong>{x.claim}</strong><span>Validate: {x.validation} Owner: {x.owner}.</span></li>)}</ul></div>
              </div>
              <h4 className="decision-subhead">Traceability: problem → feature → metric → acceptance</h4>
              <div className="table-wrap"><table><thead><tr><th>ID</th><th>User problem</th><th>Feature</th><th>Success metric</th><th>Acceptance</th><th>Status</th></tr></thead><tbody>{result.decisionPack.traceability.map(x=><tr key={x.id}><td>{x.id}</td><td>{x.problem}</td><td>{x.feature}</td><td>{x.metric}</td><td>{x.acceptanceId}</td><td>{x.status}</td></tr>)}</tbody></table></div>
              <h4 className="decision-subhead">Testable acceptance criteria</h4>
              <p className="decision-note">{result.decisionPack.acceptanceQuality.measurable}/{result.decisionPack.acceptanceQuality.total} measurable. {result.decisionPack.acceptanceQuality.note}</p>
              <ol className="acceptance-list">{result.decisionPack.acceptanceCriteria.map(x=><li key={x.id}><strong>{x.id} · {x.feature}</strong><span>{x.criterion}</span><small>{x.measurable?"Measurable":"Add numeric threshold"} · {x.source}</small></li>)}</ol>
            </div>
          )}
          {(() => { const g = guidanceOf(result); return (
            <div className="decision-pack guidance-pack" aria-label="Integrations, NFR, evaluation and compliance guidance">
              <h3>Guidance pack — integrations, NFRs, eval metrics, GDPR &amp; EU AI Act</h3>
              <p className="decision-intro">Included in every download. Checklists to confirm with owners — not legal advice and not a compliance claim.</p>
              <h4 className="decision-subhead">{g.integrations.title}</h4>
              <p className="decision-note"><strong>{g.integrations.disclaimer}</strong></p>
              <ul className="guidance-list">{g.integrations.tools.map((t) => <li key={t.name}><strong>{t.name}:</strong> {t.action}<span>Check: {t.check}</span></li>)}</ul>
              <h4 className="decision-subhead">Non-functional requirements (NFR) checklist</h4>
              <p className="decision-note">Confirm a numeric target, owner and test/evidence for each row — placeholders are not measured results.</p>
              <div className="table-wrap"><table><thead><tr><th>Area</th><th>Confirm</th><th>Owner</th></tr></thead><tbody>{g.nfrChecklist.map((x) => <tr key={x.area}><td>{x.area}</td><td>{x.confirm}</td><td>{x.owner}</td></tr>)}</tbody></table></div>
              <h4 className="decision-subhead">{g.evalMetrics.title}</h4>
              <p className="decision-note">{g.evalMetrics.intro}</p>
              <ul className="guidance-list">{g.evalMetrics.items.map((x, i) => <li key={i}>{x}</li>)}</ul>
              <h4 className="decision-subhead">{g.compliance.title}</h4>
              <p className="decision-note"><strong>{g.compliance.disclaimer}</strong></p>
              <div className="decision-grid">
                <div className="decision-card"><h4>GDPR checklist</h4><ul>{g.compliance.gdpr.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                <div className="decision-card"><h4>EU AI Act checklist</h4><ul>{g.compliance.euAiAct.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
              </div>
            </div>
          ); })()}
          <div className="download-row">
            <button type="button" className="download-pill" onClick={() => download("prdforge-prd.md", toMarkdown(result), "text/markdown")}><Icon name="download" size={15} /> Markdown</button>
            <button type="button" className="download-pill" onClick={() => download("prdforge-prd.doc", toTableHtml(result), "application/msword")}><Icon name="download" size={15} /> Word</button>
            <button type="button" className="download-pill" onClick={() => download("prdforge-prd.xls", toTableHtml(result), "application/vnd.ms-excel")}><Icon name="download" size={15} /> Excel</button>
            <button type="button" className="download-pill" onClick={() => copyExport("Notion", toMarkdown(result))}>Copy for Notion</button>
            <button type="button" className="download-pill" onClick={() => download("prdforge-notion.md", toMarkdown(result), "text/markdown")}><Icon name="download" size={15} /> Notion Markdown</button>
            <button type="button" className="download-pill" onClick={() => copyExport("Confluence", toConfluenceWiki(result))}>Copy for Confluence</button>
            <button type="button" className="download-pill" onClick={() => download("prdforge-confluence.txt", toConfluenceWiki(result), "text/plain")}><Icon name="download" size={15} /> Confluence wiki</button>
            <button type="button" className="download-pill" onClick={() => copyExport("Jira", toJiraText(result))}>Copy Jira stories</button>
            <button type="button" className="download-pill" onClick={() => download("prdforge-jira.csv", toJiraCsv(result), "text/csv")}><Icon name="download" size={15} /> Jira CSV</button>
            {copyMsg && <span role="status">{copyMsg}</span>}
          </div>
          {result.phases?.map((p) => (
            <div key={p.phase} className="phase-block">
              <div className="phase">{p.phase.toUpperCase()}</div>
              <div className="table-wrap">
                <table><thead><tr><th>Theme</th><th>Topic</th><th>Key Question</th><th>Your Response</th></tr></thead>
                <tbody>{(viewLength === "short" ? p.rows.slice(0, 3) : p.rows).map((r, i) => <tr key={i}><td data-label="Theme">{r.theme}</td><td data-label="Topic">{r.topic}</td><td data-label="Key Question">{r.question}</td><td data-label="Your Response" className="response-cell">{viewLength === "short" ? shortenForView(r.response) : r.response}</td></tr>)}</tbody></table>
              </div>
            </div>
          ))}
          {result.sections?.map((s) => <div key={s.heading} className="result-section"><h3>{s.heading}</h3><p>{viewLength === "short" ? shortenForView(s.body, 520) : s.body}</p></div>)}
          {result.reviewer && (
            <div className="reviewer">
              {hasScore(result)
                ? <p className="reviewer-score"><span>{result.reviewer.score}</span><small>/100<br />Reviewer score</small></p>
                : <p className="reviewer-score reviewer-unavailable"><span>—</span><small>Score unavailable<br />review manually</small></p>}
              <div>
                <p><strong>Strengths</strong></p>
                <ul className="reviewer-list">{(result.reviewer.strengths || []).map((x, i) => <li key={i}>{x}</li>)}</ul>
                <p><strong>Gaps to fix</strong></p>
                <ul className="reviewer-list">{(result.reviewer.gaps || []).map((x, i) => <li key={i}><span>{x}</span> <button type="button" className="fix-gap-btn" disabled={Boolean(fixingGap)} onClick={() => fixGap(x)}>{fixingGap === x ? "Fixing…" : "Fix this gap"}</button></li>)}</ul>{fixMsg && <p role="status">{fixMsg}</p>}
                {result.decisionPack?.scoreRubric && <details className="score-rubric"><summary>How is this score calculated? Is 90/100 proof it is correct?</summary><p>{result.decisionPack.scoreRubric.method}</p><ul>{result.decisionPack.scoreRubric.categories.map(x=><li key={x.name}><strong>{x.name}:</strong> {x.checks}</li>)}</ul><p><strong>Hard caps</strong></p><ul>{result.decisionPack.scoreRubric.caps.map(x=><li key={x}>{x}</li>)}</ul><p>{result.decisionPack.scoreRubric.interpretation}</p><p>{result.decisionPack.scoreRubric.validation}</p></details>}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="features" aria-label="How PRDForge AI works">
        <article className="feature-card">
          <span className="feature-icon"><Icon name="compass" /></span>
          <h2>The 4D Method</h2>
          <p>Discover the problem, Design the solution, Develop the spec, Deploy the launch — one table your whole team can read.</p>
        </article>
        <article className="feature-card">
          <span className="feature-icon"><Icon name="shield" /></span>
          <h2>Decision-support, reviewer-scored</h2>
          <p>Evidence vs assumptions, problem→feature→metric traceability, testable acceptance criteria and a transparent score rubric — checked before stakeholders find the gaps.</p>
        </article>
        <article className="feature-card">
          <span className="feature-icon"><Icon name="download" /></span>
          <h2>Downloads that travel</h2>
          <p>Copy/download into Notion (Markdown), Confluence (wiki markup) and Jira (stories/CSV) — no direct API integrations. Plus Word, Excel, and your company template headings.</p>
        </article>
      </section>


      <section className="workflow" aria-labelledby="guidance-title">
        <p className="kicker dark">Built into every PRD</p>
        <h2 id="guidance-title">Integrations, NFRs, eval metrics &amp; EU compliance guidance</h2>
        <p className="showcase-intro">Every generated PRD carries a guidance pack in the result and in all downloads — checklists with owners to confirm, never invented results or a compliance claim.</p>
        <div className="sample-grid">
          <article className="sample-card"><p className="sample-phase">Handover</p><h3>Notion · Confluence · Jira</h3><ul><li>Copy for Notion or download Markdown; copy Confluence wiki markup or download it.</li><li>Copy Jira stories or download a Jira CSV for the CSV importer.</li><li><strong>Copy/download only — no direct API integration</strong>, no OAuth, nothing sent to those tools.</li></ul></article>
          <article className="sample-card"><p className="sample-phase">Build quality</p><h3>Non-functional requirements (NFRs)</h3><ul><li>Performance (p95), availability SLO, load, recovery RTO/RPO, security, accessibility (WCAG), observability, cost ceiling, support SLA.</li><li>Each row needs a numeric target, owner and test — placeholders are labelled to confirm.</li></ul></article>
          <article className="sample-card"><p className="sample-phase">AI quality</p><h3>Evaluation metrics guidance</h3><ul><li>Precision/recall/F1 for classification, recall@k vs the random baseline for ranking, faithfulness/hallucination for generation, safety failure rates.</li><li>Golden set, human-vs-judge agreement, slice analysis, numeric release gate and live drift monitoring.</li></ul></article>
          <article className="sample-card"><p className="sample-phase">EU readiness</p><h3>GDPR &amp; EU AI Act checklist</h3><ul><li>GDPR: roles, lawful basis, minimisation, retention, DPA/subprocessors, DPIA trigger.</li><li>EU AI Act: provider vs deployer, prohibited/high-risk screen, AI transparency, human oversight.</li><li>Checklist for your DPO/legal owner — not legal advice.</li></ul></article>
        </div>
      </section>

      <section className="architecture" aria-labelledby="architecture-title">
        <div className="arch-head">
          <div>
            <p className="kicker">Inside the forge</p>
            <h2 id="architecture-title">How PRDForge AI works</h2>
          </div>
          <p className="arch-intro">Three specialised agents, one quality gate — a fast, cheap model reads your notes, a strong model writes and reviews. Every generation shows its routing, tokens and estimated cost.</p>
        </div>

        <ol className="arch-flow" aria-label="PRDForge AI architecture flow">
          <li className="arch-node arch-input">
            <span className="arch-step">Input</span>
            <span className="arch-icon"><Icon name="pen" size={22} /></span>
            <h3>Your idea or notes</h3>
            <p>Product idea, target users, industry — or paste meeting notes and transcripts.</p>
            <ul className="arch-chips"><li>Idea</li><li>Notes</li><li>Transcript</li></ul>
            <span className="arch-arrow" aria-hidden="true">→</span>
          </li>
          <li className="arch-node">
            <span className="arch-step">Agent 1 · Discovery</span>
            <span className="arch-icon"><Icon name="compass" size={22} /></span>
            <h3>Discovery agent</h3>
            <p className="arch-model">Claude Haiku · fast &amp; cheap</p>
            <p>Extracts the brief and separates <strong>evidence</strong> from <strong>assumptions</strong>, so invented facts are labelled, not hidden.</p>
            <span className="arch-arrow" aria-hidden="true">→</span>
          </li>
          <li className="arch-node arch-strong">
            <span className="arch-step">Agent 2 · Writer</span>
            <span className="arch-icon"><Icon name="flame" size={22} /></span>
            <h3>Writer agent</h3>
            <p className="arch-model">Claude Sonnet · strong</p>
            <p>Forges the full document: <strong>Discover → Design → Develop → Deploy</strong>, or the Classic PRD seven factors.</p>
            <ul className="arch-chips"><li>4D table</li><li>Six essentials</li><li>Classic 7 factors</li></ul>
            <span className="arch-arrow" aria-hidden="true">→</span>
          </li>
          <li className="arch-node arch-strong">
            <span className="arch-step">Agent 3 · Reviewer</span>
            <span className="arch-icon"><Icon name="shield" size={22} /></span>
            <h3>Reviewer agent</h3>
            <p className="arch-model">Claude Sonnet · strong</p>
            <p>Scores the PRD out of 100 against a strict rubric. <strong>Below 90, a targeted patch revision</strong> rewrites only the flagged rows and the Reviewer re-scores.</p>
            <span className="arch-arrow" aria-hidden="true">→</span>
          </li>
          <li className="arch-node arch-output">
            <span className="arch-step">Output</span>
            <span className="arch-icon"><Icon name="download" size={22} /></span>
            <h3>Downloads your team can use</h3>
            <p>Share-ready files for stakeholders, planning and docs — plus user stories to hand to engineering.</p>
            <ul className="arch-chips"><li>Notion copy/.md</li><li>Confluence copy/wiki</li><li>Jira copy/CSV</li><li>Word</li><li>Excel</li></ul>
          </li>
        </ol>

        <p className="arch-loop">
          <span className="arch-loop-arrow" aria-hidden="true">↩</span>
          <span><strong>Quality loop:</strong> draft below 90/100 gets a targeted patch revision of the flagged rows, then is re-scored — before you ever see it. Any gaps that remain are listed below the score and summary, never hidden, each with a Fix this gap button.</span>
        </p>

        <ul className="arch-guardrails" aria-label="Guardrails">
          <li><Icon name="check" size={14} /> 3 free PRDs in beta</li>
          <li><Icon name="check" size={14} /> Cost per PRD logged</li>
          <li><Icon name="check" size={14} /> Assumptions marked</li>
          <li><Icon name="check" size={14} /> Human verifies before building</li>
        </ul>
      </section>

      <section className="showcase" aria-labelledby="showcase-title">
        <p className="kicker dark">Sample output</p>
        <h2 id="showcase-title">See what PRDForge generates</h2>
        <p className="showcase-intro">A sample AI PRD for an <strong>AI Meeting Assistant</strong> — the same example you can run yourself above. Your real PRD is generated from your idea and notes.</p>
        <div className="sample-grid">
          <article className="sample-card">
            <p className="sample-phase">01 · Discover</p>
            <h3>User problems first</h3>
            <ul>
              <li>PMs lose decisions and action items across remote calls.</li>
              <li>Notes are inconsistent; follow-ups slip for days.</li>
              <li>AI opportunity: capture, summarise, assign — with evidence.</li>
            </ul>
            <p className="sample-essential">Essential: User problems</p>
          </article>
          <article className="sample-card">
            <p className="sample-phase">02 · Design</p>
            <h3>Product features</h3>
            <ul>
              <li>Live transcript, decision log, action owners and due dates.</li>
              <li>Smallest lovable feature set, in priority order.</li>
              <li>Master prompt with variables and safety rules.</li>
            </ul>
            <p className="sample-essential">Essential: Product features</p>
          </article>
          <article className="sample-card">
            <p className="sample-phase">03 · Develop</p>
            <h3>AI requirements + metrics + failures</h3>
            <ul>
              <li>Model, data, latency and cost guardrails per feature.</li>
              <li>Success: actions captured, time saved, weekly active teams.</li>
              <li>Failure: wrong owner, invented decision, private content leak.</li>
              <li>Evaluation set and fallbacks before launch.</li>
            </ul>
            <p className="sample-essential">Essentials: AI requirements · Success metrics · Failure scenarios</p>
          </article>
          <article className="sample-card">
            <p className="sample-phase">04 · Deploy</p>
            <h3>Rollout strategy</h3>
            <ul>
              <li>Private beta with five PMs, one PRD each.</li>
              <li>Feedback loop, quality checks, then public launch.</li>
              <li>Pricing test only after willingness to pay is proven.</li>
            </ul>
            <p className="sample-essential">Essential: Rollout strategy</p>
          </article>
        </div>
        <div className="sample-meta">
          <p className="sample-score"><span>83</span><small>/100 sample<br />Reviewer score</small></p>
          <p>Reviewer strengths and gaps are listed with every PRD, so you know what to fix before stakeholders ask.</p>
          <p className="sample-downloads">Download as <strong>Markdown</strong> · <strong>Word</strong> · <strong>Excel</strong></p>
        </div>

        <div className="domain-examples">
          <p className="kicker dark">Try your domain</p>
          <h3>Click an example — we fill the form for you</h3>
          <p className="domain-intro">These are example <strong>inputs</strong> from domains we quality-tested, not pre-written outputs. Click one, check the filled form, press Generate — your PRD is forged live, with the targeted patch-revision quality loop.</p>
          <div className="domain-grid">
            {DOMAIN_EXAMPLES.map((ex) => (
              <button key={ex.domain} type="button" className="domain-card" onClick={() => applyExample(ex)} aria-label={`Fill the generator with the ${ex.domain} example: ${ex.idea}`}>
                <span className="domain-tag">{ex.domain}</span>
                <strong>{ex.idea}</strong>
                <span>{ex.blurb}</span>
                <small>{ex.audience} · {ex.industry}</small>
                <span className="domain-cta">Use this example →</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="workflow" aria-labelledby="workflow-title">
        <p className="kicker dark">For product managers</p>
        <h2 id="workflow-title">How it fits a PM's week</h2>
        <ol className="workflow-steps">
          <li><strong>Paste your notes</strong><span>Discovery calls, customer notes or a rough idea — evidence stays separate from assumptions.</span></li>
          <li><strong>Agents draft the AI PRD</strong><span>Discover, Design, Develop and Deploy run in sequence, covering the six essentials.</span></li>
          <li><strong>Reviewer flags, Writer revises</strong><span>Below 90/100 the flagged rows are patch-revised and re-scored before you see it; remaining gaps show as open issues below the summary, each with a Fix this gap button.</span></li>
          <li><strong>Download and share</strong><span>Word for stakeholders, Excel for planning, Markdown for your docs.</span></li>
          <li><strong>Iterate with feedback</strong><span>Bring comments back, regenerate, and watch the reviewer score move.</span></li>
        </ol>
        <div className="final-cta">
          <div>
            <h3>Forge your first AI PRD</h3>
            <p>Freemium SaaS beta — 3 free PRDs, no card required. Premium coming soon: €3 per PRD or €9/month (fair-use limit: 15 PRDs/month). Stripe checkout is in test mode during beta — no real charge, no paying users yet. AI output can hallucinate; verify before you build.</p>
          </div>
          <button type="button" className="cta cta-large" onClick={() => document.getElementById("forge-form")?.scrollIntoView({ behavior: "smooth", block: "center" })}>
            <Icon name="flame" size={18} /> Generate my PRD
          </button>
        </div>
      </section>

      <section className="workflow" aria-labelledby="pricing-title">
        <p className="kicker dark">Pricing — Stripe TEST mode</p>
        <h2 id="pricing-title">€3 per PRD credit (test checkout)</h2>
        <p><strong>TEST MODE only:</strong> Stripe test card 4242 4242 4242 4242, no real charge. Test payments are <strong>not paid customers or revenue</strong>. Live charging needs German legal/tax checks, login and persistent credits first. Planned live pricing: €3/PRD or €9/month (fair-use 15/month).</p>
        <button type="button" className="cta cta-large" onClick={buyTestCredit}>Buy 1 PRD credit — €3 TEST</button>
        {checkoutMsg && <p role="status">{checkoutMsg}</p>}
      </section>

      <footer className="footer">
        <p><Icon name="flame" size={14} /> PRDForge AI — Discover → Design → Develop → Deploy → Reviewer score.</p>
        <p>PRDForge AI is a 0-to-1 B2B SaaS product in public beta · Freemium: 3 free PRDs · Premium coming soon (€3 per PRD or €9/month, fair-use limit 15 PRDs/month) · Stripe test checkout only, no paying users yet. AI output can hallucinate; verify before you build.</p>
        <p className="privacy-note"><strong>Privacy, in plain English:</strong> this is a beta by Mehreen Himani. Your idea and notes are sent to the Anthropic (Claude) API only to generate your PRD, under Anthropic's API terms. This app does not save your idea, notes or generated PRD in a database, files or browser storage after the response — download your PRD to keep it. Server logs record only stage, tokens, latency and estimated cost, never your content. We do not sell your data. Please do not paste secrets, passwords or personal data. One cookie (kept up to 1 year) counts your 3 free PRDs; deleting it resets the count. Questions: <a href="https://github.com/mehreenhimani" target="_blank" rel="noreferrer">github.com/mehreenhimani</a>. Before any charging in Germany, a full Impressum, privacy notice and consumer terms will be checked and published — this beta note is not a substitute.</p>
      </footer>
    </main>
  );
}
