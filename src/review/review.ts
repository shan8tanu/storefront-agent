import puppeteer from "@cloudflare/puppeteer";
import type { Env } from "../env";
import { shopDomain } from "../shopify/admin";
import { planSlices, VIEWPORTS, type PageMetrics, type ReviewViewport, type Slice } from "./checks";

/**
 * Renders a live product page in Browser Run (one Puppeteer session per call, closed at the end) and
 * collects what a reviewer would look at: screenshots plus measurable checks.
 */

export const REVIEW_LIMIT_PER_DAY = 60;
const NAV_TIMEOUT_MS = 30_000;
const IMAGE_WAIT_MS = 8_000;
const JPEG_QUALITY = 60;

const reviewQuotaKey = () => `quota:review:${new Date().toISOString().slice(0, 10)}`;

export async function checkReviewQuota(env: Env): Promise<number> {
  const used = Number((await env.BRANDS.get(reviewQuotaKey())) ?? 0);
  if (used >= REVIEW_LIMIT_PER_DAY) {
    throw new Error(
      `Daily review limit reached (${REVIEW_LIMIT_PER_DAY} per UTC day across all brands). Open the pdp_url and check it by eye, or try again after 00:00 UTC.`,
    );
  }
  return used;
}

/** Read-then-write like the image quota; a small overshoot under concurrency is acceptable. */
export async function recordReview(env: Env, used: number): Promise<number> {
  await env.BRANDS.put(reviewQuotaKey(), String(used + 1), { expirationTtl: 60 * 60 * 48 });
  return used + 1;
}

export interface RenderResult {
  slices: (Slice & { jpegBase64: string; bytes: number })[];
  consoleErrors: string[];
  failedRequests: { url: string; status?: number; error?: string }[];
  blockedRequests: string[];
  metrics: PageMetrics;
  browserMs: number;
}

const short = (url: string) => (url.length > 160 ? `${url.slice(0, 157)}...` : url);

/*
 * In-page scripts are plain JS strings: this project's tsconfig has no DOM lib (it would clash with the
 * Workers types), and Browser Run's evaluate only returns primitives, so measurements come back as JSON text.
 */

/** Makes lazy images load now and waits (bounded) until every image has loaded or failed. */
const LOAD_IMAGES_JS = (timeoutMs: number) => `(async () => {
  for (const img of document.images) if (img.loading === "lazy") img.loading = "eager";
  const pending = Array.from(document.images).filter((i) => !i.complete).map((i) => new Promise((done) => {
    i.addEventListener("load", done, { once: true });
    i.addEventListener("error", done, { once: true });
  }));
  await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, ${timeoutMs}))]);
  return true;
})()`;

const HIDE_FIXED_JS = `(() => {
  let n = 0;
  for (const el of document.body.querySelectorAll("*")) {
    if (getComputedStyle(el).position === "fixed") { el.style.setProperty("visibility", "hidden", "important"); n++; }
  }
  return n;
})()`;

const MEASURE_JS = `(() => {
  const vw = window.innerWidth;
  const label = (el) => {
    const c = typeof el.className === "string" && el.className.trim() ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + c;
  };
  // Ignore elements inside an intentional horizontal scroller (gallery track, thumbnails) and fixed bars.
  const insideScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return true;
    }
    return false;
  };
  const overflowing = [];
  for (const el of document.body.querySelectorAll("*")) {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > vw + 1 && getComputedStyle(el).position !== "fixed" && !insideScroller(el)) {
      overflowing.push({ element: label(el), right: Math.round(r.right) });
    }
  }
  overflowing.sort((a, b) => b.right - a.right);
  const imgs = Array.from(document.images);
  const add = document.querySelector("[data-add]");
  return JSON.stringify({
    pageHeight: Math.ceil(document.documentElement.scrollHeight),
    scrollWidth: document.documentElement.scrollWidth,
    viewportWidth: vw,
    overflowing: overflowing.slice(0, 5),
    brokenImages: imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src),
    unloadedImages: imgs.filter((i) => !i.complete).map((i) => i.currentSrc || i.src),
    galleryImages: document.querySelectorAll(".gallery .slide img").length,
    sections: document.getElementById("sections") ? document.getElementById("sections").children.length : 0,
    title: (document.querySelector("h1") || {}).textContent ? document.querySelector("h1").textContent.trim() : "",
    addToCart: add ? (add.disabled ? "disabled" : "enabled") : "missing",
  });
})()`;

export async function renderAndCheck(env: Env, pageUrl: string, viewport: ReviewViewport): Promise<RenderResult> {
  const started = Date.now();
  const ownHost = new URL(pageUrl).hostname;
  const browser = await puppeteer.launch(env.BROWSER, {
    // Only the hosts a product page legitimately loads from. Anything else shows up as blockedRequests.
    guardrails: {
      allowedDomains: [ownHost, "cdn.shopify.com", shopDomain(env), "fonts.googleapis.com", "fonts.gstatic.com"],
    },
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ ...VIEWPORTS[viewport] });

    const consoleErrors: string[] = [];
    const failedRequests: RenderResult["failedRequests"] = [];
    const blockedRequests: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text().slice(0, 300));
    });
    page.on("pageerror", (err) => consoleErrors.push(String(err).slice(0, 300)));
    page.on("requestfailed", (req) => failedRequests.push({ url: short(req.url()), error: req.failure()?.errorText }));
    page.on("response", (res) => {
      if (res.status() < 400) return;
      if (res.headers()["cf-mitigated"] === "guardrails") blockedRequests.push(short(res.url()));
      else failedRequests.push({ url: short(res.url()), status: res.status() });
    });

    await page.goto(pageUrl, { waitUntil: "networkidle0", timeout: NAV_TIMEOUT_MS });
    await page.evaluate(LOAD_IMAGES_JS(IMAGE_WAIT_MS));
    const metrics = JSON.parse((await page.evaluate(MEASURE_JS)) as string) as PageMetrics;

    // Capturing below the fold scrolls the page, which would pin fixed bars (the mobile sticky add to cart)
    // over whatever content is at that spot in the screenshot. Hide them for the capture only.
    await page.evaluate(HIDE_FIXED_JS);

    const slices: RenderResult["slices"] = [];
    for (const s of planSlices(metrics.pageHeight)) {
      const jpegBase64 = (await page.screenshot({
        type: "jpeg",
        quality: JPEG_QUALITY,
        encoding: "base64",
        captureBeyondViewport: true,
        clip: { x: 0, y: s.y, width: VIEWPORTS[viewport].width, height: s.height },
      })) as string;
      slices.push({ ...s, jpegBase64, bytes: Math.floor((jpegBase64.length * 3) / 4) });
    }

    // A guardrail block also reports as requestfailed; keep each URL in one list only.
    const blocked = new Set(blockedRequests);
    return {
      slices,
      consoleErrors: consoleErrors.filter((m) => !/guardrails|ERR_BLOCKED/i.test(m)),
      failedRequests: failedRequests.filter((r) => !blocked.has(r.url)).slice(0, 20),
      blockedRequests: [...blocked].slice(0, 20),
      metrics,
      browserMs: Date.now() - started,
    };
  } finally {
    await browser.close();
  }
}
