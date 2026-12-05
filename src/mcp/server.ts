import { McpServer } from "@modelcontextprotocol/server";
import type { Env } from "../env";
import { registerBrandTools } from "./tools/brand";
import { registerPageTools } from "./tools/pages";
import { registerProductTools } from "./tools/products";
import { urlsFor } from "./urls";

export function createMcpServer(env: Env, origin: string): McpServer {
  const server = new McpServer({
    name: "brandforge",
    version: "0.1.0",
  });
  const urls = urlsFor(origin || env.PUBLIC_BASE_URL);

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

  registerBrandTools(server, env, urls);
  registerProductTools(server, env, urls);
  registerPageTools(server, env, urls);

  return server;
}
