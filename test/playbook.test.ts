import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import oonu from "./fixtures/brand.oonu.json";
import { BrandFields, BrandPatch } from "../src/brand/schema";
import type { Env } from "../src/env";
import { launchMessage, playbookFor, SERVER_INSTRUCTIONS } from "../src/mcp/playbook";
import { createMcpServer } from "../src/mcp/server";

const CHECKPOINTS = ["G1.", "G2.", "G3.", "G4.", "G5.", "G6."];

describe("playbookFor", () => {
  it("full playbook: step 0, both modes, all checkpoints, switching", () => {
    const text = playbookFor();
    expect(text).toContain("0. Choose the mode");
    expect(text).toMatch(/"just build"/);
    expect(text).toMatch(/"help me"/);
    expect(text).toMatch(/ask exactly one short question/);
    for (const g of CHECKPOINTS) expect(text).toContain(g);
    expect(text).toContain("Autopilot:");
    expect(text).toMatch(/"Just finish it"/);
    expect(text).toMatch(/"Wait, let me choose"/);
  });

  it("guided: every checkpoint, no step 0, no autopilot lines", () => {
    const text = playbookFor("guided");
    expect(text.startsWith("You are the brand agent.")).toBe(true);
    expect(text).toContain("Mode: guided.");
    for (const g of CHECKPOINTS) expect(text).toContain(`Checkpoint ${g}`);
    expect(text).not.toContain("0. Choose the mode");
    expect(text).not.toContain("Autopilot:");
    expect(text).toMatch(/Switching:/);
  });

  it("autopilot: no checkpoints and no stops, but the shared steps", () => {
    const text = playbookFor("autopilot");
    expect(text).toContain("Mode: autopilot.");
    for (const g of CHECKPOINTS) expect(text).not.toContain(g);
    expect(text).not.toMatch(/Stop and wait/);
    expect(text).toContain("State your assumptions in one line");
    for (const step of ["1. Brief", "2. Research", "4. Design", "8. Call build_pdp", "9. Finish"]) expect(text).toContain(step);
    expect(text).toMatch(/Switching:/);
  });

  it("orders the guided checkpoints G1 to G6", () => {
    const text = playbookFor("guided");
    const at = CHECKPOINTS.map((g) => text.indexOf(g));
    expect(at).toEqual([...at].sort((a, b) => a - b));
  });

  it("every mode carries the writing rules, the 5 to 7 section layout, the packshot check and parallel images", () => {
    for (const mode of [undefined, "autopilot", "guided"] as const) {
      const text = playbookFor(mode);
      expect(text, mode).toContain("Writing rules");
      expect(text, mode).toContain("hits different");
      expect(text, mode).toContain("5 to 7 sections");
      expect(text, mode).toMatch(/Look at every packshot/);
      expect(text, mode).toMatch(/in parallel, all in a single turn/);
      expect(text, mode).toMatch(/rationale \(landscape, gap, nameOptions, chosen, why\)/);
      expect(text, mode).toMatch(/copy_warnings/);
    }
  });

  it("uses no em dashes", () => {
    for (const mode of [undefined, "autopilot", "guided"] as const) expect(playbookFor(mode)).not.toContain("—");
    expect(SERVER_INSTRUCTIONS).not.toContain("—");
  });
});

describe("launchMessage", () => {
  const brief = { category: "skincare for men", market: "India" };
  it("ask (default) returns the full playbook", () => {
    expect(launchMessage(brief)).toContain("0. Choose the mode");
    expect(launchMessage({ ...brief, mode: "ask" })).toContain("0. Choose the mode");
  });
  it("a chosen mode skips step 0", () => {
    const text = launchMessage({ ...brief, mode: "guided" });
    expect(text).toContain("Mode: guided (chosen when the prompt was started; skip step 0).");
    expect(text).not.toContain("0. Choose the mode");
    expect(text).toContain("Checkpoint G4.");
  });
});

describe("over MCP", () => {
  const env = { PUBLIC_BASE_URL: "https://storefront-agent.example" } as unknown as Env;
  const client = new Client({ name: "test", version: "1" });

  beforeAll(async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createMcpServer(env, "https://storefront-agent.example").connect(serverSide);
    await client.connect(clientSide);
  });
  afterAll(() => client.close());

  const text = (r: { content?: unknown }) => (r.content as { type: string; text: string }[])[0].text;

  it("server instructions mention both modes", () => {
    expect(client.getInstructions()).toMatch(/autopilot.*guided.*switch/s);
  });

  it("brand_playbook without mode returns the full playbook", async () => {
    expect(text(await client.callTool({ name: "brand_playbook", arguments: {} }))).toBe(playbookFor());
  });

  it("brand_playbook with a mode returns that mode's flow", async () => {
    expect(text(await client.callTool({ name: "brand_playbook", arguments: { mode: "guided" } }))).toBe(playbookFor("guided"));
    expect(text(await client.callTool({ name: "brand_playbook", arguments: { mode: "autopilot" } }))).toBe(playbookFor("autopilot"));
  });

  it("brand_playbook rejects an unknown mode", async () => {
    const r = await client.callTool({ name: "brand_playbook", arguments: { mode: "turbo" } }).catch((e: Error) => ({ isError: true, error: e }));
    expect(r.isError).toBe(true);
  });

  it("launch_brand takes a mode argument", async () => {
    const r = await client.getPrompt({ name: "launch_brand", arguments: { category: "premium tea", mode: "autopilot" } });
    const msg = (r.messages[0].content as { text: string }).text;
    expect(msg).toContain("Brief: create a premium tea brand for India.");
    expect(msg).toContain("Mode: autopilot.");
  });
});

describe("Brand.mode", () => {
  it("is optional on create and accepts both modes", () => {
    expect(BrandFields.safeParse(oonu).success).toBe(true);
    expect(BrandFields.parse({ ...oonu, mode: "guided" }).mode).toBe("guided");
    expect(BrandFields.parse({ ...oonu, mode: "autopilot" }).mode).toBe("autopilot");
  });
  it("rejects anything else", () => {
    expect(BrandFields.safeParse({ ...oonu, mode: "ask" }).success).toBe(false);
    expect(BrandPatch.safeParse({ mode: "turbo" }).success).toBe(false);
  });
  it("can be switched with update_brand", () => {
    expect(BrandPatch.parse({ mode: "autopilot" })).toEqual({ mode: "autopilot" });
  });
});
