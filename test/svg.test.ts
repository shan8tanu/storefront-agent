import { describe, expect, it } from "vitest";
import { sanitizeSvg } from "../src/brand/svg";

describe("sanitizeSvg", () => {
  const wordmark =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 40"><text x="0" y="30" font-family="Fraunces" fill="#1A1A1A">Oonu</text></svg>';

  it("keeps a clean wordmark", () => {
    const r = sanitizeSvg(wordmark);
    expect(r.svg).toContain("<text");
    expect(r.svg).toContain("Oonu");
    expect(r.svg).toContain('viewBox="0 0 200 40"');
  });

  it("drops scripts, event handlers, foreignObject and styles", () => {
    const r = sanitizeSvg(
      '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script><foreignObject><img src="x" onerror="alert(1)"/></foreignObject>' +
        '<style>*{}</style><rect width="10" height="10" onclick="x()"/></svg>',
    );
    expect(r.changed).toBe(true);
    expect(r.svg).toContain("<rect");
    expect(r.svg).not.toMatch(/script|onload|onclick|onerror|foreignObject|style|alert/i);
  });

  it("fails closed on malformed markup: an unclosed unknown element swallows the rest", () => {
    const r = sanitizeSvg('<svg viewBox="0 0 10 10"><foreignObject><img src=x onerror=alert(1)><rect width="1" height="1"/></svg>');
    expect(r.svg).not.toMatch(/img|onerror|alert/);
  });

  it("drops javascript: and external references", () => {
    const r = sanitizeSvg(
      '<svg viewBox="0 0 10 10"><path d="M0 0" fill="url(https://evil.example/x.svg#a)"/><g href="javascript:alert(1)"></g><rect fill="url(#grad)" width="1" height="1"/></svg>',
    );
    expect(r.svg).not.toMatch(/javascript|evil\.example/);
    expect(r.svg).toContain('fill="url(#grad)"');
  });
});
