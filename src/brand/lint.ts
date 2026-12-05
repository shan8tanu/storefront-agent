/**
 * Copy lint: flags phrasing that makes generated brand copy read as machine-written.
 * It never blocks a call. Tools return the hits as `copy_warnings` and the playbook tells Claude to fix them
 * with the update tools before finishing.
 *
 * Only user-facing text is scanned. Design tokens, imagery rules, voice do/don't lists (which may legitimately
 * quote a banned word), references, rationale, ids and URLs are skipped.
 */

export const BANNED_PHRASES = [
  "elevate", "crafted", "curated", "journey", "seamless", "unlock", "delve", "testament", "tapestry", "symphony",
  "bespoke", "meticulous", "indulge", "not just", "more than just", "whether you're", "look no further",
  "say goodbye to", "hits different", "worth every", "the perfect blend",
] as const;

/** Word forms that count as the banned word, e.g. elevated, journeys, seamlessly, indulgent. */
const FORMS: Record<string, string> = {
  elevate: "elevat(?:e|es|ed|ing)",
  curated: "curat(?:ed|ion)",
  journey: "journeys?",
  seamless: "seamless(?:ly)?",
  unlock: "unlock(?:s|ed|ing)?",
  delve: "delv(?:e|es|ed|ing)",
  meticulous: "meticulous(?:ly)?",
  indulge: "indulg(?:e|es|ed|ing|ence|ent)",
  "whether you're": "whether you(?:'|’)?re|whether you are",
};

const BANNED_RE = BANNED_PHRASES.map((p) => ({
  phrase: p,
  re: new RegExp(`\\b(?:${FORMS[p] ?? p.replace(/ /g, "\\s+").replace(/'/g, "['’]")})\\b`, "gi"),
}));

export type CopyIssue = "dash" | "banned_phrase" | "exclamation";

export interface CopyWarning {
  /** Where the text lives, e.g. "tagline", "sections[2].body", "description_html". */
  where: string;
  issue: CopyIssue;
  found: string;
  excerpt: string;
}

function excerpt(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 30);
  const end = Math.min(text.length, index + length + 30);
  return `${start > 0 ? "…" : ""}${text.slice(start, end).replace(/\s+/g, " ").trim()}${end < text.length ? "…" : ""}`;
}

/** Plain text from simple HTML, with dash entities turned into the characters the lint looks for. */
export function htmlToText(html: string): string {
  return html
    .replace(/<[^>]*>/g, " ")
    .replace(/&(?:mdash|#8212|#x2014);/gi, "—")
    .replace(/&(?:ndash|#8211|#x2013);/gi, "–")
    .replace(/&(?:rsquo|#8217|#x2019);/gi, "’")
    .replace(/&(?:excl|#33|#x21);/gi, "!")
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function lintText(text: string, where: string): CopyWarning[] {
  const out: CopyWarning[] = [];
  // Em dash anywhere. En dash only as punctuation (spaced, or at a word edge); "4–8" and "₹500–₹800" are ranges.
  for (const m of text.matchAll(/—|\s–|–\s/g)) {
    out.push({ where, issue: "dash", found: m[0].trim(), excerpt: excerpt(text, m.index, m[0].length) });
  }
  for (const { phrase, re } of BANNED_RE) {
    for (const m of text.matchAll(re)) {
      out.push({ where, issue: "banned_phrase", found: phrase, excerpt: excerpt(text, m.index, m[0].length) });
    }
  }
  for (const m of text.matchAll(/!+/g)) {
    out.push({ where, issue: "exclamation", found: m[0], excerpt: excerpt(text, m.index, m[0].length) });
  }
  return out;
}

/** Keys whose values are never shown as copy, at any depth. */
const SKIP_KEYS = new Set([
  "palette", "typography", "shape", "logo", "imagery", "references", "rationale", "mode", "locked",
  "id", "slug", "brand_id", "brandId", "product_handle", "productHandle", "handle", "type", "icon",
  "url", "image", "images", "image_urls", "tags", "sku", "createdAt", "updatedAt", "market", "category",
]);
/** Voice guidance is for the writer, not the shopper, and may quote banned words on purpose. */
const SKIP_PATHS = [/^voice\.(?:do|dont|adjectives)\b/, /^changes\.voice\.(?:do|dont|adjectives)\b/];
const HTML_KEYS = new Set(["description_html", "descriptionHtml"]);

/** Walks an object (a brand, a product input, a PDP config) and lints every user-facing string in it. */
export function lintCopy(value: unknown, path = ""): CopyWarning[] {
  if (typeof value === "string") return value ? lintText(value, path || "(text)") : [];
  if (Array.isArray(value)) return value.flatMap((v, i) => lintCopy(v, `${path}[${i}]`));
  if (!value || typeof value !== "object") return [];
  const out: CopyWarning[] = [];
  for (const [key, v] of Object.entries(value)) {
    const p = path ? `${path}.${key}` : key;
    if (SKIP_KEYS.has(key) || SKIP_PATHS.some((r) => r.test(p))) continue;
    if (HTML_KEYS.has(key) && typeof v === "string") out.push(...lintText(htmlToText(v), p));
    else out.push(...lintCopy(v, p));
  }
  return out;
}

/** What tools add to their JSON result. Empty object when the copy is clean, so results stay short. */
export interface CopyWarningsResult {
  copy_warnings?: CopyWarning[];
  copy_warnings_truncated?: number;
  copy_note?: string;
}

export function copyWarningsResult(warnings: CopyWarning[], fixWith: string): CopyWarningsResult {
  if (!warnings.length) return {};
  return {
    copy_warnings: warnings.slice(0, 40),
    ...(warnings.length > 40 && { copy_warnings_truncated: warnings.length }),
    copy_note: `Fix these with ${fixWith} before you finish: no em dashes (or spaced en dashes) as punctuation, none of the banned phrases, no exclamation marks. The call itself succeeded.`,
  };
}
