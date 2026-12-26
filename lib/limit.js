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
