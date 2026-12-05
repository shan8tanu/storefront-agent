#!/usr/bin/env node
/** Call an MCP tool with args from a JSON file (PowerShell-safe). */
import { readFileSync } from "node:fs";

const BASE = process.env.MCP_URL || "https://storefront-agent.msc-test.workers.dev/mcp";
const [tool, file] = process.argv.slice(2);
if (!tool || !file) {
  console.error("Usage: node scripts/mcp-from-json.mjs <tool> <args.json>");
  process.exit(1);
}
const args = JSON.parse(readFileSync(file, "utf8"));

async function rpc(method, params, id = 1) {
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  const dataLine = text.split("\n").map((l) => l.trim()).find((l) => l.startsWith("data: "));
  if (!dataLine) throw new Error(`No SSE data: ${text.slice(0, 400)}`);
  return JSON.parse(dataLine.slice(6));
}

await rpc("initialize", {
  protocolVersion: "2024-11-05",
  capabilities: {},
  clientInfo: { name: "mcp-from-json", version: "1" },
});
const started = Date.now();
const out = await rpc("tools/call", { name: tool, arguments: args }, 2);
console.error(`[${tool} in ${((Date.now() - started) / 1000).toFixed(1)}s]`);
if (out.error) {
  console.error(JSON.stringify(out.error, null, 2));
  process.exit(1);
}
const text = out.result?.content?.find((c) => c.type === "text")?.text;
if (out.result?.isError) {
  console.log(text ?? JSON.stringify(out.result, null, 2));
  process.exit(1);
}
console.log(text ?? JSON.stringify(out.result, null, 2));
