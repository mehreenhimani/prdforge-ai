// Free usage limit storage abstraction.
// Local/dev: JSON file in .data/. NOTE: Vercel's filesystem is ephemeral,
// so before public launch replace this with Vercel KV / Postgres / Supabase
// (same two functions: getUsage, incrementUsage). Login (next step) will
// replace the anonymous cookie id with a real user id.
import fs from "fs";
import path from "path";

const LIMIT = Number(process.env.FREE_GENERATION_LIMIT || 3);
const file = path.join(process.cwd(), ".data", "usage.json");
let memory = {};

function load() {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return memory;
  }
}
function save(data) {
  memory = data;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data));
  } catch {
    // read-only filesystem (e.g. Vercel): memory fallback only
  }
}

export function getUsage(userId) {
  const used = load()[userId] || 0;
  return { used, limit: LIMIT, remaining: Math.max(0, LIMIT - used) };
}

export function incrementUsage(userId) {
  const data = load();
  data[userId] = (data[userId] || 0) + 1;
  save(data);
  return getUsage(userId);
}
