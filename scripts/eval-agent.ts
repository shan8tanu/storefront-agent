/**
 * Optional agent eval: runs 3 briefs in different categories through the Claude API with this MCP server
 * connected (MCP connector), in autopilot, then audits the brands they create, records what happened, and
 * archives those brands so they don't pile up on the demo store.
 *
 * Never required. It only runs when ANTHROPIC_API_KEY is set (each brief costs real money: expect a few
 * dollars per brief at Claude Opus 5.5 prices, plus Workers AI images and Browser Run time).
 *
 *   npm run eval:agent                  # 3 briefs, writes evals/runs/<date>.md, archives the new brands
 *   npm run eval:agent -- --briefs 1    # only the first brief
 *   npm run eval:agent -- --keep        # leave the new brands live (no archive)
 *   npm run eval:agent -- --dry-run     # check setup (key, MCP endpoint, .dev.vars) without calling Claude
 *
 * Archiving (needs .dev.vars with the Shopify Admin credentials and `wrangler login`): every product of a new
 * brand gets the tag brand:eval and status ARCHIVED; the brand is locked and removed from brands:index.
 */
import Anthropic from "@anthropic-ai/sdk";
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditMarkdown, runAudit, type AuditRow } from "./audit";
import { DEFAULT_BASE, McpHttp } from "./lib/mcp";

const MODEL = "claude-opus-5-5";
const MCP_NAME = "storefront-agent";
const MAX_REQUESTS_PER_BRIEF = 40;

export const BRIEFS = [
  "Just build me a premium tea brand for India, end to end on autopilot. One hero product I can buy.",
  "Create a brand of handmade soy candles for young professionals in Mumbai, end to end. Pick everything yourself and send me the links when it's done.",
  "Build a skincare brand for men in their 20s in India on autopilot, from research to a product page with working checkout. One hero product.",
];

// Nobody answers during an eval, so say so up front; the playbook still decides everything else.
const SYSTEM = [
  "You are running unattended in an automated evaluation. Nobody will reply to questions, so do not ask any: use autopilot mode and make every decision yourself.",
  "Call brand_playbook first and follow it to the end, including review_page and fixing copy_warnings.",
].join(" ");

interface BriefResult {
  brief: string;
  seconds: number;
  requests: number;
  stopReasons: string[];
  toolCalls: Record<string, number>;
  toolErrors: { tool: string; message: string }[];
  webSearches: number;
  imagesGenerated: number;
  tokens: { input: number; output: number; cacheRead: number; cacheWrite: number };
  newBrands: string[];
  audit: AuditRow[];
  finalText: string;
  error?: string;
}

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
};
const flag = (name: string) => process.argv.includes(`--${name}`);

function readDevVars(): Record<string, string> {
  if (!existsSync(".dev.vars")) return {};
  return Object.fromEntries(
    readFileSync(".dev.vars", "utf8")
      .split(/\r?\n/)
      .filter((l) => /^[A-Z_]+=/.test(l))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
      }),
  );
}

async function listBrandIds(mcp: McpHttp): Promise<string[]> {
  return (await mcp.tool<{ brands: { id: string }[] }>("list_brands")).brands.map((b) => b.id);
}

