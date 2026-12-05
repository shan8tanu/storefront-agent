import { describe, expect, it } from "vitest";
import oonu from "./fixtures/brand.oonu.json";
import { Brand } from "../src/brand/schema";
import type { Env } from "../src/env";
import { logoPageHtml } from "../src/images/logo";
import { buildPrompt } from "../src/images/prompts";
import { playbookFor } from "../src/mcp/playbook";
import { paletteContrastWarnings, planSlices, summarise, type PageMetrics, type ReviewFindings } from "../src/review/checks";
import { checkReviewQuota, recordReview, REVIEW_LIMIT_PER_DAY } from "../src/review/review";

const brand = (patch: Record<string, any> = {}) =>
  Brand.parse({ ...structuredClone(oonu), ...patch, id: "oonu", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" });

describe("planSlices", () => {
  it("one slice for a short page", () => {
    expect(planSlices(800)).toEqual([{ y: 0, height: 800 }]);
  });
  it("consecutive slices when the page fits in 3", () => {
    expect(planSlices(3000)).toEqual([
      { y: 0, height: 1200 },
      { y: 1200, height: 1200 },
      { y: 2400, height: 600 },
    ]);
    expect(planSlices(3600)).toHaveLength(3);
  });
  it("top, middle and bottom for a long page", () => {
    expect(planSlices(5980)).toEqual([
      { y: 0, height: 1200 },
      { y: 2390, height: 1200 },
      { y: 4780, height: 1200 },
    ]);
  });
  it("never more than 3 and never past the end", () => {
    for (const h of [1, 1199, 1201, 3601, 10_000, 40_000]) {
      const s = planSlices(h);
      expect(s.length).toBeLessThanOrEqual(3);
      for (const x of s) expect(x.y + x.height).toBeLessThanOrEqual(Math.max(h, 1));
    }
  });
});

describe("paletteContrastWarnings", () => {
  it("passes a palette that holds up", () => {
    expect(paletteContrastWarnings(brand().palette)).toEqual([]);
  });
  it("flags weak pairs with the ratio and where they show", () => {
    const p = { ...brand().palette, muted: "#BBBBBB", bg: "#FFFFFF", surface: "#FAFAFA" };
    const w = paletteContrastWarnings(p);
    expect(w.map((x) => x.pair.split(" ")[0] + "/" + x.pair.split(" ")[3])).toEqual(expect.arrayContaining(["muted/bg", "muted/surface"]));
    expect(w[0].ratio).toBeLessThan(4.5);
    expect(w[0].where).toMatch(/secondary text/);
  });
});

describe("summarise", () => {
  const metrics: PageMetrics = {
    pageHeight: 4000,
    scrollWidth: 375,
    viewportWidth: 375,
    overflowing: [],
    brokenImages: [],
    unloadedImages: [],
    galleryImages: 5,
    sections: 6,
    title: "Jolokia 45",
    addToCart: "enabled",
  };
  const clean: ReviewFindings = { consoleErrors: [], failedRequests: [], blockedRequests: [], metrics, contrast: [], copy: [] };

  it("says so when nothing is wrong", () => {
    expect(summarise(clean, "mobile")).toEqual(["No problems found on mobile. Still look at the screenshots for layout and image quality."]);
  });
  it("lists problems, worst first", () => {
    const s = summarise(
      {
        ...clean,
        consoleErrors: ["TypeError: x is undefined"],
        metrics: { ...metrics, addToCart: "missing", scrollWidth: 420, overflowing: [{ element: "table.cmp", right: 420 }], brokenImages: ["https://x/a.jpg"], sections: 9 },
      },
      "mobile",
    );
    expect(s[0]).toBe("Add to cart button is missing.");
    expect(s[1]).toMatch(/console error.*TypeError/);
    expect(s.join(" ")).toMatch(/Horizontal overflow at 375px: page is 420px wide, widest: table\.cmp/);
    expect(s.join(" ")).toMatch(/9 content sections/);
  });
});

describe("review quota", () => {
  const kv = () => {
    const m = new Map<string, string>();
    return { BRANDS: { get: async (k: string) => m.get(k) ?? null, put: async (k: string, v: string) => void m.set(k, v) } } as unknown as Env;
  };
  it("counts reviews and stops at the daily limit", async () => {
    const env = kv();
    let used = await checkReviewQuota(env);
    expect(used).toBe(0);
    for (let i = 0; i < REVIEW_LIMIT_PER_DAY; i++) used = await recordReview(env, await checkReviewQuota(env));
    expect(used).toBe(REVIEW_LIMIT_PER_DAY);
    await expect(checkReviewQuota(env)).rejects.toThrow(/Daily review limit/);
  });
});

describe("logo reference", () => {
  it("renders the sanitised SVG on white", () => {
    const html = logoPageHtml(brand({ logo: { wordmark: "oonu", svg: '<svg viewBox="0 0 10 10" onload="alert(1)"><rect width="10" height="10"/></svg>' } }));
    expect(html).toContain("<rect");
    expect(html).not.toContain("onload");
    expect(html).toMatch(/html,body\{margin:0;background:#fff\}/);
  });
  it("falls back to the wordmark in the display font, escaped", () => {
    const b = brand({ logo: { wordmark: "<b>Oonu</b>" } });
    const html = logoPageHtml(b);
    expect(html).toContain("&lt;b&gt;Oonu&lt;/b&gt;");
    expect(html).toContain(`font-family:'${b.typography.display.family}'`);
    expect(html).toContain("fonts.googleapis.com");
  });
  it("tells the image model which reference is the logo", () => {
    const b = brand();
    const both = buildPrompt({ brand: b, subject: "a bottle", kind: "packshot", labelText: "oonu", hasReferences: true, hasLogoReference: true });
    expect(both).toMatch(/Keep the product from the first reference image/);
    expect(both).toMatch(/The last reference image is the brand's logo \("oonu"\)\. Print exactly that logo/);
    const logoOnly = buildPrompt({ brand: b, subject: "a bottle", kind: "packshot", hasReferences: false, hasLogoReference: true });
    expect(logoOnly).toMatch(/^The reference image is the brand's logo|The reference image is the brand's logo/);
    expect(logoOnly).not.toMatch(/Keep the product/);
    const none = buildPrompt({ brand: b, subject: "a bottle", kind: "packshot", hasReferences: false });
    expect(none).toMatch(/No text, no logos/);
  });
});

describe("playbook", () => {
  it("reviews the page on both viewports and uses the logo reference, in every mode", () => {
    for (const mode of [undefined, "autopilot", "guided"] as const) {
      const text = playbookFor(mode);
      expect(text, mode).toMatch(/review_page with viewport desktop and with viewport mobile/);
      expect(text, mode).toMatch(/Stop after 2 rounds/);
      expect(text, mode).toMatch(/use_logo_reference: true on the packshot/);
    }
  });
});
