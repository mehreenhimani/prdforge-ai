// Free usage limit — durable per-browser signed cookie (26 Dec 2026 fix).
//
// Root cause of the broken counter: usage was stored server-side in a
// JSON file / in-memory map keyed by an anonymous uid cookie. On Vercel
// the filesystem is ephemeral and each request may hit a different
// serverless instance, so counts were lost (server reported 0 used
// after 2 generations, counter stuck at "2 of 3 left").
//
// Fix: the used-count itself travels in an httpOnly cookie, HMAC-signed
// with USAGE_COOKIE_SECRET so a user cannot edit the number down without
// invalidating the signature (invalid signature = treated as 0 used and
// overwritten on next success). The server only increments after a
// successful generation and re-issues the cookie; the UI counter reads
// the same cookie via /api/usage, so both always agree.
//
// Honest tamper limit: deleting cookies / incognito / another browser
// resets the free count. Real enforcement needs login + persistent
// store (next step before charging). Set USAGE_COOKIE_SECRET in Vercel
// env to a long random value; the dev fallback below is only for local
// testing and must not be relied on in production.
import { createHmac, timingSafeEqual } from "crypto";

export const USAGE_COOKIE = "prdforge_usage";
export const FREE_LIMIT = Number(process.env.FREE_GENERATION_LIMIT || 3);

function secret() {
  return process.env.USAGE_COOKIE_SECRET || "prdforge-dev-secret-change-me";
}

function sign(used) {
  return createHmac("sha256", secret()).update(`prdforge-usage:${used}`).digest("base64url");
}

export function makeUsageCookieValue(used) {
  const n = Math.max(0, Math.floor(Number(used) || 0));
  return `${n}.${sign(n)}`;
}

// Returns the verified used-count, or 0 if missing/tampered/malformed.
export function parseUsageCookie(value) {
  if (!value || typeof value !== "string") return 0;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return 0;
  const n = Number(value.slice(0, dot));
  if (!Number.isInteger(n) || n < 0 || n > 100000) return 0;
  const expected = Buffer.from(sign(n));
  const given = Buffer.from(value.slice(dot + 1));
  if (expected.length !== given.length) return 0;
  return timingSafeEqual(expected, given) ? n : 0;
}

export function usageFromUsed(used) {
  const n = Math.max(0, Math.floor(Number(used) || 0));
  return { used: n, limit: FREE_LIMIT, remaining: Math.max(0, FREE_LIMIT - n) };
}

export function usageCookieHeader(used) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${USAGE_COOKIE}=${makeUsageCookieValue(used)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}${secure}`;
}

// ---- Global daily generation cap (spend protection, 26 Dec 2026) ----
// Counts generation ATTEMPTS started today (UTC) in this server
// instance's memory. Honest limits: the counter resets when the
// instance restarts and parallel serverless instances each keep their
// own count, so this slows abuse but does NOT close the cookie-reset
// loophole (deleting cookies/incognito still grants 3 more free PRDs).
// The real spend backstop is the Anthropic Console monthly limit
// ($10/month set by Mehreen). Login + persistent store are required
// before charging. Tune with DAILY_GENERATION_CAP (default 40/day
// per instance ≈ $5/day worst case at ~$0.12/PRD).
export const DAILY_GENERATION_CAP = Math.max(
  1,
  Math.floor(Number(process.env.DAILY_GENERATION_CAP || 40)) || 40
);

function dailyState() {
  const today = new Date().toISOString().slice(0, 10); // UTC date
  if (!globalThis.__prdforgeDaily || globalThis.__prdforgeDaily.date !== today) {
    globalThis.__prdforgeDaily = { date: today, count: 0 };
  }
  return globalThis.__prdforgeDaily;
}

// Reserve one generation slot. Returns { ok, count, cap, date }.
export function reserveDailyGeneration() {
  const s = dailyState();
  if (s.count >= DAILY_GENERATION_CAP) {
    return { ok: false, count: s.count, cap: DAILY_GENERATION_CAP, date: s.date };
  }
  s.count += 1;
  return { ok: true, count: s.count, cap: DAILY_GENERATION_CAP, date: s.date };
}

export function dailyGenerationStatus() {
  const s = dailyState();
  return { count: s.count, cap: DAILY_GENERATION_CAP, date: s.date };
}

// ---- Signed completion token (streaming cookie increment) ----
// With SSE streaming, response headers are sent before generation
// succeeds, so the usage cookie cannot be incremented in the initial
// response. Instead the final stream event carries this short-lived
// signed token proving a successful generation and the new used-count;
// the client posts it to /api/usage/confirm, which sets the httpOnly
// cookie. Replay is harmless: it only ever sets the same count.
export function makeCompletionToken(used) {
  const n = Math.max(0, Math.floor(Number(used) || 0));
  const exp = Date.now() + 10 * 60 * 1000;
  const payload = `${n}.${exp}`;
  const sig = createHmac("sha256", secret()).update(`prdforge-complete:${payload}`).digest("base64url");
  return `${payload}.${sig}`;
}

// Returns the verified used-count, or null if invalid/expired.
export function parseCompletionToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [nRaw, expRaw, sig] = parts;
  const n = Number(nRaw), exp = Number(expRaw);
  if (!Number.isInteger(n) || n < 0 || n > 100000 || !Number.isFinite(exp) || exp < Date.now()) return null;
  const expected = Buffer.from(
    createHmac("sha256", secret()).update(`prdforge-complete:${nRaw}.${expRaw}`).digest("base64url")
  );
  const given = Buffer.from(sig);
  if (expected.length !== given.length) return null;
  return timingSafeEqual(expected, given) ? n : null;
}
