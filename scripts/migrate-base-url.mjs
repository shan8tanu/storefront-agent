#!/usr/bin/env node
/**
 * Rewrite stored absolute URLs in production KV from the old host to the new one.
 * Scans every key (brand:*, pdp:*, brands:index and anything else), skips non-JSON values
 * such as the cached Shopify token and quota counters, and replaces the old origin inside every
 * string. Writes KV directly, so locked brands are updated too (the lock only guards MCP tools).
 *
 *   node scripts/migrate-base-url.mjs            # dry run: print what would change
 *   node scripts/migrate-base-url.mjs --apply    # write the changes
 *
 * Override hosts with --from=https://old.example --to=https://new.example.
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const FROM = arg("from", "https://brandforge.msc-test.workers.dev").replace(/\/+$/, "");
const TO = arg("to", "https://storefront-agent.msc-test.workers.dev").replace(/\/+$/, "");
const APPLY = process.argv.includes("--apply");
const SKIP = [/^shopify:/, /^quota:/];

for (const u of [FROM, TO]) if (!/^https:\/\/[a-z0-9.-]+$/.test(u)) throw new Error(`Not a bare https origin: ${u}`);

// Through the shell so Windows finds npx.cmd. Arguments are KV keys we just listed, fixed flags or our own temp path.
const q = (s) => `"${String(s).replace(/"/g, '\\"')}"`;
const wrangler = (...a) =>
  execSync(`npx wrangler ${a.map(q).join(" ")}`, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "ignore"] });

/** Replace FROM at the start of a URL (followed by /, ", end, ? or #), so a longer host is never matched. */
const pattern = new RegExp(`${FROM.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=[/?#]|$)`, "g");

function rewrite(value, path, hits) {
  if (typeof value === "string") {
    if (!pattern.test(value)) return value;
    pattern.lastIndex = 0;
    const next = value.replace(pattern, TO);
    hits.push({ path, before: value, after: next });
    return next;
  }
  if (Array.isArray(value)) return value.map((v, i) => rewrite(v, `${path}[${i}]`, hits));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rewrite(v, path ? `${path}.${k}` : k, hits)]));
  }
  return value;
}

const keys = JSON.parse(wrangler("kv", "key", "list", "--binding", "BRANDS", "--remote")).map((k) => k.name);
const dir = mkdtempSync(join(tmpdir(), "migrate-base-url-"));
let changedKeys = 0;
let changedUrls = 0;

console.log(`${APPLY ? "APPLY" : "DRY RUN"}: ${FROM} -> ${TO}, ${keys.length} keys\n`);
try {
  for (const key of keys) {
    if (SKIP.some((r) => r.test(key))) continue;
    const raw = wrangler("kv", "key", "get", key, "--binding", "BRANDS", "--remote", "--text");
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      if (raw.includes(FROM)) console.log(`! ${key}: not JSON but contains the old host; left alone`);
      continue;
    }
    const hits = [];
    const next = rewrite(data, "", hits);
    if (!hits.length) continue;
    changedKeys++;
    changedUrls += hits.length;
    console.log(`${key}: ${hits.length} URL(s)`);
    for (const h of hits) console.log(`  ${h.path || "(value)"}: ${h.before}\n    -> ${h.after}`);
    if (APPLY) {
      const file = join(dir, "value.json");
      writeFileSync(file, JSON.stringify(next));
      wrangler("kv", "key", "put", key, "--path", file, "--binding", "BRANDS", "--remote");
      console.log("  written");
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

console.log(`\n${changedKeys} key(s), ${changedUrls} URL(s) ${APPLY ? "rewritten" : "would change. Run with --apply to write."}`);
if (APPLY) console.log("KV reads can show the old values for up to a minute.");
