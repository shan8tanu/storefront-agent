#!/usr/bin/env node
/**
 * Lock or unlock showcase brands in production KV. Locked brands are read-only over MCP
 * (update_brand, build_pdp, update_pdp, create_product, generate_image, set_*_images refuse them).
 * There is deliberately no MCP tool for this: the server is authless, so anyone could unlock.
 *
 *   node scripts/lock-brands.mjs kaapi-club thaila oonu
 *   node scripts/lock-brands.mjs --unlock thaila
 */
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const unlock = args.includes("--unlock");
const ids = args.filter((a) => !a.startsWith("--"));
if (!ids.length) {
  console.error("Usage: node scripts/lock-brands.mjs [--unlock] <brand-id>...");
  process.exit(1);
}

// Runs through the shell so Windows finds npx.cmd. Every argument is a checked slug, a fixed flag or our own temp path.
const wrangler = (...a) => execSync(`npx wrangler ${a.map((x) => `"${x}"`).join(" ")}`, { encoding: "utf8" });
const dir = mkdtempSync(join(tmpdir(), "lock-brands-"));

try {
  for (const id of ids) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(`Not a brand id: ${id}`);
    const key = `brand:${id}`;
    const raw = wrangler("kv", "key", "get", key, "--binding", "BRANDS", "--remote", "--text");
    let brand;
    try {
      brand = JSON.parse(raw);
    } catch {
      throw new Error(`No brand at ${key} (got: ${raw.slice(0, 120)})`);
    }
    if (unlock) delete brand.locked;
    else brand.locked = true;
    const file = join(dir, `${id}.json`);
    writeFileSync(file, JSON.stringify(brand));
    wrangler("kv", "key", "put", key, "--path", file, "--binding", "BRANDS", "--remote");
    console.log(`${id}: ${unlock ? "unlocked" : "locked"} (KV reads can show the old value for up to a minute)`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
