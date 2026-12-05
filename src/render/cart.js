// Storefront Agent storefront script: cart (Shopify Storefront API, public token) + product page UI.
// Plain browser JS, served as-is at /assets/cart.js. No build step.
(() => {
  "use strict";

  const configEl = document.getElementById("bf-config");
  if (!configEl) return;
  const config = JSON.parse(configEl.textContent);
  const productEl = document.getElementById("bf-product");
  const product = productEl ? JSON.parse(productEl.textContent) : null;

  const ENDPOINT = `https://${config.shop.domain}/api/${config.shop.apiVersion}/graphql.json`;
  const STORAGE_KEY = `bf_cart_${config.brand}`;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- helpers ----------

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

  function formatMoney(amount, currencyCode) {
    const n = Number(amount);
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(n);
  }
  const money = (m) => formatMoney(m.amount, m.currencyCode);

  function sizedImage(url, width) {
    try {
      const u = new URL(url);
      u.searchParams.set("width", String(width));
      return u.toString();
    } catch {
      return url;
    }
  }

  const imageKey = (url) => {
    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  };

  function withCheckoutChannel(checkoutUrl) {
    const u = new URL(checkoutUrl);
    u.searchParams.set("channel", "headless-storefronts");
    return u.toString();
  }

  const live = $("[data-live]");
  function announce(msg) {
    if (!live) return;
    live.textContent = "";
    setTimeout(() => (live.textContent = msg), 50);
  }

  function showError(el, err) {
    if (!el) return;
    if (!err) {
      el.hidden = true;
      el.textContent = "";
      return;
    }
    el.textContent = err instanceof Error ? err.message : String(err);
    el.hidden = false;
  }

  /** Runs fn with the button disabled and spinning. Pass keepBusy to leave it spinning (e.g. redirecting). */
  async function withBusy(btn, fn) {
    if (btn.classList.contains("is-loading")) return;
    const wasDisabled = btn.disabled;
    btn.disabled = true;
    btn.classList.add("is-loading");
    btn.setAttribute("aria-busy", "true");
    let keepBusy = false;
    try {
      keepBusy = (await fn()) === "keep-busy";
    } finally {
      if (!keepBusy) {
        btn.classList.remove("is-loading");
        btn.removeAttribute("aria-busy");
        btn.disabled = wasDisabled;
      }
    }
  }

  // ---------- Storefront API ----------

  async function storefront(query, variables) {
    let res;
    try {
      res = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Shopify-Storefront-Access-Token": config.shop.token,
        },
        body: JSON.stringify({ query, variables }),
      });
    } catch {
      throw new Error("Couldn't reach the store. Check your connection and try again.");
    }
    if (!res.ok) throw new Error(`The store didn't respond (error ${res.status}). Please try again.`);
    const body = await res.json();
    if (body.errors && body.errors.length) {
      const err = new Error(body.errors[0].message);
      err.graphql = true;
      throw err;
    }
    return body.data;
  }

  const CART_FIELDS = `
    id
    checkoutUrl
    totalQuantity
    cost { subtotalAmount { amount currencyCode } }
    lines(first: 100) {
      nodes {
        id
        quantity
        cost { totalAmount { amount currencyCode } }
        merchandise {
          ... on ProductVariant {
            id
            title
            image { url altText }
            product { title handle }
          }
        }
      }
    }`;
  const PAYLOAD = `cart { ${CART_FIELDS} } userErrors { field message code }`;

  // @inContext locks checkout to English + India (INR); without it Shopify picks the
  // buyer's browser locale and shipping rates show up in Hindi on this store.
  const CTX = "@inContext(country: IN, language: EN)";
  const Q = {
    get: `query Cart($id: ID!) ${CTX} { cart(id: $id) { ${CART_FIELDS} } }`,
    create: `mutation CartCreate($input: CartInput!) ${CTX} { cartCreate(input: $input) { ${PAYLOAD} } }`,
    add: `mutation CartLinesAdd($cartId: ID!, $lines: [CartLineInput!]!) ${CTX} { cartLinesAdd(cartId: $cartId, lines: $lines) { ${PAYLOAD} } }`,
    update: `mutation CartLinesUpdate($cartId: ID!, $lines: [CartLineUpdateInput!]!) ${CTX} { cartLinesUpdate(cartId: $cartId, lines: $lines) { ${PAYLOAD} } }`,
    remove: `mutation CartLinesRemove($cartId: ID!, $lineIds: [ID!]!) ${CTX} { cartLinesRemove(cartId: $cartId, lineIds: $lineIds) { ${PAYLOAD} } }`,
  };

  const cartCreateInput = (lines) => ({ lines, buyerIdentity: { countryCode: "IN" } });

  function cartFrom(data) {
    const payload = Object.values(data)[0];
    const errors = payload.userErrors || [];
    if (errors.length) {
      const err = new Error(errors.map((e) => e.message).join(" "));
      err.cartMissing = errors.some((e) => (e.field || []).includes("cartId"));
      throw err;
    }
    if (!payload.cart) {
      const err = new Error("Your cart has expired. Please try again.");
      err.cartMissing = true;
      throw err;
    }
    return payload.cart;
  }

  // ---------- cart state ----------

  const storage = {
    get() {
      try {
        return localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    },
    set(id) {
      try {
        localStorage.setItem(STORAGE_KEY, id);
      } catch {}
    },
    clear() {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
    },
  };

  let cart = null;

  async function loadCart() {
    const id = storage.get();
    if (!id) return renderCart();
    try {
      const data = await storefront(Q.get, { id });
      if (data.cart) {
        cart = data.cart;
      } else {
        storage.clear();
        cart = null;
      }
    } catch (err) {
      // A rejected id (e.g. malformed) can never load; a network blip shouldn't discard the cart.
      if (err.graphql) storage.clear();
    }
    renderCart();
  }

  async function addLines(lines) {
    const id = storage.get();
    if (id) {
      try {
        cart = cartFrom(await storefront(Q.add, { cartId: id, lines }));
        return cart;
      } catch (err) {
        if (!err.cartMissing && !err.graphql) throw err;
        storage.clear();
      }
    }
    cart = cartFrom(await storefront(Q.create, { input: cartCreateInput(lines) }));
    storage.set(cart.id);
    return cart;
  }

  async function mutateCart(query, variables) {
    try {
      cart = cartFrom(await storefront(query, { cartId: cart.id, ...variables }));
    } catch (err) {
      if (err.cartMissing) {
        storage.clear();
        cart = null;
        renderCart();
      }
      throw err;
    }
    return cart;
  }

  const updateLine = (lineId, quantity) =>
    quantity <= 0
      ? mutateCart(Q.remove, { lineIds: [lineId] })
      : mutateCart(Q.update, { lines: [{ id: lineId, quantity }] });

  // ---------- cart UI ----------

  const root = $("[data-cart-root]");
  const drawer = $("#cart-drawer");
  const page = $("[data-page]");
  const linesEl = $("[data-cart-lines]");
  const emptyEl = $("[data-cart-empty]");
  const subtotalEl = $("[data-cart-subtotal]");
  const checkoutBtn = $("[data-checkout]");
  const cartErrorEl = $("[data-cart-error]");
  const openBtns = $$("[data-cart-open]");

  function lineHtml(line) {
    const m = line.merchandise;
    const variantTitle = m.title && m.title !== "Default Title" ? m.title : "";
    const name = `${m.product.title}${variantTitle ? ` (${variantTitle})` : ""}`;
    const img = m.image
      ? `<img src="${esc(sizedImage(m.image.url, 160))}" alt="" width="72" height="72" loading="lazy">`
      : `<span></span>`;
    return `
      <li class="cart-line" data-line-id="${esc(line.id)}">
        ${img}
        <div>
          <p class="line-title">${esc(m.product.title)}</p>
          ${variantTitle ? `<p class="line-variant">${esc(variantTitle)}</p>` : `<p class="line-variant"></p>`}
          <div class="stepper" role="group" aria-label="Quantity for ${esc(name)}">
            <button type="button" data-line-action="dec" aria-label="Decrease quantity of ${esc(name)}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M5 12h14"/></svg>
            </button>
            <span class="qty" aria-live="polite">${line.quantity}</span>
            <button type="button" data-line-action="inc" aria-label="Increase quantity of ${esc(name)}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
            </button>
          </div>
        </div>
        <div class="line-end">
          <span class="line-price">${esc(money(line.cost.totalAmount))}</span>
          <button type="button" class="line-remove" data-line-action="remove" aria-label="Remove ${esc(name)}">Remove</button>
        </div>
      </li>`;
  }

  function renderCart() {
    const lines = cart ? cart.lines.nodes.filter((l) => l.merchandise && l.merchandise.product) : [];
    const count = cart ? cart.totalQuantity : 0;

    for (const btn of openBtns) {
      btn.setAttribute("aria-label", `Cart, ${count} ${count === 1 ? "item" : "items"}`);
      const badge = $("[data-cart-count]", btn);
      if (badge) badge.textContent = String(count);
    }

    // Keep keyboard focus on the same control across re-renders.
    const active = document.activeElement;
    const focusLine = active && active.closest ? active.closest("[data-line-id]") : null;
    const focusKey = focusLine ? [focusLine.dataset.lineId, active.dataset.lineAction] : null;

    linesEl.innerHTML = lines.map(lineHtml).join("");
    emptyEl.hidden = lines.length > 0;
    subtotalEl.textContent =
      cart && lines.length ? money(cart.cost.subtotalAmount) : money({ amount: "0", currencyCode: cart?.cost?.subtotalAmount?.currencyCode || "INR" });
    checkoutBtn.disabled = lines.length === 0;

    if (focusKey) {
      const [lineId, action] = focusKey;
      const lineEl = $$("[data-line-id]", linesEl).find((el) => el.dataset.lineId === lineId);
      const target =
        (lineEl && $(`[data-line-action="${action}"]`, lineEl)) || $("[data-line-action]", linesEl) || drawer;
      target.focus();
    }
  }

  let lastTrigger = null;
  let closeTimer = 0;

  function focusables() {
    return $$(
      'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      drawer,
    ).filter((el) => el.offsetParent !== null);
  }

  function openDrawer(trigger) {
    clearTimeout(closeTimer);
    lastTrigger = trigger || document.activeElement;
    root.hidden = false;
    void root.offsetWidth; // start the slide-in transition from the closed state
    root.classList.add("is-open");
    document.body.classList.add("drawer-open");
    page.inert = true;
    openBtns.forEach((b) => b.setAttribute("aria-expanded", "true"));
    drawer.focus();
  }

  function closeDrawer() {
    if (root.hidden) return;
    root.classList.remove("is-open");
    document.body.classList.remove("drawer-open");
    page.inert = false;
    openBtns.forEach((b) => b.setAttribute("aria-expanded", "false"));
    closeTimer = setTimeout(() => (root.hidden = true), reducedMotion ? 0 : 320);
    if (lastTrigger && document.contains(lastTrigger)) lastTrigger.focus();
  }

  openBtns.forEach((btn) => btn.addEventListener("click", () => openDrawer(btn)));
  root.addEventListener("click", (e) => {
    if (e.target.closest("[data-cart-close]")) closeDrawer();
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeDrawer();
      return;
    }
    if (e.key !== "Tab") return;
    const items = focusables();
    if (!items.length) {
      e.preventDefault();
      drawer.focus();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === drawer)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  linesEl.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-line-action]");
    if (!btn || !cart) return;
    const lineEl = btn.closest("[data-line-id]");
    const line = cart.lines.nodes.find((l) => l.id === lineEl.dataset.lineId);
    if (!line) return;
    const action = btn.dataset.lineAction;
    const qty = action === "inc" ? line.quantity + 1 : action === "dec" ? line.quantity - 1 : 0;

    lineEl.classList.add("is-busy");
    showError(cartErrorEl, null);
    try {
      await updateLine(line.id, qty);
      if (qty === 0) announce(`Removed ${line.merchandise.product.title} from cart`);
    } catch (err) {
      showError(cartErrorEl, err);
      lineEl.classList.remove("is-busy");
      return;
    }
    renderCart();
  });

  checkoutBtn.addEventListener("click", () =>
    withBusy(checkoutBtn, async () => {
      showError(cartErrorEl, null);
      if (!cart) return;
      window.location.href = withCheckoutChannel(cart.checkoutUrl);
      return "keep-busy";
    }),
  );

  // Restore buttons if the user comes back from checkout via the back button.
  window.addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    $$(".is-loading").forEach((b) => {
      b.classList.remove("is-loading");
      b.removeAttribute("aria-busy");
      b.disabled = false;
    });
    if (product) syncProductUi();
    renderCart();
  });

  // ---------- product page ----------

  let syncProductUi = () => {};

  function initProduct() {
    const form = $("[data-product-form]");
    if (!form) return;
    const formError = $("[data-form-error]");
    const addBtn = $("[data-add]", form);
    const buyBtn = $("[data-buy-now]", form);
    const stickyBar = $("[data-sticky]");
    const stickyBtn = $("[data-sticky-add]");
    const qtyInput = $("[data-qty]", form);
    const qtyDec = $("[data-qty-dec]", form);
    const qtyInc = $("[data-qty-inc]", form);

    const findVariant = (sel) =>
      product.variants.find((v) => product.options.every((o) => v.options[o] === sel[o]));

    let current = product.variants.find((v) => v.id === product.selectedId) || product.variants[0];

    // ----- gallery -----
    const track = $("[data-gallery-track]");
    const thumbs = $$("[data-thumb]");
    const dots = $$("[data-dot]");
    let activeSlide = 0;

    function setActiveSlide(i) {
      activeSlide = i;
      thumbs.forEach((t, j) => t.setAttribute("aria-current", String(i === j)));
      dots.forEach((d, j) => d.classList.toggle("is-active", i === j));
    }

    function goToSlide(i, smooth = true) {
      if (!track) return;
      track.scrollTo({ left: i * track.clientWidth, behavior: smooth && !reducedMotion ? "smooth" : "auto" });
      setActiveSlide(i);
    }

    thumbs.forEach((t) => t.addEventListener("click", () => goToSlide(Number(t.dataset.thumb))));
    if (track) {
      let raf = 0;
      track.addEventListener(
        "scroll",
        () => {
          cancelAnimationFrame(raf);
          raf = requestAnimationFrame(() => {
            const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
            if (i !== activeSlide) setActiveSlide(i);
          });
        },
        { passive: true },
      );
      track.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") goToSlide(Math.min(activeSlide + 1, product.images.length - 1));
        if (e.key === "ArrowLeft") goToSlide(Math.max(activeSlide - 1, 0));
      });
    }

    function showVariantImage(variant, previous, smooth) {
      if (!variant.image || (previous && imageKey(previous.image || "") === imageKey(variant.image))) return;
      const idx = product.images.findIndex((u) => imageKey(u) === imageKey(variant.image));
      if (idx >= 0) goToSlide(idx, smooth);
    }

    // ----- variant selection -----
    function renderVariant(v) {
      const off =
        v.compareAtPrice && Number(v.compareAtPrice.amount) > Number(v.price.amount)
          ? Math.round((1 - Number(v.price.amount) / Number(v.compareAtPrice.amount)) * 100)
          : 0;

      $("[data-price]").textContent = money(v.price);
      const compare = $("[data-compare]");
      const badge = $("[data-badge]");
      $("[data-compare-value]").textContent = off ? money(v.compareAtPrice) : "";
      badge.textContent = off ? `${off}% OFF` : "";
      compare.toggleAttribute("data-empty", !off);
      badge.toggleAttribute("data-empty", !off);

      $$("[data-option]", form).forEach((fieldset) => {
        const name = fieldset.dataset.option;
        $("[data-option-value]", fieldset).textContent = v.options[name] || "";
        $$("[data-value]", fieldset).forEach((chip) => {
          const value = chip.dataset.value;
          const candidate = findVariant({ ...v.options, [name]: value });
          chip.setAttribute("aria-pressed", String(v.options[name] === value));
          chip.disabled = !candidate || (!candidate.available && candidate !== v);
        });
      });

      for (const btn of [addBtn, buyBtn, stickyBtn]) {
        if (!btn || btn.classList.contains("is-loading")) continue;
        btn.disabled = !v.available;
      }
      $(".btn-label", addBtn).textContent = v.available ? "Add to cart" : "Sold out";
      if (stickyBtn) $(".btn-label", stickyBtn).textContent = v.available ? "Add to cart" : "Sold out";
      const stickyPrice = $("[data-sticky-price]");
      if (stickyPrice) stickyPrice.textContent = money(v.price);
      const stickyVariant = $("[data-sticky-variant]");
      if (stickyVariant) stickyVariant.textContent = v.title;
    }

    function selectVariant(v, { updateUrl = true, smooth = true } = {}) {
      const previous = current;
      current = v;
      renderVariant(v);
      showVariantImage(v, previous, smooth);
      if (updateUrl) {
        const url = new URL(window.location.href);
        url.searchParams.set("variant", v.numericId);
        history.replaceState(history.state, "", url);
      }
    }

    form.addEventListener("click", (e) => {
      const chip = e.target.closest("[data-value]");
      if (!chip || chip.disabled) return;
      const name = chip.closest("[data-option]").dataset.option;
      const next = findVariant({ ...current.options, [name]: chip.dataset.value });
      if (next && next !== current) selectVariant(next);
    });

    // ----- quantity -----
    const clampQty = (n) => Math.min(99, Math.max(1, Math.floor(Number(n)) || 1));
    function setQty(n) {
      const q = clampQty(n);
      qtyInput.value = String(q);
      qtyDec.disabled = q <= 1;
      qtyInc.disabled = q >= 99;
    }
    qtyDec.addEventListener("click", () => setQty(Number(qtyInput.value) - 1));
    qtyInc.addEventListener("click", () => setQty(Number(qtyInput.value) + 1));
    qtyInput.addEventListener("change", () => setQty(qtyInput.value));

    // ----- add to cart / buy now -----
    async function addToCart(btn) {
      showError(formError, null);
      await withBusy(btn, async () => {
        try {
          await addLines([{ merchandiseId: current.id, quantity: clampQty(qtyInput.value) }]);
        } catch (err) {
          showError(formError, err);
          if (btn === stickyBtn) window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
          return;
        }
        renderCart();
        announce(`Added ${product.title}, ${current.title}, to cart`);
        openDrawer(btn);
      });
    }

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (current.available) addToCart(addBtn);
    });
    if (stickyBtn) stickyBtn.addEventListener("click", () => current.available && addToCart(stickyBtn));

    buyBtn.addEventListener("click", () => {
      showError(formError, null);
      withBusy(buyBtn, async () => {
        try {
          const data = await storefront(Q.create, {
            input: cartCreateInput([{ merchandiseId: current.id, quantity: clampQty(qtyInput.value) }]),
          });
          window.location.href = withCheckoutChannel(cartFrom(data).checkoutUrl);
          return "keep-busy";
        } catch (err) {
          showError(formError, err);
        }
      });
    });

    // ----- sticky mobile bar -----
    // Shown only when both hold: the shopper has scrolled at least STICKY_MIN_SCROLL px, and the main
    // Add to cart / Buy now row is out of view. Either alone flickers: the row can be off-screen at load
    // on short phones, and a small scroll shouldn't cover the page with a second button.
    const STICKY_MIN_SCROLL = 300;
    const actions = $("[data-actions]", form);
    if (stickyBar && actions && "IntersectionObserver" in window) {
      let actionsVisible = true;
      let shown = false;
      const update = () => {
        const show = !actionsVisible && window.scrollY >= STICKY_MIN_SCROLL;
        if (show === shown) return;
        shown = show;
        stickyBar.classList.toggle("is-visible", show);
        stickyBar.inert = !show;
        stickyBar.setAttribute("aria-hidden", String(!show));
      };
      new IntersectionObserver(([entry]) => {
        actionsVisible = entry.isIntersecting;
        update();
      }).observe(actions);
      window.addEventListener("scroll", update, { passive: true });
    }

    syncProductUi = () => renderVariant(current);

    setQty(qtyInput.value);
    const requested = new URL(window.location.href).searchParams.get("variant");
    const fromUrl = requested && product.variants.find((v) => v.numericId === requested);
    const initial = fromUrl || current;
    selectVariant(initial, { updateUrl: false, smooth: false });
    // selectVariant no-ops when the variant is already current, so open on its image explicitly.
    showVariantImage(initial, null, false);
  }

  if (product) initProduct();
  loadCart();
})();
