import { McpServer } from "@modelcontextprotocol/server";
import type { Env } from "../env";
import { registerProductTools } from "./tools/products";

export function createMcpServer(env: Env): McpServer {
  const server = new McpServer({
    name: "brandforge",
    version: "0.1.0",
  });

  server.registerTool(
    "ping",
    {
      title: "Ping",
      description:
        "Health check. Returns 'pong' and the server's current time (ISO 8601, UTC). Use it to confirm the Brand Forge server is reachable.",
    },
    async () => ({
      content: [{ type: "text", text: `pong (server time: ${new Date().toISOString()})` }],
    }),
  );

  registerProductTools(server, env);

  return server;
}
