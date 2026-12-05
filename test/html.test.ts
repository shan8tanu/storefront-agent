import { describe, expect, it } from "vitest";
import { esc, formatMoney, percentOff, scriptJson } from "../src/render/html";

describe("formatMoney", () => {
  it("formats INR with Indian grouping, no decimals for whole amounts", () => {
    expect(formatMoney("549.0", "INR")).toBe("₹549");
    expect(formatMoney(149999, "INR")).toBe("₹1,49,999");
    expect(formatMoney("1899.50", "INR")).toBe("₹1,899.50");
  });
});

describe("percentOff", () => {
  it("rounds the discount", () => {
    expect(percentOff("750", "1000")).toBe(25);
    expect(percentOff(1499, 1999)).toBe(25);
  });
  it("is 0 when there is no real compare-at price", () => {
    expect(percentOff("750", null)).toBe(0);
    expect(percentOff("750", undefined)).toBe(0);
    expect(percentOff("750", "750")).toBe(0);
    expect(percentOff("750", "500")).toBe(0);
  });
});

describe("escaping", () => {
  it("esc escapes HTML metacharacters", () => {
    expect(esc(`<a href="x" onclick='y'>&</a>`)).not.toMatch(/[<>"']/);
  });
  it("scriptJson can't close its <script> tag", () => {
    expect(scriptJson({ t: "</script><script>alert(1)</script>" })).not.toContain("</script>");
  });
});
