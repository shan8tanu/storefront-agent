import { describe, expect, it } from "vitest";
import oonu from "./fixtures/brand.oonu.json";
import { Brand, BrandFields, BrandPatch, contrastRatio, httpsUrl, Reference, TrustPoint } from "../src/brand/schema";
import { themeCssVars } from "../src/render/theme";

const fields = () => structuredClone(oonu) as Record<string, any>;
const messages = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.error?.issues.map((i) => i.message).join(" | ") ?? "";

describe("contrast rule", () => {
  it("computes WCAG ratios", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    expect(contrastRatio("#FFF", "#FFF")).toBeCloseTo(1, 5);
  });

  it("accepts a real brand", () => {
    expect(BrandFields.safeParse(fields()).success).toBe(true);
  });

  it("rejects low-contrast text on bg", () => {
    const b = fields();
    b.palette.text = "#BBBBBB";
    b.palette.bg = "#FFFFFF";
    const r = BrandFields.safeParse(b);
    expect(r.success).toBe(false);
    expect(messages(r)).toMatch(/text .* on bg .* needs at least 4.5:1/);
  });

  it("rejects low-contrast onPrimary on primary", () => {
    const b = fields();
    b.palette.primary = "#FFD60A";
    b.palette.onPrimary = "#FFFFFF";
    const r = BrandFields.safeParse(b);
    expect(r.success).toBe(false);
    expect(messages(r)).toMatch(/onPrimary/);
  });
});

describe("https-only URLs (stored XSS guard)", () => {
  it("rejects a javascript: reference", () => {
    const r = Reference.safeParse({ url: "javascript:alert(document.cookie)", takeaways: [] });
    expect(r.success).toBe(false);
    expect(messages(r)).toMatch(/https/);
  });

  it("rejects javascript:, data: and http references on a whole brand", () => {
    for (const url of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,<script>alert(1)</script>", "http://example.com"]) {
      const b = fields();
      b.references = [{ url, takeaways: [] }];
      expect(BrandFields.safeParse(b).success, url).toBe(false);
      expect(BrandPatch.safeParse({ references: [{ url }] }).success, url).toBe(false);
    }
  });

  it("accepts https", () => {
    expect(Reference.safeParse({ url: "https://www.nicobar.com" }).success).toBe(true);
    expect(httpsUrl.safeParse("https://cdn.shopify.com/x.jpg").success).toBe(true);
    expect(httpsUrl.safeParse("ftp://example.com").success).toBe(false);
  });
});

describe("icon enum", () => {
  it("accepts named icons only, never emoji", () => {
    expect(TrustPoint.safeParse({ icon: "truck", label: "Ships in 2 days" }).success).toBe(true);
    expect(TrustPoint.safeParse({ icon: "🚚", label: "Ships in 2 days" }).success).toBe(false);
    expect(TrustPoint.safeParse({ icon: "rocket", label: "Fast" }).success).toBe(false);
  });
});

describe("locked flag", () => {
  it("can't be set through create or update inputs", () => {
    const created = BrandFields.parse({ ...fields(), locked: true }) as Record<string, unknown>;
    expect(created.locked).toBeUndefined();
    const patch = BrandPatch.safeParse({ locked: false });
    expect(patch.success && "locked" in patch.data).toBe(false);
  });
});

describe("themeCssVars", () => {
  const brand = Brand.parse({ ...fields(), id: "oonu", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z" });

  it("emits one :root block with the palette and fonts", () => {
    const css = themeCssVars(brand);
    expect(css.startsWith(":root{") && css.endsWith("}")).toBe(true);
    expect(css).toContain(`--bg:${brand.palette.bg}`);
    expect(css).toContain(`--on-primary:${brand.palette.onPrimary}`);
    expect(css).toContain(`--font-display:"${brand.typography.display.family}"`);
  });

  it("can't be broken out of by brand values (fonts and colours are validated upstream)", () => {
    expect(BrandFields.safeParse({ ...fields(), palette: { ...fields().palette, bg: "red;}body{x" } }).success).toBe(false);
    const b = fields();
    b.typography.display.family = 'Inter"}</style><script>';
    expect(BrandFields.safeParse(b).success).toBe(false);
  });
});
