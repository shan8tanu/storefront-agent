import type { Brand } from "../brand/schema";
import { esc } from "./html";
import { monogramFor } from "./theme";

const CORNER = { none: 0, sm: 8, md: 14, lg: 20, pill: 32 } as const;

export function renderFavicon(brand: Brand): string {
  const text = monogramFor(brand);
  const size = text.length > 1 ? 28 : 38;
  const upper = brand.typography.display.case === "upper";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<rect width="64" height="64" rx="${CORNER[brand.shape.radius]}" fill="${esc(brand.palette.primary)}"/>
<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="${upper ? "Impact, 'Arial Black', sans-serif" : "Georgia, 'Times New Roman', serif"}" font-weight="700" font-size="${size}" fill="${esc(brand.palette.onPrimary)}">${esc(text)}</text>
</svg>`;
}
