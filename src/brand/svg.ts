/**
 * Allowlist SVG sanitiser for brand logos. Output is rebuilt only from allowed elements and
 * attributes, so anything unrecognised (scripts, styles, foreignObject, event handlers,
 * external references, comments, entities) is dropped rather than escaped.
 */

const ELEMENTS = new Set([
  "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon",
  "text", "tspan", "defs", "lineargradient", "stop",
]);

const CANONICAL: Record<string, string> = { lineargradient: "linearGradient" };

const ATTRIBUTES = new Set([
  "xmlns", "viewbox", "width", "height", "preserveaspectratio", "id", "role", "aria-label",
  "x", "y", "x1", "y1", "x2", "y2", "cx", "cy", "r", "rx", "ry", "dx", "dy", "d", "points", "transform",
  "fill", "fill-opacity", "fill-rule", "clip-rule", "stroke", "stroke-width", "stroke-linecap",
  "stroke-linejoin", "stroke-miterlimit", "stroke-dasharray", "stroke-dashoffset", "stroke-opacity", "opacity",
  "font-family", "font-size", "font-weight", "font-style", "letter-spacing", "text-anchor", "dominant-baseline",
  "offset", "stop-color", "stop-opacity", "gradientunits", "gradienttransform", "href",
]);

const CASED_ATTRS: Record<string, string> = {
  viewbox: "viewBox",
  preserveaspectratio: "preserveAspectRatio",
  gradientunits: "gradientUnits",
  gradienttransform: "gradientTransform",
};

const TOKEN =
  /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=>\/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>"']+))?)*)\s*(\/?)>|([^<]+)|</g;
const ATTR = /([^\s=>\/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;

const escapeText = (s: string) => s.replace(/&(?!(?:amp|lt|gt|quot|#\d+|#x[0-9a-f]+);)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, "&quot;");

function safeValue(name: string, value: string): boolean {
  const v = value.replace(/\s+/g, "").toLowerCase();
  if (/javascript:|data:|expression\(|@import/.test(v)) return false;
  if (v.includes("url(") && !/^url\(#[\w-]+\)$/.test(v)) return false;
  if (name === "href") return /^#[\w-]+$/.test(value.trim());
  return true;
}

function sanitizeAttributes(raw: string): string {
  let out = "";
  for (const m of raw.matchAll(ATTR)) {
    const name = m[1].toLowerCase().replace(/^xlink:/, "");
    if (!ATTRIBUTES.has(name)) continue;
    const value = m[2] ?? m[3] ?? m[4] ?? "";
    if (!safeValue(name, value)) continue;
    out += ` ${CASED_ATTRS[name] ?? name}="${escapeAttr(value)}"`;
  }
  return out;
}

export interface SanitizeResult {
  svg: string | null;
  changed: boolean;
}

export function sanitizeSvg(input: string): SanitizeResult {
  const stack: string[] = [];
  let skipDepth = 0;
  let out = "";

  for (const m of input.matchAll(TOKEN)) {
    const [whole, closing, rawName, attrs, selfClosing, text] = m;
    if (text !== undefined) {
      if (!skipDepth && stack.length) out += escapeText(text);
      continue;
    }
    if (!rawName) continue; // comments, doctype, CDATA, PIs, stray "<"
    const name = rawName.toLowerCase();
    const allowed = ELEMENTS.has(name);
    const isSelfClosing = Boolean(selfClosing) || whole.endsWith("/>");

    if (closing) {
      if (skipDepth) {
        skipDepth--;
        continue;
      }
      if (allowed && stack[stack.length - 1] === name) {
        stack.pop();
        out += `</${CANONICAL[name] ?? name}>`;
      }
      continue;
    }

    // Drop disallowed elements together with everything inside them.
    if (skipDepth || !allowed) {
      if (!isSelfClosing) skipDepth++;
      continue;
    }
    if (!stack.length && name !== "svg") continue;

    const tag = CANONICAL[name] ?? name;
    if (isSelfClosing) {
      out += `<${tag}${sanitizeAttributes(attrs ?? "")}/>`;
    } else {
      stack.push(name);
      out += `<${tag}${sanitizeAttributes(attrs ?? "")}>`;
    }
  }
  while (stack.length) {
    const open = stack.pop()!;
    out += `</${CANONICAL[open] ?? open}>`;
  }

  const svg = out.startsWith("<svg") ? out : null;
  return { svg, changed: svg !== input.trim() };
}