async function runBrief(client: Anthropic, mcp: McpHttp, base: string, brief: string): Promise<BriefResult> {
  const result: BriefResult = {
    brief,
    seconds: 0,
    requests: 0,
    stopReasons: [],
    toolCalls: {},
    toolErrors: [],
    webSearches: 0,
    imagesGenerated: 0,
    tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    newBrands: [],
    audit: [],
    finalText: "",
  };
  const before = new Set(await listBrandIds(mcp));
  const started = Date.now();
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content: brief }];
  const toolNames = new Map<string, string>();
  let nudged = false;

  try {
    while (result.requests < MAX_REQUESTS_PER_BRIEF) {
      result.requests++;
      const params = {
        model: MODEL,
        max_tokens: 64000,
        system: SYSTEM,
        thinking: { type: "adaptive" },
        output_config: { effort: "high" },
        // MCP connector + refusal fallback (routes a declined request to another model inside the same call).
        betas: ["mcp-client-2025-11-20", "server-side-fallback-2026-07-01"],
        fallbacks: "default",
        mcp_servers: [{ type: "url", url: `${base}/mcp`, name: MCP_NAME }],
        tools: [
          { type: "mcp_toolset", mcp_server_name: MCP_NAME },
          { type: "web_search_20260209", name: "web_search", max_uses: 8 },
        ],
        messages,
      };
      // Streaming keeps long agentic turns clear of HTTP timeouts.
      const response = await client.beta.messages
        .stream(params as unknown as Anthropic.Beta.Messages.MessageCreateParamsStreaming)
        .finalMessage();

      const u = response.usage;
      result.tokens.input += u.input_tokens;
      result.tokens.output += u.output_tokens;
      result.tokens.cacheRead += u.cache_read_input_tokens ?? 0;
      result.tokens.cacheWrite += u.cache_creation_input_tokens ?? 0;
      result.stopReasons.push(String(response.stop_reason));

      for (const block of response.content as unknown as Record<string, unknown>[]) {
        if (block.type === "mcp_tool_use") {
          const name = String(block.name);
          toolNames.set(String(block.id), name);
          result.toolCalls[name] = (result.toolCalls[name] ?? 0) + 1;
        } else if (block.type === "mcp_tool_result") {
          const tool = toolNames.get(String(block.tool_use_id)) ?? "unknown";
          const text = ((block.content as { type: string; text?: string }[] | undefined) ?? []).map((c) => c.text ?? "").join(" ");
          if (block.is_error) result.toolErrors.push({ tool, message: text.slice(0, 240) });
          else if (tool === "generate_image") result.imagesGenerated++;
        } else if (block.type === "server_tool_use" && block.name === "web_search") {
          result.webSearches++;
        } else if (block.type === "text") {
          result.finalText = String(block.text);
        }
      }

      // Keep the full content (thinking, tool blocks) so a paused turn resumes where it stopped.
      messages.push({ role: "assistant", content: response.content as Anthropic.Beta.BetaContentBlockParam[] });

      if (response.stop_reason === "pause_turn") continue; // server-side loop hit its limit: resume, no new user message
      if (response.stop_reason === "refusal") {
        result.error = `refused (${JSON.stringify(response.stop_details ?? null)})`;
        break;
      }
      if (response.stop_reason === "end_turn" && !result.toolCalls.build_pdp && !nudged) {
        // It stopped before building the page (usually a question despite the system prompt): answer once.
        nudged = true;
        messages.push({ role: "user", content: "Go ahead on autopilot and decide everything yourself. Build it end to end." });
        continue;
      }
      if (response.stop_reason === "max_tokens") {
        messages.push({ role: "user", content: "Continue." });
        continue;
      }
      break;
    }
  } catch (err) {
    result.error = err instanceof Anthropic.APIError ? `API ${err.status}: ${err.message}` : String(err);
  }

  result.seconds = Math.round((Date.now() - started) / 1000);
  result.newBrands = (await listBrandIds(mcp)).filter((id) => !before.has(id));
  if (result.newBrands.length) result.audit = await runAudit({ base, brands: result.newBrands });
  return result;
}

// ---------- archiving the brands an eval created ----------

