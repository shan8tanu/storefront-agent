/**
 * Allowlist HTML sanitiser for product descriptions.
 *
 * Why a hand-written tokenizer: Workers have no DOMParser, and descriptions are short and simple
 * (<p>, <ul>, <strong>). The rule is "rebuild, don't filter": we never copy a tag through. Each allowed
 * tag is re-emitted from scratch with no attributes (except a vetted https href on <a>), text is escaped,
 * and anything else is dropped. Content of script-like elements is dropped entirely.
 */

const ALLOWED = new Set(["p", "br", "ul", "ol", "li", "strong", "em", "b", "i", "h3", "h4", "a"]);
const VOID = new Set(["br"]);
/** Elements whose content is code or otherwise not prose: drop the element and everything inside it. */
const DROP_CONTENT = new Set([
  "script", "style", "iframe", "frame", "frameset", "object", "embed", "applet", "template", "noscript",
  "noembed", "noframes", "textarea", "title", "svg", "math", "select", "xmp", "plaintext", "head",
]);

// Order matters: comments, then <!doctype>/<?pi?>, then tags. Attribute values may contain ">" inside quotes.
const TOKEN = /<!--[\s\S]*?(?:-->|$)|<[!?][^>]*>?|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;

function escText(s: string): string {
  // Keep well-formed entities (they decode to text, never markup); escape everything else.
  return s
    .replace(/&(?!(?:#\d{1,7}|#x[0-9a-fA-F]{1,6}|[a-zA-Z][a-zA-Z0-9]{1,31});)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escAttr(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Returns the href if it's a plain https URL, else null. Anything entity-encoded or odd fails closed. */
export function safeHref(attrs: string): string | null {
  const m = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(attrs);
  if (!m) return null;
  const raw = decodeBasicEntities((m[1] ?? m[2] ?? m[3] ?? "").trim());
  if (!/^https:\/\//i.test(raw)) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

export function sanitizeHtml(input: string): string {
  const out: string[] = [];
  const open: string[] = [];
  let last = 0;
  let skipUntil: string | null = null; // inside a DROP_CONTENT element: name we're waiting to close

  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(input); m; m = TOKEN.exec(input)) {
    const text = input.slice(last, m.index);
    last = TOKEN.lastIndex;
    if (!skipUntil && text) out.push(escText(text));

    const [, slash, rawName, attrs = ""] = m;
    if (!rawName) continue; // comment, doctype or processing instruction: drop
    const name = rawName.toLowerCase();
    const closing = slash === "/";

    if (skipUntil) {
      if (closing && name === skipUntil) skipUntil = null;
      continue;
    }
    if (DROP_CONTENT.has(name)) {
      if (!closing && !/\/\s*$/.test(attrs)) skipUntil = name;
      continue;
    }
    if (!ALLOWED.has(name)) continue;

    if (closing) {
      // Only close what we opened; closing an outer tag closes everything inside it.
      const at = open.lastIndexOf(name);
      if (at === -1) continue;
      while (open.length > at) out.push(`</${open.pop()}>`);
      continue;
    }

    if (VOID.has(name)) {
      out.push(`<${name}>`);
    } else if (name === "a") {
      const href = safeHref(attrs);
      out.push(href ? `<a href="${escAttr(href)}" rel="noopener nofollow">` : "<a>");
      open.push(name);
    } else {
      out.push(`<${name}>`);
      open.push(name);
    }
  }
  if (!skipUntil) out.push(escText(input.slice(last)));
  while (open.length) out.push(`</${open.pop()}>`);
  return out.join("");
}
