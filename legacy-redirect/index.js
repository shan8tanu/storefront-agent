/**
 * Legacy redirect for the old address (brandforge.msc-test.workers.dev).
 * Sends every path and query string to the same place on the new host, so old /b/, /img/ and /mcp links keep working.
 * GET and HEAD get 301 (permanent). Other methods get 308, which keeps the method and body; a 301 lets clients turn
 * a POST into a GET, which would break MCP calls to /mcp.
 * Delete this worker after the assignment is submitted: `npx wrangler delete --config legacy-redirect/wrangler.jsonc`.
 */
const NEW_ORIGIN = "https://storefront-agent.msc-test.workers.dev";

export default {
  fetch(request) {
    const url = new URL(request.url);
    const target = NEW_ORIGIN + url.pathname + url.search;
    const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
    return new Response(null, {
      status,
      headers: { Location: target, "Cache-Control": "public, max-age=86400" },
    });
  },
};
