import { McpServer } from "@modelcontextprotocol/server";
import type { Env } from "../env";
import { registerBrandTools } from "./tools/brand";
import { registerImageTools } from "./tools/images";
import { registerPageTools } from "./tools/pages";
import { registerProductTools } from "./tools/products";
import { registerPlaybook, SERVER_INSTRUCTIONS } from "./playbook";
import { registerResearchTools } from "./tools/research";
import { registerReviewTools } from "./tools/review";
import { registerProductCard } from "./app";
import { urlsFor } from "./urls";

export function createMcpServer(env: Env, origin: string): McpServer {
  const server = new McpServer(
    { name: "storefront-agent", version: "0.1.0" },
    { instructions: SERVER_INSTRUCTIONS },
  );
  const base = origin || env.PUBLIC_BASE_URL;
  const urls = urlsFor(base);

  server.registerTool(
    "ping",
    {
      title: "Ping",
      description:
        "Health check. Returns 'pong' and the server's current time (ISO 8601, UTC). Use it to confirm the Storefront Agent server is reachable.",
      annotations: { readOnlyHint: true },
    },
    async () => ({
      content: [{ type: "text", text: `pong (server time: ${new Date().toISOString()})` }],
    }),
  );

  registerPlaybook(server);
  registerResearchTools(server, env, base);
  registerBrandTools(server, env, urls);
  registerProductTools(server, env, urls);
  registerPageTools(server, env, urls);
  registerImageTools(server, env, urls, base);
  registerReviewTools(server, env, urls);
  registerProductCard(server, base);

  return server;
}
