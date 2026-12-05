/** Minimal MCP client over Streamable HTTP for scripts: JSON-RPC POSTs, reads the SSE `data:` line. */

export const DEFAULT_BASE = process.env.STOREFRONT_URL || "https://storefront-agent.msc-test.workers.dev";

export class McpHttp {
  private id = 0;
  private ready: Promise<void> | null = null;
  constructor(readonly base = DEFAULT_BASE) {}

  private async rpc<T>(method: string, params: unknown): Promise<T> {
    const res = await fetch(`${this.base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: ++this.id, method, params }),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`MCP ${method}: HTTP ${res.status} ${text.slice(0, 300)}`);
    const line = text.split("\n").map((l) => l.trim()).find((l) => l.startsWith("data: "));
    const msg = JSON.parse(line ? line.slice(6) : text) as { result?: T; error?: { message: string } };
    if (msg.error) throw new Error(`MCP ${method}: ${msg.error.message}`);
    return msg.result as T;
  }

  private init() {
    this.ready ??= this.rpc("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "storefront-agent-scripts", version: "1" },
    }).then(() => undefined);
    return this.ready;
  }

  /** Calls a tool and parses its first text block as JSON. Throws on isError. */
  async tool<T = Record<string, unknown>>(name: string, args: Record<string, unknown> = {}): Promise<T> {
    await this.init();
    const r = await this.rpc<{ content: { type: string; text?: string }[]; isError?: boolean }>("tools/call", { name, arguments: args });
    const text = r.content.find((c) => c.type === "text")?.text ?? "";
    if (r.isError) throw new Error(`${name}: ${text.slice(0, 300)}`);
    return JSON.parse(text) as T;
  }
}
