import { describe, expect, it } from "vitest";
import oonu from "../samples/brand.oonu.json";
import { BANNED_PHRASES, copyWarningsResult, htmlToText, lintCopy, lintText } from "../src/brand/lint";

const issues = (text: string) => lintText(text, "x").map((w) => `${w.issue}:${w.found}`);

describe("lintText", () => {
  it("passes plain, specific copy", () => {
    expect(issues("Hand-knitted in Kullu from 70% local wool. Wash cold, dry flat. Ships in 2–4 days.")).toEqual([]);
  });

  it("flags em dashes and spaced en dashes, but not ranges", () => {
    expect(issues("Small batch — big flavour")).toEqual(["dash:—"]);
    expect(issues("Small batch—big flavour")).toEqual(["dash:—"]);
    expect(issues("Small batch – big flavour")).toEqual(["dash:–"]);
    expect(issues("₹500–₹800, 4–8 cups, 2–3 days")).toEqual([]);
  });

  it("flags exclamation marks", () => {
    expect(issues("Order now!")).toEqual(["exclamation:!"]);
    expect(issues("Wow!!")).toEqual(["exclamation:!!"]);
  });

  it("flags every banned phrase, case-insensitive", () => {
    for (const phrase of BANNED_PHRASES) {
      const hits = issues(`Some text with ${phrase.toUpperCase()} in it.`);
      expect(hits, phrase).toContain(`banned_phrase:${phrase}`);
    }
  });

  it("catches word forms and curly apostrophes", () => {
    expect(issues("An elevated cup")).toEqual(["banned_phrase:elevate"]);
    expect(issues("Seamlessly made")).toEqual(["banned_phrase:seamless"]);
    expect(issues("Whether you’re new to it")).toEqual(["banned_phrase:whether you're"]);
    expect(issues("Whether you are new to it")).toEqual(["banned_phrase:whether you're"]);
    expect(issues("More than   just coffee")).toContain("banned_phrase:more than just");
  });

  it("doesn't flag look-alike words", () => {
    expect(issues("Unlocked phone stand, crafts fair, curator's notes, journeyman")).toEqual(["banned_phrase:unlock"]);
    expect(issues("Indulgence")).toEqual(["banned_phrase:indulge"]);
    expect(issues("Elevator pitch")).toEqual([]);
  });

  it("gives location and an excerpt", () => {
    const [w] = lintText("A long sentence about our curated range of things", "sections[2].body");
    expect(w).toMatchObject({ where: "sections[2].body", issue: "banned_phrase", found: "curated" });
    expect(w.excerpt).toContain("curated range");
  });
});

describe("lintCopy", () => {
  it("scans user-facing brand text and names the path", () => {
    const b = structuredClone(oonu) as Record<string, any>;
    b.tagline = "Warmth, elevated!";
    b.voice.sampleLines = ["Knit slow — wear long."];
    b.trustPoints = [{ icon: "truck", label: "Free shipping!" }];
    const where = lintCopy(b).map((w) => `${w.where}:${w.issue}`);
    expect(where).toEqual(
      expect.arrayContaining([
        "tagline:banned_phrase",
        "tagline:exclamation",
        "voice.sampleLines[0]:dash",
        "trustPoints[0].label:exclamation",
      ]),
    );
  });

  it("skips design tokens, voice guidance, imagery rules, references and the rationale", () => {
    const b = structuredClone(oonu) as Record<string, any>;
    b.voice.dont = ["Never say elevate, curated or journey!"];
    b.imagery.avoid = ["seamless studio backdrops"];
    b.references = [{ url: "https://example.com", takeaways: ["Their copy leans on 'crafted'"] }];
    b.rationale = { landscape: ["Everyone says bespoke"], gap: "x", nameOptions: [], chosen: "Oonu", why: "y" };
    expect(lintCopy(b)).toEqual([]);
  });

  it("strips HTML in descriptions and decodes dash entities", () => {
    const w = lintCopy({ title: "Jolokia 45", description_html: "<p>Hot &mdash; very hot.</p><ul><li>Not just sauce!</li></ul>" });
    expect(w.map((x) => `${x.where}:${x.issue}`)).toEqual([
      "description_html:dash",
      "description_html:banned_phrase",
      "description_html:exclamation",
    ]);
    expect(htmlToText("<p>a&amp;b</p>").trim()).toBe("a&b");
  });

  it("scans PDP sections but not their types, icons or image URLs", () => {
    const w = lintCopy({
      subtitle: "Small batch",
      sections: [
        { type: "benefits", items: [{ icon: "leaf", label: "Seamless fit" }] },
        { type: "feature_split", heading: "Why it hits different", body: "Plain body.", image: "https://x/journey.jpg" },
      ],
    });
    expect(w.map((x) => `${x.where}:${x.found}`)).toEqual(["sections[0].items[0].label:seamless", "sections[1].heading:hits different"]);
  });
});

describe("copyWarningsResult", () => {
  it("adds nothing when clean", () => {
    expect(copyWarningsResult([], "update_brand")).toEqual({});
  });
  it("names the tool to fix with", () => {
    const r = copyWarningsResult(lintText("Wow!", "tagline"), "update_brand");
    expect(r.copy_warnings).toHaveLength(1);
    expect(r.copy_note).toContain("update_brand");
  });
});
