import { describe, expect, it } from "vitest";
import { assertSafeUrl } from "../src/research/analyze";

const own = ["storefront-agent.msc-test.workers.dev"];
const reject = (url: string) => () => assertSafeUrl(url, own);

describe("research host blocking (SSRF guard)", () => {
  it("accepts normal https homepages", () => {
    expect(assertSafeUrl("https://gullylabs.com", own).hostname).toBe("gullylabs.com");
    expect(assertSafeUrl("https://www.bluetokaicoffee.com/", own).hostname).toBe("www.bluetokaicoffee.com");
  });

  it("rejects non-https and junk", () => {
    expect(reject("http://gullylabs.com")).toThrow(/https/);
    expect(reject("javascript:alert(1)")).toThrow(/https/);
    expect(reject("file:///etc/passwd")).toThrow(/https/);
    expect(reject("not a url")).toThrow(/valid URL/);
  });

  it("rejects localhost", () => {
    expect(reject("https://localhost/")).toThrow(/localhost/);
    expect(reject("https://LOCALHOST:8787/")).toThrow(/localhost/);
    expect(reject("https://admin.localhost/")).toThrow(/localhost/);
  });

  it("rejects IP literals, including encodings that normalise to an IP", () => {
    expect(reject("https://127.0.0.1/")).toThrow(/IP-literal/);
    expect(reject("https://169.254.169.254/latest/meta-data")).toThrow(/IP-literal/);
    expect(reject("https://10.0.0.1/")).toThrow(/IP-literal/);
    expect(reject("https://[::1]/")).toThrow(/IP-literal/);
    expect(reject("https://2130706433/")).toThrow(/IP-literal/); // decimal 127.0.0.1
    expect(reject("https://0x7f.1/")).toThrow(/IP-literal/);
  });

  it("rejects .local / .internal hosts", () => {
    expect(reject("https://printer.local/")).toThrow(/private/);
    expect(reject("https://metadata.google.internal/")).toThrow(/private/);
  });

  it("rejects this server's own host and credentials in URLs", () => {
    expect(reject("https://storefront-agent.msc-test.workers.dev/mcp")).toThrow(/own host/);
    expect(reject("https://user:pass@gullylabs.com/")).toThrow(/credentials/);
  });
});
