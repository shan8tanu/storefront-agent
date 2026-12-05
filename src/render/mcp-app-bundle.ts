// The MCP Apps client (App class, with its dependencies) as text, served at /assets/mcp-app.js so the
// product card UI loads it from this server's own origin instead of a public CDN.
// wrangler.jsonc has a Text rule for this import, so the default export is the file's source as a string.
// @ts-expect-error: the package's types describe the module's exports, not the Text-module string.
import source from "@modelcontextprotocol/ext-apps/app-with-deps";

export const MCP_APP_JS: string = source as unknown as string;
