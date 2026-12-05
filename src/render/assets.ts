import cartJs from "./cart.js";

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const CART_JS_VERSION = fnv1a(cartJs);

export const CART_JS_PATH = `/assets/cart.js?v=${CART_JS_VERSION}`;

export function cartJsResponse(requestedVersion: string | undefined): Response {
  return new Response(cartJs, {
    headers: {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control":
        requestedVersion === CART_JS_VERSION ? "public, max-age=31536000, immutable" : "public, max-age=60",
    },
  });
}
