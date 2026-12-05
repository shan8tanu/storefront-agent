import { describe, expect, it } from "vitest";
import { auditMarkdown, variantImageCheck, type AuditRow } from "../scripts/audit";

const v = (colour: string, image: string | null) => ({ id: "gid://x", title: colour, available: true, options: { Colour: colour, Size: "M" }, image });

describe("variantImageCheck", () => {
  it("doesn't apply without a colour option", () => {
    expect(variantImageCheck({ handle: "h", options: ["Size"], images: [], variants: [] }).applies).toBe(false);
  });
  it("passes when each colour has its own image", () => {
    const r = variantImageCheck({ handle: "h", options: ["Colour", "Size"], images: [], variants: [v("Tan", "https://c/tan.jpg?v=1"), v("Olive", "https://c/olive.jpg")] });
    expect(r).toMatchObject({ applies: true, ok: true, detail: "2 colours, 2 images" });
  });
  it("fails when a colour has no image or colours share one", () => {
    expect(variantImageCheck({ handle: "h", options: ["Colour"], images: [], variants: [v("Tan", "https://c/a.jpg"), v("Olive", null)] })).toMatchObject({ ok: false, detail: "no image for Olive" });
    expect(variantImageCheck({ handle: "h", options: ["Colour"], images: [], variants: [v("Tan", "https://c/a.jpg"), v("Olive", "https://c/a.jpg?v=2")] })).toMatchObject({ ok: false, detail: "colours share an image" });
  });
});

describe("auditMarkdown", () => {
  const row: AuditRow = {
    brand: "oonu", brandName: "Oonu", product: "dhauladhar-crewneck", pdpStatus: 200, pdpMs: 420,
    cart: { ok: true, detail: "msc-test-sj.myshopify.com" }, contrast: { ok: true, detail: "" }, copyWarnings: 0, copyExamples: [],
    sections: { count: 7, saved: 8, ok: true }, images: { count: 7, ok: true }, variantImages: { applies: true, ok: true, detail: "3 colours, 3 images" },
    emDashes: 0, foreignImageHosts: [], weightKb: { html: 51, images: 4962 }, problems: [],
  };
  it("renders one table row per product and a pass count", () => {
    const md = auditMarkdown([row, { ...row, product: "other", emDashes: 2, problems: ["2 em dash(es) on the page"] }], "https://x.example", new Date("2026-12-05T13:20:00Z"));
    expect(md).toContain("1 of 2 product pages pass every check");
    expect(md).toContain("| Oonu | dhauladhar-crewneck | ✓ 200 (420 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 (8 saved) | ✓ 7 | ✓ 3 colours, 3 images | ✓ 0 | ✓ none | 51 KB + 4962 KB |");
    expect(md).toContain("- **Oonu / other:** 2 em dash(es) on the page");
    expect(md).not.toContain("—");
  });
});
