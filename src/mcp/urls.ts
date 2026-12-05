export interface Urls {
  shop(brandId: string): string;
  style(brandId: string): string;
  pdp(brandId: string, handle: string): string;
}

export function urlsFor(origin: string): Urls {
  const b = (id: string) => `${origin}/b/${encodeURIComponent(id)}`;
  return {
    shop: (id) => b(id),
    style: (id) => `${b(id)}/style`,
    pdp: (id, handle) => `${b(id)}/p/${encodeURIComponent(handle)}`,
  };
}

export const json = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });
