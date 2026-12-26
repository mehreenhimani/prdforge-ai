"use client";
import { useEffect, useState } from "react";

const ESSENTIALS = ["User problems", "Product features", "Success metrics", "AI requirements", "Failure scenarios", "Rollout strategy"];
const SKILLS = ["Product Discovery", "PRD Writing", "AI Strategy"];
const FLOW = ["Discover", "Design", "Develop", "Deploy", "Reviewer score"];

function toMarkdown(r) {
  let md = `# ${r.title || "PRD"}\n\n`;
  if (r.phases) {
    md += `## Six essentials\n${ESSENTIALS.map((e) => `- [x] ${e}`).join("\n")}\n\n`;
    for (const p of r.phases) {
      md += `## ${p.phase.toUpperCase()}\n\n| Theme | Topic | Key Question | Your Response |\n|---|---|---|---|\n`;
      for (const row of p.rows) md += `| ${row.theme} | ${row.topic} | ${row.question} | ${String(row.response).replaceAll("|", "/")} |\n`;
      md += "\n";
    }
  }
  if (r.sections) for (const s of r.sections) md += `## ${s.heading}\n\n${s.body}\n\n`;
  if (r.reviewer) md += `## Reviewer score: ${r.reviewer.score}/100\n\nStrengths: ${(r.reviewer.strengths || []).join("; ")}\n\nGaps: ${(r.reviewer.gaps || []).join("; ")}\n`;
  return md;
}
function toTableHtml(r) {
  let h = `<html><head><meta charset="utf-8"></head><body><h1>${r.title || "PRD"}</h1>`;
  if (r.phases) for (const p of r.phases) {
    h += `<h2>${p.phase}</h2><table border="1" cellspacing="0" cellpadding="6"><tr><th>Theme</th><th>Topic</th><th>Key Question</th><th>Your Response</th></tr>`;
    for (const row of p.rows) h += `<tr><td>${row.theme}</td><td>${row.topic}</td><td>${row.question}</td><td>${row.response}</td></tr>`;
    h += "</table>";
  }
  if (r.sections) for (const s of r.sections) h += `<h2>${s.heading}</h2><p>${s.body}</p>`;
  if (r.reviewer) h += `<h2>Reviewer score: ${r.reviewer.score}/100</h2>`;
  return h + "</body></html>";
}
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
  const [result, setResult] = useState(null);
  const [usage, setUsage] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(-1);

  useEffect(() => { fetch("/api/usage").then((r) => r.json()).then((d) => setUsage(d.usage)).catch(() => {}); }, []);

  async function generate() {
    setBusy(true); setError(""); setResult(null);
    for (let i = 0; i < FLOW.length; i++) { setStep(i); await new Promise((r) => setTimeout(r, 350)); }
    try {
      const res = await fetch("/api/generate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, idea, audience, industry, notes }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.message || data.error || "Something went wrong."); if (data.usage) setUsage(data.usage); }
      else { setResult(data.result); setUsage(data.usage); }
    } catch { setError("Network error. Please try again."); }
    setBusy(false); setStep(-1);
  }

  return (
    <main>
      <p className="pill">PRDForge AI</p>
      <h1>AI Product Requirements Document (PRD)</h1>
      <p className="sub">Think like an AI Product Manager, not just someone prompting a model.</p>
      <div>{ESSENTIALS.map((e) => <span key={e} className="pill">{e}</span>)}</div>
      <div style={{ marginTop: 8 }}>{SKILLS.map((s) => <span key={s} className="pill">{s}</span>)}</div>
      <p className="note">{FLOW.join(" → ")}{usage ? ` · ${usage.remaining} of ${usage.limit} free PRDs left` : ""}</p>

      <section className="card">
        <div className="row">
          <button className={mode === "ai" ? "" : "secondary"} onClick={() => setMode("ai")}>AI PRD · 4D Method</button>
          <button className={mode === "classic" ? "" : "secondary"} onClick={() => setMode("classic")}>Classic PRD · 7 factors</button>
          <button className="secondary" onClick={() => { setMode("ai"); setIdea("AI Meeting Assistant"); setAudience("Product Managers in remote teams"); setIndustry("SaaS"); }}>
            Build an AI Meeting Assistant PRD
          </button>
        </div>
        <label>Your product / feature</label>
        <input value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="e.g. AI Meeting Assistant" />
        <label>Target users</label>
        <input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="e.g. Product Managers" />
        <label>Industry</label>
        <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder="e.g. Financial Services" />
        <label>Or paste notes / transcript</label>
        <textarea rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Paste meeting notes, customer notes or a call transcript. Do not paste secrets." />
        <div className="row" style={{ marginTop: 16 }}>
          <button onClick={generate} disabled={busy}>{busy ? `Running ${FLOW[Math.max(0, step)]}…` : "Generate PRD"}</button>
        </div>
        {error && <p className="err">{error}</p>}
        <p className="note">AI output can hallucinate. Verify metrics, market claims and legal points before use. Free beta: 3 PRDs. Paid plans coming soon (€5 per PRD / €15 per month).</p>
      </section>

      {result && (
        <section className="card">
          <h2>{result.title}</h2>
          {result.demo && <p className="note">Demo mode: sample content, no AI cost. Add an Anthropic (Claude) API key to generate real content.</p>}
          {result.meta && !result.demo && <p className="note">Hybrid routing: {result.meta.routing.map((r) => `${r.stage} (${r.tier}: ${r.model})`).join(" → ")} · {result.meta.usage.totalTokens.toLocaleString()} tokens · est. ${result.meta.usage.estimatedCostUsd.toFixed(4)}</p>}
          <div className="row">
            <button className="secondary" onClick={() => download("prdforge-prd.md", toMarkdown(result), "text/markdown")}>Download Markdown</button>
            <button className="secondary" onClick={() => download("prdforge-prd.doc", toTableHtml(result), "application/msword")}>Download Word</button>
            <button className="secondary" onClick={() => download("prdforge-prd.xls", toTableHtml(result), "application/vnd.ms-excel")}>Download Excel</button>
          </div>
          {result.phases?.map((p) => (
            <div key={p.phase}>
              <div className="phase">{p.phase.toUpperCase()}</div>
              <table><thead><tr><th>Theme</th><th>Topic</th><th>Key Question</th><th>Your Response</th></tr></thead>
              <tbody>{p.rows.map((r, i) => <tr key={i}><td>{r.theme}</td><td>{r.topic}</td><td>{r.question}</td><td>{r.response}</td></tr>)}</tbody></table>
            </div>
          ))}
          {result.sections?.map((s) => <div key={s.heading}><h3>{s.heading}</h3><p>{s.body}</p></div>)}
          {result.reviewer && <div><h3>Reviewer score: {result.reviewer.score}/100</h3>
            <p><strong>Strengths:</strong> {(result.reviewer.strengths || []).join("; ")}</p>
            <p><strong>Gaps:</strong> {(result.reviewer.gaps || []).join("; ")}</p></div>}
        </section>
      )}
    </main>
  );
}
