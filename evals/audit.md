# Audit

Run 2026-12-05 13:45 UTC against https://storefront-agent.msc-test.workers.dev. 4 of 4 product pages pass every check.

| Brand | Product | PDP | Cart | Contrast | Copy warnings | Sections | Images | Variant images | Em dashes | Other image hosts | Weight (HTML + images) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Kaapi Club | chikmagalur-chaos-blend | ✓ 200 (459 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 | ✓ 5 | n/a | ✓ 0 | ✓ none | 49 KB + 966 KB |
| Thaila | campus-sling | ✓ 200 (414 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 (8 saved) | ✓ 7 | ✓ 3 colours, 3 images | ✓ 0 | ✓ none | 50 KB + 3610 KB |
| Oonu | dhauladhar-crewneck | ✓ 200 (518 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 (8 saved) | ✓ 7 | ✓ 3 colours, 3 images | ✓ 0 | ✓ none | 51 KB + 4962 KB |
| Aanch | jolokia-45 | ✓ 200 (473 ms) | ✓ | ✓ | ✓ 0 | ✓ 7 | ✓ 5 | n/a | ✓ 0 | ✓ none | 48 KB + 1582 KB |

Checks: the page returns 200; a Storefront API cart with the first available variant returns a checkoutUrl; every text colour pair in the palette is at least 4.5:1; the copy lint finds nothing in the brand, page or product; 5 to 7 content sections; at least 5 product images; each colour has its own image when there is a Colour option; no em dashes in the visible page; images only from this server and cdn.shopify.com. Sections are counted as rendered (a saved related-products section shows nothing when the brand has one product). Weight is the HTML plus the smallest size of each image, about what a phone loads.
