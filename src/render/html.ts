const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

/** JSON safe to embed inside a <script> element. */
export function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function formatMoney(amount: string | number, currencyCode: string): string {
  const n = Number(amount);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export function percentOff(price: string | number, compareAt: string | number | null | undefined): number {
  const p = Number(price);
  const c = Number(compareAt);
  if (!compareAt || !(c > p)) return 0;
  return Math.round((1 - p / c) * 100);
}

/** Shopify CDN resize: adds/overrides the width query param. */
export function shopifyImage(url: string, width: number): string {
  const u = new URL(url);
  u.searchParams.set("width", String(width));
  return u.toString();
}

export function shopifySrcset(url: string, widths: number[] = [400, 800, 1200]): string {
  return widths.map((w) => `${shopifyImage(url, w)} ${w}w`).join(", ");
}

export function numericId(gid: string): string {
  return gid.slice(gid.lastIndexOf("/") + 1);
}