async function adminToken(vars: Record<string, string>): Promise<string> {
  const res = await fetch(`https://${vars.SHOPIFY_STORE_DOMAIN}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: vars.SHOPIFY_CLIENT_ID,
      client_secret: vars.SHOPIFY_CLIENT_SECRET,
    }),
  });
  if (!res.ok) throw new Error(`Shopify token exchange failed: HTTP ${res.status}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

async function admin<T>(vars: Record<string, string>, token: string, query: string, variables: Record<string, unknown>): Promise<T> {
  const res = await fetch(`https://${vars.SHOPIFY_STORE_DOMAIN}/admin/api/${vars.SHOPIFY_API_VERSION || "2026-10"}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (!res.ok || body.errors?.length || !body.data) throw new Error(`Admin API: ${res.status} ${JSON.stringify(body.errors ?? "")}`);
  return body.data;
}

const wrangler = (...a: string[]) =>
  execSync(`npx wrangler ${a.map((x) => `"${x}"`).join(" ")}`, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

async function archiveBrands(ids: string[]): Promise<string[]> {
  const vars = readDevVars();
  if (!vars.SHOPIFY_CLIENT_ID || !vars.SHOPIFY_CLIENT_SECRET || !vars.SHOPIFY_STORE_DOMAIN) {
    return [`Not archived: .dev.vars has no Shopify Admin credentials. Archive by hand: ${ids.join(", ")}`];
  }
  const notes: string[] = [];
  const token = await adminToken(vars);
  for (const id of ids) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) continue;
    const { products } = await admin<{ products: { nodes: { id: string; handle: string }[] } }>(
      vars,
      token,
      `query($q: String!) { products(first: 20, query: $q) { nodes { id handle } } }`,
      { q: `tag:"brand:${id}"` },
    );
    for (const p of products.nodes) {
      await admin(vars, token, `mutation($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { userErrors { message } } }`, {
        id: p.id,
        tags: ["brand:eval"],
      });
      await admin(vars, token, `mutation($p: ProductUpdateInput!) { productUpdate(product: $p) { userErrors { message } } }`, {
        p: { id: p.id, status: "ARCHIVED" },
      });
    }
    // KV: lock the brand and take it off brands:index (so it leaves the landing page); its pages stay readable.
    const dir = mkdtempSync(join(tmpdir(), "eval-archive-"));
    try {
      const brand = JSON.parse(wrangler("kv", "key", "get", `brand:${id}`, "--binding", "BRANDS", "--remote", "--text"));
      brand.locked = true;
      writeFileSync(join(dir, "brand.json"), JSON.stringify(brand));
      wrangler("kv", "key", "put", `brand:${id}`, "--path", join(dir, "brand.json"), "--binding", "BRANDS", "--remote");
      const index = JSON.parse(wrangler("kv", "key", "get", "brands:index", "--binding", "BRANDS", "--remote", "--text")) as { id: string }[];
      writeFileSync(join(dir, "index.json"), JSON.stringify(index.filter((e) => e.id !== id)));
      wrangler("kv", "key", "put", "brands:index", "--path", join(dir, "index.json"), "--binding", "BRANDS", "--remote");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    notes.push(`Archived ${id}: ${products.nodes.length} product(s) tagged brand:eval and ARCHIVED; brand locked and removed from brands:index.`);
  }
  return notes;
}

// ---------- report ----------

function report(results: BriefResult[], archiveNotes: string[], base: string, when: Date): string {
  const lines = [
    `# Agent eval, ${when.toISOString().slice(0, 10)}`,
    "",
    `Model ${MODEL} (adaptive thinking, effort high) through the Messages API with the MCP connector to ${base}/mcp and web search. Autopilot, unattended.`,
    "",
    "| Brief | Brands created | Time | Requests | Tool calls | Tool errors | Web searches | Images | Tokens in / out | Audit |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...results.map((r) => {
      const calls = Object.values(r.toolCalls).reduce((a, b) => a + b, 0);
      const pass = r.audit.filter((a) => !a.problems.length).length;
      return `| ${r.brief.slice(0, 60)}... | ${r.newBrands.join(", ") || "none"} | ${Math.round(r.seconds / 60)} min | ${r.requests} | ${calls} | ${r.toolErrors.length} | ${r.webSearches} | ${r.imagesGenerated} | ${r.tokens.input + r.tokens.cacheRead + r.tokens.cacheWrite} / ${r.tokens.output} | ${r.audit.length ? `${pass}/${r.audit.length} pass` : "n/a"} |`;
    }),
  ];
  for (const r of results) {
    lines.push("", `## ${r.brief}`, "");
    if (r.error) lines.push(`**Stopped:** ${r.error}`, "");
    lines.push(`Stop reasons: ${r.stopReasons.join(", ")}`, "");
    lines.push("Tool calls: " + (Object.entries(r.toolCalls).map(([k, v]) => `${k} ${v}`).join(", ") || "none"), "");
    if (r.toolErrors.length) lines.push("Tool errors:", ...r.toolErrors.map((e) => `- ${e.tool}: ${e.message}`), "");
    if (r.audit.length) lines.push(auditMarkdown(r.audit, base, when).split("\n").slice(4).join("\n"));
    if (r.finalText) lines.push("Final message (start):", "", `> ${r.finalText.slice(0, 600).replace(/\n+/g, " ")}`, "");
  }
  if (archiveNotes.length) lines.push("", "## Clean-up", "", ...archiveNotes.map((n) => `- ${n}`));
  return `${lines.join("\n")}\n`;
}

// ---------- main ----------

const base = arg("base") ?? DEFAULT_BASE;
const count = Math.min(BRIEFS.length, Math.max(1, Number(arg("briefs") ?? BRIEFS.length)));
const mcp = new McpHttp(base);

if (flag("dry-run")) {
  const ids = await listBrandIds(mcp);
  const vars = readDevVars();
  console.log(
    [
      `MCP endpoint ${base}/mcp reachable: ${ids.length} brands listed.`,
      `ANTHROPIC_API_KEY ${process.env.ANTHROPIC_API_KEY ? "is set" : "is not set (the eval would be skipped)"}.`,
      `.dev.vars Shopify Admin credentials ${vars.SHOPIFY_CLIENT_ID && vars.SHOPIFY_CLIENT_SECRET ? "found (archiving will work)" : "missing (new brands would not be archived)"}.`,
      `Would run ${count} brief(s) with ${MODEL}:`,
      ...BRIEFS.slice(0, count).map((b, i) => `  ${i + 1}. ${b}`),
    ].join("\n"),
  );
} else if (!process.env.ANTHROPIC_API_KEY) {
  console.log("ANTHROPIC_API_KEY is not set, so the agent eval is skipped. It is optional; npm run audit needs no key.");
} else {
  const client = new Anthropic();
  const when = new Date();
  const results: BriefResult[] = [];
  for (const brief of BRIEFS.slice(0, count)) {
    console.log(`Running: ${brief}`);
    const r = await runBrief(client, mcp, base, brief);
    console.log(`  ${r.seconds}s, ${r.requests} requests, brands: ${r.newBrands.join(", ") || "none"}${r.error ? `, stopped: ${r.error}` : ""}`);
    results.push(r);
  }
  const created = results.flatMap((r) => r.newBrands);
  const notes = created.length && !flag("keep") ? await archiveBrands(created) : created.length ? ["--keep: new brands left live."] : [];
  const out = join("evals", "runs", `${when.toISOString().slice(0, 10)}.md`);
  mkdirSync(join("evals", "runs"), { recursive: true });
  writeFileSync(out, report(results, notes, base, when));
  console.log(`Wrote ${out}`);
}
