import type { Brand } from "../brand/schema";

const BUTTON_RADIUS = { none: "0px", sm: "6px", md: "10px", lg: "16px", pill: "999px" } as const;
const CARD_RADIUS = { none: "0px", sm: "6px", md: "12px", lg: "20px", pill: "20px" } as const;
const SCALE = { compact: 0.92, normal: 1, editorial: 1.14 } as const;

export function themeCssVars(b: Brand): string {
  const p = b.palette;
  const d = b.typography.display;
  const { radius, buttonStyle, borderWeight } = b.shape;
  const solid = buttonStyle === "solid";
  const chunky = solid && radius === "pill";

  const vars: Record<string, string> = {
    "--bg": p.bg,
    "--surface": p.surface,
    "--text": p.text,
    "--muted": p.muted,
    "--primary": p.primary,
    "--on-primary": p.onPrimary,
    "--accent": p.accent,
    "--border": p.border,
    "--sale": p.sale,

    "--font-display": `"${d.family}", ${d.case === "upper" ? `"Arial Narrow", Impact,` : "Georgia,"} sans-serif`,
    "--font-body": `"${b.typography.body.family}", system-ui, -apple-system, "Segoe UI", sans-serif`,
    "--display-weight": String(d.weight),
    "--display-case": d.case === "upper" ? "uppercase" : "none",
    "--display-tracking": `${d.tracking}em`,
    "--display-leading": d.case === "upper" ? "0.95" : "1.06",
    "--body-weight": String(b.typography.body.weight),
    "--scale": String(SCALE[b.typography.scale]),

    "--radius-btn": BUTTON_RADIUS[radius],
    "--radius-card": CARD_RADIUS[radius],
    "--radius-img": CARD_RADIUS[radius],
    "--border-w": `${borderWeight}px`,
    "--btn-border-w": borderWeight === 2 ? "2px" : "1.5px",

    // Primary CTA
    "--btn-bg": solid ? "var(--primary)" : "transparent",
    "--btn-fg": solid ? "var(--on-primary)" : "var(--text)",
    "--btn-border": chunky ? "var(--text)" : solid ? "var(--primary)" : "var(--text)",
    "--btn-hover-bg": solid ? "color-mix(in srgb, var(--primary) 86%, var(--text))" : "var(--text)",
    "--btn-hover-fg": solid ? "var(--on-primary)" : "var(--bg)",
    "--btn-shadow": chunky ? "0 4px 0 var(--text)" : "none",
    "--btn-shadow-hover": chunky ? "0 5px 0 var(--text)" : "none",
    "--btn-shadow-active": chunky ? "0 1px 0 var(--text)" : "none",
    "--btn-lift": chunky ? "-1px" : "0px",
    "--btn-press": chunky ? "3px" : "0px",
    // Approximate advance per character, used to fit long single words in titles.
    "--title-char-w": d.case === "upper" ? "0.95" : "0.62",

    // Secondary action (Buy now): outline for solid brands, underlined text for outline brands
    "--btn2-border": solid ? "var(--text)" : "transparent",
    "--btn2-decoration": solid ? "none" : "underline",
  };
  return `:root{${Object.entries(vars)
    .map(([k, v]) => `${k}:${v}`)
    .join(";")}}`;
}

/** One stylesheet per family, so a bad weight in one family can't break the other. */
export function googleFontsHrefs(b: Brand): string[] {
  const { display, body } = b.typography;
  const families = new Map<string, Set<number>>();
  const add = (name: string, weights: number[]) => {
    const set = families.get(name) ?? new Set<number>();
    weights.forEach((w) => set.add(w));
    families.set(name, set);
  };
  add(display.googleFont ?? display.family, [display.weight]);
  add(body.googleFont ?? body.family, [body.weight, 400, 500, 700]);
  return [...families].map(
    ([name, weights]) =>
      `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, "+")}:wght@${[...weights].sort((a, b) => a - b).join(";")}&display=swap`,
  );
}

/** Warnings for font requests Google rejects (unknown family or a weight it doesn't ship). */
export async function fontWarnings(b: Brand): Promise<string[]> {
  const results = await Promise.all(
    googleFontsHrefs(b).map(async (href) => {
      try {
        const res = await fetch(href, { headers: { "User-Agent": "Mozilla/5.0" } });
        return res.ok ? null : `Google Fonts rejected ${decodeURIComponent(new URL(href).searchParams.get("family") ?? href)} (HTTP ${res.status}); check the family name and that it ships those weights.`;
      } catch {
        return null;
      }
    }),
  );
  return results.filter((w): w is string => w !== null);
}

export function monogramFor(b: Brand): string {
  if (b.logo.monogram) return b.logo.monogram;
  const words = b.name.split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}
