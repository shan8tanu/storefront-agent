import { Hono } from "hono";
import { createMcpHandler } from "agents/mcp/server";
import type { Env } from "./env";
import { createMcpServer } from "./mcp/server";

const app = new Hono<{ Bindings: Env }>();

app.get("/", (c) => {
  const mcpUrl = new URL("/mcp", c.req.url).toString();
  return c.html(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Brand Forge</title>
  <style>
    body { font: 16px/1.6 system-ui, sans-serif; max-width: 40rem; margin: 4rem auto; padding: 0 1.25rem; color: #1a1a1a; }
    code { background: #f2f2f2; padding: 0.15em 0.4em; border-radius: 4px; }
  </style>
</head>
<body>
  <h1>Brand Forge</h1>
  <p>An MCP server that lets Claude act as a brand-building agent: research a category, invent a brand and its design system, create products in Shopify, and publish a shoppable product page.</p>
  <p>MCP endpoint (Streamable HTTP, no auth): <code>${mcpUrl}</code></p>
</body>
</html>`);
});

app.all("/mcp", (c) => {
  const handler = createMcpHandler(() => createMcpServer(c.env));
  return handler(c.req.raw, c.env, c.executionCtx as ExecutionContext);
});

export default app;
