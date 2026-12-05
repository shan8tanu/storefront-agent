import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { httpsUrl } from "../../brand/schema";
import type { Env } from "../../env";
import { researchBrands } from "../../research/analyze";
import { json } from "../urls";

function blockedHosts(env: Env, origin: string): string[] {
  const hosts = new Set<string>();
  for (const raw of [env.PUBLIC_BASE_URL, origin]) {
    try {
      hosts.add(new URL(raw).hostname);
    } catch {
      /* ignore */
    }
  }
  return [...hosts];
}

export function registerResearchTools(server: McpServer, env: Env, origin: string) {
  server.registerTool(
    "research_brands",
    {
      title: "Research brand reference sites",
      description: [
        "Fetches 2–8 brand homepage URLs and returns structured design signals (colours, fonts with serif/sans/display/mono, nav, headings, CTAs, announcement) plus a cross-site summary.",
        "Shopify stores include a price band: median and p25–p75 of variant prices from /products.json. The summary lists each site's band on its own, then an overall p25–p75 of those medians (not a catalogue min/max).",
        "summary.tone_hints (max 10) are voice samples from the meta description, h1–h2, announcement and hero/section copy. Cart, search, menu and price chrome is left out.",
        "Use this AFTER your own web search: find 4–8 relevant brands (new-age D2C in the target market + 1–2 category leaders), then pass their homepage URLs here.",
        "Use the findings to inform an ORIGINAL brand — never copy names, logos, taglines or marketing copy from the references.",
        "Optional `focus` steers what to emphasise in the summary (e.g. \"packaging and colour\", \"typography\", \"price positioning\").",
        "Safety: https only; localhost/private/IP and this server's host are rejected; redirects are followed carefully; HTML/CSS size is capped. One site failing (timeout, 403, bot wall) does not fail the whole call.",
        "Keep the call under ~30s; typically 3–6 URLs is enough.",
      ].join(" "),
      annotations: { readOnlyHint: true },
      inputSchema: z.object({
        urls: z
          .array(httpsUrl)
          .min(2)
          .max(8)
          .describe("Homepage URLs of reference brands, e.g. https://gullylabs.com"),
        focus: z
          .string()
          .trim()
          .min(1)
          .max(120)
          .optional()
          .describe('Optional emphasis, e.g. "packaging and colour"'),
      }),
    },
    async ({ urls, focus }) => {
      const result = await researchBrands({
        urls,
        focus,
        blockedHosts: blockedHosts(env, origin),
      });
      return json(result);
    },
  );
}
