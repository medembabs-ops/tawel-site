// Tawel Style — shared storefront chrome (header, menu, bag, footer), cart and product tiles.
const CART_KEY = 'tawel_cart_v1';

function getCart() {
  try {
    return JSON.parse(localStorage.getItem(CART_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_KEY, JSON.stringify(cart));
  updateCartBadge();
}

function addToCart(id, size, qty) {
  const cart = getCart();
  const existing = cart.find((i) => i.id === id && i.size === size);
  if (existing) {
    existing.qty += qty;
  } else {
    cart.push({ id, size, qty });
  }
  saveCart(cart);
}

function removeFromCart(index) {
  const cart = getCart();
  cart.splice(index, 1);
  saveCart(cart);
}

function updateQty(index, qty) {
  const cart = getCart();
  if (!cart[index]) return;
  cart[index].qty = Math.max(1, qty);
  saveCart(cart);
}

function clearCart() {
  saveCart([]);
}

function cartCount() {
  return getCart().reduce((sum, i) => sum + i.qty, 0);
}

function cartLines() {
  return getCart()
    .map((item, index) => {
      const product = typeof getProductById === 'function' ? getProductById(item.id) : null;
      return product ? { ...item, index, product } : null;
    })
    .filter(Boolean);
}

function cartSubtotal() {
  return cartLines().reduce((sum, l) => sum + l.product.price * l.qty, 0);
}

function formatPrice(n) {
  return '₦' + n.toLocaleString('en-NG');
}

function updateCartBadge() {
  document.querySelectorAll('[data-cart-count]').forEach((el) => {
    const count = cartCount();
    el.textContent = count ? ` (${count})` : '';
  });
}

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// ---------------------------------------------------------------- Pictures
// Photos uploaded through the admin panel can be 10 MB+ originals. Vercel
// resizes them on request (the widths and quality here must be listed under
// "images" in vercel.json), so each one is offered at several widths. Photos that ship with the site have pre-built .webp versions. If a
// resized version ever fails to load, the original is used instead.
const STORAGE_PUBLIC = '/storage/v1/object/public/';
// Photos moved out of the first Supabase project: name-w640, -w1200 and full width.
const HOUSE_PHOTO = /^(assets\/img\/house\/[^?]*)-w(\d+)\.webp$/;
const LOCAL_PHOTO = /^(assets\/img\/(?:products|lifestyle|lock\/model)[^?]*)\.(?:png|jpg)$/;

function srcsetFor(src) {
  if (src.includes(STORAGE_PUBLIC)) {
    return [480, 800, 1200, 1800, 2400].map((w) => `/_vercel/image?url=${encodeURIComponent(src)}&w=${w}&q=78 ${w}w`).join(', ');
  }
  if (src === 'brand_assets/wordmark-bordeaux.png') {
    return 'brand_assets/wordmark-bordeaux-640.webp 640w, brand_assets/wordmark-bordeaux-1600.webp 1600w';
  }
  const house = src.match(HOUSE_PHOTO);
  if (house) {
    const [, name, full] = house;
    return [640, 1200].filter((w) => w < full).concat(full).map((w) => `${name}-w${w}.webp ${w}w`).join(', ');
  }
  const local = src.match(LOCAL_PHOTO);
  return local ? `${local[1]}-640.webp 640w, ${local[1]}.webp 1100w` : '';
}

const IMG_FALLBACK = "this.onerror=null;this.removeAttribute('srcset')";

function picture(src, alt, sizes, attrs = 'loading="lazy"') {
  const srcset = srcsetFor(src);
  return `<img ${attrs} ${srcset ? `sizes="${sizes}" srcset="${esc(srcset)}" onerror="${IMG_FALLBACK}"` : ''} src="${esc(src)}" alt="${esc(alt)}" />`;
}

// Same thing for an <img> already in the page (see applySiteContent).
function setPicture(img, src) {
  const srcset = srcsetFor(src);
  if (srcset) {
    img.setAttribute('onerror', IMG_FALLBACK);
    if (!img.sizes) img.sizes = '100vw';
    img.srcset = srcset;
  } else {
    img.removeAttribute('srcset');
  }
  img.src = src;
}

// ---------------------------------------------------------------- Products
// Stock is nullable/untracked (empty admin field = always available, same
// as every product before stock tracking existed) — only an explicit 0
// (or less) counts as sold out.
function isSoldOut(product) {
  return product.stock !== null && product.stock !== undefined && Number(product.stock) <= 0;
}

// "Well Beloved Rugby Polo — Green" → the piece, and the tone it comes in.
function splitName(product) {
  const [piece, ...tone] = product.name.split(' — ');
  return { piece, tone: tone.join(' — ') };
}

function productPicture(product, sizes, attrs, overlay = '') {
  return `<div class="pic${product.image ? '' : ' pic-empty'}">${isSoldOut(product) ? '<span class="tag caps">Sold out</span>' : ''}${product.image ? picture(product.image, product.name, sizes, attrs) : ''}${overlay}</div>`;
}

function pieceMarkup(product) {
  const { piece, tone } = splitName(product);
  const soldOut = isSoldOut(product);
  return `
    <article class="piece">
      <a href="product.html?id=${encodeURIComponent(product.id)}">
        ${productPicture(product, '(min-width: 900px) 26vw, 50vw')}
        <div class="piece-info">
          <span class="piece-name">${esc(piece)}</span>
          <span class="piece-price">${formatPrice(product.price)}</span>
          <span class="piece-tone">${esc(tone)}</span>
        </div>
      </a>
      <button type="button" class="btn caps piece-buy" data-quick="${esc(product.id)}" aria-label="${soldOut ? 'Sold out' : buyLabel()}: ${esc(product.name)}" ${soldOut ? 'disabled' : ''}>${soldOut ? 'Sold out' : buyLabel()}</button>
    </article>`;
}

// ---------------------------------------------------------------- Preorder
// Everything is a preorder until the owner clears "Weeks" (or sets it to 0)
// under Preorder in the admin's site copy. Then it's a normal shop again.
function preorder() {
  const weeks = Number(SITE_CONTENT['preorder.weeks'] ?? 3);
  if (!(weeks > 0)) return null;
  const reason = (SITE_CONTENT['preorder.reason'] ?? 'festive season production breaks').trim();
  const time = `${weeks} week${weeks === 1 ? '' : 's'}`;
  return { weeks, time, why: reason ? ` because of ${reason}` : '' };
}

const buyLabel = () => (preorder() ? 'Preorder' : 'Add to bag');

// The size, quantity and buy button, on the product page and in the quick
// order sheet. bindOrderForm() wires it up.
function orderFormMarkup(product) {
  const pre = preorder();
  return `
    <form class="order-form">
      <fieldset>
        <legend class="mb-3 text-[14px]">Size</legend>
        <div class="sizes">${product.sizes.map((size, i) => `<label><input type="radio" name="size" value="${esc(size)}" ${i === 0 ? 'checked' : ''} /><span class="text-[14px]">${esc(size)}</span></label>`).join('')}</div>
      </fieldset>
      <div class="flex items-stretch gap-3 mt-5">
        <div class="qty">
          <button type="button" data-step="-1" aria-label="One fewer" disabled>−</button>
          <output aria-label="Quantity">1</output>
          <button type="button" data-step="1" aria-label="One more">+</button>
        </div>
        <button type="submit" class="btn caps flex-1 !px-4"></button>
      </div>
      ${pre ? `<p class="preorder-note"><strong>Preorder.</strong> Ships in ${pre.time}${esc(pre.why)}.</p>` : ''}
    </form>`;
}

function bindOrderForm(form, product, added) {
  const maxQty = product.stock === null || product.stock === undefined ? Infinity : Number(product.stock);
  const [fewer, more] = form.querySelectorAll('[data-step]');
  const buy = form.querySelector('[type="submit"]');
  let qty = 1;
  const show = () => {
    form.querySelector('output').textContent = qty;
    fewer.disabled = qty <= 1;
    more.disabled = qty >= maxQty;
    buy.textContent = `${buyLabel()} · ${formatPrice(product.price * qty)}`;
  };
  show();
  [fewer, more].forEach((btn) => btn.addEventListener('click', () => {
    qty = Math.min(maxQty, Math.max(1, qty + Number(btn.dataset.step)));
    show();
  }));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    addToCart(product.id, new FormData(form).get('size'), qty);
    added();
  });
}

// Order without leaving the page: any [data-quick] button opens this sheet.
function openQuick(product) {
  const quick = document.getElementById('quick');
  quick.innerHTML = `
    <div class="bag-head">
      <h2 class="caps" tabindex="-1" autofocus>${buyLabel()}</h2>
      <button type="button" class="hbtn" data-close aria-label="Close">${ICON_CLOSE}</button>
    </div>
    <div class="quick-body">
      <div class="quick-piece">
        ${productPicture(product, '200px')}
        <div>
          <p>${esc(product.name)}</p>
          <p class="mt-1 tabular-nums">${formatPrice(product.price)}</p>
          <a href="product.html?id=${encodeURIComponent(product.id)}" class="link text-[13px] mt-1">See details</a>
        </div>
      </div>
      ${orderFormMarkup(product)}
    </div>`;
  bindOrderForm(quick.querySelector('form'), product, () => {
    quick.close();
    openBag();
  });
  quick.showModal();
}

// The terms, right above every checkout button. Checkout stays shut until the
// box is ticked; the tick is remembered until the browser is closed, or until
// the number of weeks changes.
const PREORDER_ACK = 'tawel_preorder_ack';

function preorderAcknowledged() {
  const pre = preorder();
  try {
    return !pre || sessionStorage.getItem(PREORDER_ACK) === String(pre.weeks);
  } catch {
    return false;
  }
}

function preorderTermsMarkup() {
  const pre = preorder();
  if (!pre) return '';
  return `
    <div class="preorder-terms">
      <p><strong>This is a preorder</strong></p>
      <p>Ships in ${pre.time}${esc(pre.why)}. We'll reach out if anything changes.</p>
      <label class="tick"><input type="checkbox" data-preorder-ack required ${preorderAcknowledged() ? 'checked' : ''} /><span>I know this ships in ${pre.time}</span></label>
      <p class="tick-error" role="alert"></p>
    </div>`;
}

function initOrdering() {
  document.addEventListener('click', (e) => {
    const quick = e.target.closest('[data-quick]');
    if (quick) {
      const product = getProductById(quick.dataset.quick);
      if (product) openQuick(product);
      return;
    }
    const checkout = e.target.closest('[data-checkout]');
    if (!checkout) return;
    const box = checkout.closest('.checkout-box').querySelector('[data-preorder-ack]');
    if (!box || box.checked) return;
    e.preventDefault();
    box.closest('.preorder-terms').querySelector('.tick-error').textContent = 'Please tick this box to continue.';
    box.focus();
  });
  document.addEventListener('change', (e) => {
    if (!e.target.matches('[data-preorder-ack]')) return;
    const { checked } = e.target;
    try {
      if (checked) sessionStorage.setItem(PREORDER_ACK, String(preorder().weeks));
      else sessionStorage.removeItem(PREORDER_ACK);
    } catch { /* storage off: they tick it again at checkout */ }
    document.querySelectorAll('[data-preorder-ack]').forEach((box) => { box.checked = checked; });
    if (checked) document.querySelectorAll('.tick-error').forEach((el) => { el.textContent = ''; });
  });
}

// ------------------------------------------------------------------ Header
const STAR = '<img class="star" src="assets/img/cursor/star-64.png" alt="" />';
const ICON = (paths) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="square" aria-hidden="true">${paths}</svg>`;
const ICON_SEARCH = ICON('<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/>');
const ICON_BAG = ICON('<path d="M4 8h16l-1 13H5L4 8Z"/><path d="M8.5 10.500V7a3.500 3.500 0 0 1 7 0v3.500"/>');
const ICON_CLOSE = ICON('<path d="m5 5 14 14M19 5 5 19"/>');

const MENU = [
  ['The Collection', 'shop.html'],
  ['Polos', 'shop.html?category=Polos'],
  ['Tops', 'shop.html?category=Tops'],
  ['The Vault', 'vault.html'],
  ['The House', 'about.html'],
  ['Client Care', 'contact.html'],
];

function renderHeader() {
  if (document.querySelector('.site-header')) return;
  document.body.insertAdjacentHTML('afterbegin', `
    <header class="site-header">
      <div class="flex">
        <button type="button" class="hbtn" id="menu-btn" aria-expanded="false" aria-controls="menu">${STAR}<span class="txt caps">Menu</span></button>
        <button type="button" class="hbtn only-wide" data-open="search">${ICON_SEARCH}<span class="txt caps">Search</span></button>
        <a href="shop.html" class="hbtn only-wide caps">Shop</a>
      </div>
      <a href="index.html" class="brand" aria-label="Tawel Style, home"><img class="wordmark" alt="" data-content-key="images.wordmark" data-fallback="brand_assets/wordmark-bordeaux.png" /></a>
      <div class="flex">
        <button type="button" class="hbtn min-[900px]:!hidden" data-open="search" aria-label="Search">${ICON_SEARCH}</button>
        <button type="button" class="hbtn" data-open="bag">${ICON_BAG}<span class="caps"><span class="txt">Bag</span><span class="sr-only min-[900px]:hidden">Bag</span><span data-cart-count></span></span></button>
      </div>
    </header>
    <nav class="menu" id="menu" aria-label="Main">
      ${MENU.map(([label, href], i) => `<a class="menu-band display" style="--i:${i}" href="${href}"><span class="inner">${STAR}<span>${label}</span></span></a>`).join('')}
    </nav>`);

  document.body.insertAdjacentHTML('beforeend', `
    <dialog class="sheet sheet-top" id="search" aria-label="Search">
      <form class="search-form" action="shop.html">
        <input class="display" type="search" name="search" aria-label="Search the collection" placeholder="Search the collection" autocomplete="off" />
        <button type="submit" class="link caps">Search</button>
        <button type="button" class="hbtn" data-close aria-label="Close search">${ICON_CLOSE}</button>
      </form>
    </dialog>
    <dialog class="sheet sheet-right" id="bag" aria-label="Your bag"></dialog>
    <dialog class="sheet sheet-right sheet-quick" id="quick" aria-label="Choose your size"></dialog>`);
  initOrdering();

  const header = document.querySelector('.site-header');
  const menu = document.getElementById('menu');
  const menuBtn = document.getElementById('menu-btn');

  const toggleMenu = (open) => {
    menu.classList.toggle('is-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    document.documentElement.classList.toggle('menu-open', open);
    document.querySelectorAll('main, #site-footer').forEach((el) => { el.inert = open; });
    updateHeader();
  };
  menuBtn.addEventListener('click', () => toggleMenu(!menu.classList.contains('is-open')));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.classList.contains('is-open')) {
      toggleMenu(false);
      menuBtn.focus();
    }
  });
  // Choosing a category while already on the shop page only changes the
  // query string in some browsers' back/forward cache, so always close.
  window.addEventListener('pagehide', () => toggleMenu(false));

  header.querySelectorAll('[data-open]').forEach((btn) => {
    btn.addEventListener('click', () => {
      toggleMenu(false);
      if (btn.dataset.open === 'bag') openBag();
      else document.getElementById('search').showModal();
    });
  });
  document.querySelectorAll('dialog.sheet').forEach((dialog) => {
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
    });
  });

  // On the homepage the wordmark opens at masthead size over the hero and
  // draws up into the header as the page scrolls.
  const hero = document.getElementById('landing-hero');
  const brand = header.querySelector('.brand');
  const mark = brand.querySelector('img');
  mark.sizes = hero ? '60vw' : '260px';
  if (hero) mark.classList.add('ink-write');

  function updateHeader() {
    const menuOpen = menu.classList.contains('is-open');
    const overHero = hero && !menuOpen && hero.getBoundingClientRect().bottom > header.offsetHeight;
    header.classList.toggle('is-over', Boolean(overHero));
    if (!hero) return;
    header.classList.toggle('is-frosted', hero.querySelector('.hero-foot').getBoundingClientRect().top < header.offsetHeight + 24);
    const vw = document.documentElement.clientWidth;
    const small = vw >= 900 ? 260 : 176;
    const big = vw >= 900 ? Math.min(vw * 0.54, window.innerHeight * 0.9, 1100) : vw * 0.88;
    const eased = menuOpen ? 1 : Math.min(1, Math.max(0, window.scrollY / (hero.offsetHeight * 0.5)));
    const restY = (header.offsetHeight - small / 5.288) / 2;
    const y = header.offsetHeight * 0.92 * (1 - eased) + restY * eased;
    // Width rather than scale(): a scaled-down raster turns the mark's
    // hairlines jagged, and nothing else is laid out around it.
    mark.style.width = `${(big + (small - big) * eased).toFixed(1)}px`;
    brand.style.transform = `translate(-50%, ${y.toFixed(2)}px)`;
  }
  updateHeader();
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; updateHeader(); });
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  updateCartBadge();
}

// --------------------------------------------------------------------- Bag
function bagLineMarkup(line) {
  const { piece, tone } = splitName(line.product);
  const href = `product.html?id=${encodeURIComponent(line.product.id)}`;
  return `
    <a href="${href}" aria-label="${esc(line.product.name)}">${productPicture(line.product, '160px')}</a>
    <div class="flex flex-col text-[14px] leading-[1.55]">
      <div class="flex justify-between gap-4">
        <a href="${href}" class="hover:text-bordeaux active:opacity-60 transition-colors">${esc(piece)}</a>
        <span class="tabular-nums">${formatPrice(line.product.price * line.qty)}</span>
      </div>
      <p class="soft">${[tone, `Size ${line.size}`].filter(Boolean).map(esc).join(', ')}</p>
      ${preorder() ? '<p><span class="preorder-tag caps">Preorder</span></p>' : ''}
      <div class="flex items-center justify-between mt-auto pt-4">
        <div class="qty">
          <button type="button" data-bag="decrease" data-index="${line.index}" aria-label="One fewer" ${line.qty <= 1 ? 'disabled' : ''}>−</button>
          <output>${line.qty}</output>
          <button type="button" data-bag="increase" data-index="${line.index}" aria-label="One more">+</button>
        </div>
        <button type="button" class="link text-[13px]" data-bag="remove" data-index="${line.index}">Remove</button>
      </div>
    </div>`;
}

// Wires the +/−/Remove buttons inside `root`; `rerender` redraws it after.
function bindBagControls(root, rerender) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-bag]');
    if (!btn) return;
    const { bag: action, index } = btn.dataset;
    const line = getCart()[Number(index)];
    if (!line) return;
    if (action === 'remove') removeFromCart(Number(index));
    else updateQty(Number(index), line.qty + (action === 'increase' ? 1 : -1));
    rerender();
    root.querySelector(`[data-bag="${action}"][data-index="${index}"]:not(:disabled)`)?.focus();
  });
}

function renderBag() {
  const lines = cartLines();
  document.getElementById('bag').innerHTML = `
    <div class="bag-head">
      <h2 class="caps" tabindex="-1" autofocus>Bag${lines.length ? ` (${cartCount()})` : ''}</h2>
      <button type="button" class="hbtn" data-close aria-label="Close bag">${ICON_CLOSE}</button>
    </div>
    <div class="bag-body">
      ${lines.length
        ? lines.map((line) => `<div class="bag-line">${bagLineMarkup(line)}</div>`).join('')
        : '<div class="py-16"><p class="display display-md mb-6">Your bag is empty.</p><a href="shop.html" class="link caps">Shop the collection</a></div>'}
    </div>
    ${lines.length ? `
      <div class="bag-foot checkout-box">
        <div class="flex justify-between mb-1"><span>Subtotal</span><span class="tabular-nums">${formatPrice(cartSubtotal())}</span></div>
        <p class="soft text-[13px] mb-4">Delivery is added at checkout.</p>
        ${preorderTermsMarkup()}
        <a href="checkout.html" class="btn caps w-full" data-checkout>Checkout · ${formatPrice(cartSubtotal())}</a>
        <div class="text-center mt-3"><a href="cart.html" class="link caps">View bag</a></div>
      </div>` : ''}`;
}

async function openBag() {
  const bag = document.getElementById('bag');
  if (!PRODUCTS.length && getCart().length) await loadProducts();
  renderBag();
  if (!bag.dataset.bound) {
    bag.dataset.bound = 'true';
    bindBagControls(bag, renderBag);
  }
  if (!bag.open) bag.showModal();
}

// ------------------------------------------------------------------ Footer
function renderFooter() {
  const mount = document.getElementById('site-footer');
  if (!mount) return;
  const column = (title, links) => `
    <div>
      <p class="caps mb-4">${title}</p>
      <ul>${links.map(([label, href]) => `<li><a href="${href}"${href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a></li>`).join('')}</ul>
    </div>`;
  mount.innerHTML = `
    <footer class="site-footer${mount.hasAttribute('data-flush') ? ' flush' : ''}">
      <div class="footer-in">
        <div class="footer-cols">
          <a href="index.html" class="block w-fit h-fit active:opacity-70" aria-label="Tawel Style, home"><img class="wordmark wordmark-reversed" style="width:260px;margin-left:-13px" sizes="260px" alt="" data-content-key="images.wordmark" data-fallback="brand_assets/wordmark-bordeaux.png" /></a>
          ${column('Shop', [['The Collection', 'shop.html'], ['Polos', 'shop.html?category=Polos'], ['Tops', 'shop.html?category=Tops']])}
          ${column('House', [['The House', 'about.html'], ['The Vault', 'vault.html'], ['Instagram', 'https://www.instagram.com/tawelstyle']])}
          ${column('Client Care', [['Contact', 'contact.html'], ['Shipping and returns', 'contact.html#shipping'], ['Your bag', 'cart.html']])}
        </div>
        <p class="mt-20 text-[13px]">&copy; ${new Date().getFullYear()} Tawel Style</p>
      </div>
    </footer>`;
}

// Bodoni Moda ships without kerning for W + lowercase, which leaves a hole in
// "We" and "World" at display sizes. Tuck the next letter in by hand.
function kernDisplay() {
  document.querySelectorAll('.display').forEach((el) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
      if (/W[aeo]/.test(walker.currentNode.data) && !walker.currentNode.parentElement.matches('.kern-w')) nodes.push(walker.currentNode);
    }
    nodes.forEach((node) => {
      const pieces = node.data.split(/W(?=[aeo])/);
      const out = document.createDocumentFragment();
      pieces.forEach((text, i) => {
        if (i) {
          const w = document.createElement('span');
          w.className = 'kern-w';
          w.textContent = 'W';
          out.append(w);
        }
        out.append(text);
      });
      node.replaceWith(out);
    });
  });
}

// ------------------------------------------------------------------ Motion
// Scroll reveals (styles: the "Scroll" section of house.css). Each element
// plays once. The bag, cart and checkout are left still on purpose.
function splitWords(el) {
  const words = el.textContent.trim().split(/\s+/);
  el.innerHTML = words.map((word, i) => `<span class="word" style="--i:${i};--w:${(i / Math.max(1, words.length - 1)).toFixed(3)}">${esc(word)}</span>`).join(' ');
}

function initMotion() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  document.querySelectorAll('.manifesto p, .ink-words, .rise-words').forEach(splitWords);

  const show = (el) => el.classList.replace('m-wait', 'm-in');
  const observer = new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting).forEach(({ target, boundingClientRect }) => {
      observer.unobserve(target);
      // Neighbours follow one another from left to right.
      const delay = (Math.max(0, boundingClientRect.left) / window.innerWidth) * 260;
      const start = () => setTimeout(() => show(target), delay);
      // Don't unroll an empty frame: wait for the photo, but never for long.
      const img = target.matches('.pic') ? target.querySelector(':scope > img') : null;
      if (!img || img.complete) start();
      else Promise.race([
        new Promise((done) => { img.onload = done; }),
        new Promise((done) => { setTimeout(done, 1500); }),
      ]).then(start);
    });
  }, { rootMargin: '0px 0px -10% 0px' });

  // A fully masked photo counts as off-screen to the browser, so
  // loading="lazy" would never fetch it. Fetch it from a screen away instead.
  const preloader = new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting).forEach(({ target }) => {
      preloader.unobserve(target);
      target.querySelectorAll(':scope > img').forEach((img) => { img.loading = 'eager'; });
    });
  }, { rootMargin: '100% 100%' });

  document.querySelectorAll('main .pic, .rise, .rise-words, .colour-bands, .site-footer').forEach((el) => {
    if (el.matches('.pdp-media') || el.closest('.bag-line, .tones')) return;
    el.classList.add('m-wait');
    observer.observe(el);
    if (el.matches('.pic')) preloader.observe(el);
  });
}

// The product photo magnifies around the pointer (see .pdp-media).
function initZoom(frame) {
  const img = frame.querySelector(':scope > img');
  if (!img) return;
  const aim = (e) => {
    const box = frame.getBoundingClientRect();
    img.style.transformOrigin = `${((e.clientX - box.left) / box.width) * 100}% ${((e.clientY - box.top) / box.height) * 100}%`;
  };
  frame.addEventListener('pointerenter', aim);
  frame.addEventListener('pointermove', aim);
}

// ----------------------------------------------------------------- Opening
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

// Give the fonts a moment, so the page rarely appears in the wrong ones, but
// never keep a shopper waiting for them.
async function fontsReady() {
  const link = document.getElementById('fonts');
  const type = (async () => {
    if (link && link.media !== 'all') await new Promise((done) => { link.addEventListener('load', done, { once: true }); });
    await Promise.all(['400 40px "Bodoni Moda"', '400 13px "Jost"', '400 15px "Inter"'].map((font) => document.fonts.load(font)));
  })().catch(() => {});
  await Promise.race([type, pause(500)]);
}

// Splits a line of text into letters that can move on their own, without
// breaking words across lines. Call restore() to put the plain text back.
function splitLetters(el) {
  const original = [...el.childNodes];
  const label = el.textContent.trim().replace(/\s+/g, ' ');
  const lefts = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  while (walker.nextNode()) {
    let at = 0;
    for (const char of walker.currentNode.data) {
      range.setStart(walker.currentNode, at);
      range.setEnd(walker.currentNode, at += char.length);
      if (char.trim()) lefts.push(range.getBoundingClientRect().left);
    }
  }

  const letters = [];
  const line = document.createElement('span');
  line.setAttribute('aria-hidden', 'true');
  label.split(' ').forEach((text, i) => {
    if (i) line.append(' ');
    const word = document.createElement('span');
    word.style.cssText = 'display:inline-block;white-space:nowrap';
    for (const char of text) {
      const letter = document.createElement('span');
      letter.style.cssText = 'display:inline-block;position:relative';
      letter.textContent = char;
      word.append(letter);
      letters.push(letter);
    }
    line.append(word);
  });
  el.setAttribute('aria-label', label);
  el.replaceChildren(line);

  // Letters on their own lose their kerning. Nudge each to where it was, so
  // nothing shifts when the plain text comes back.
  const nudges = letters.map((letter, i) => lefts[i] - letter.getBoundingClientRect().left);
  letters.forEach((letter, i) => { if (Math.abs(nudges[i]) < 6) letter.style.left = `${nudges[i]}px`; });

  return {
    letters,
    restore() {
      el.replaceChildren(...original);
      el.removeAttribute('aria-label');
    },
  };
}

// Lifts the loader, which only shows if a page is slow. The first time the
// homepage opens, its headline drops in letter by letter over the photo; the
// page is already usable underneath.
function openSite() {
  document.getElementById('loader')?.remove();
  const title = document.querySelector('.hero-foot h1');
  if (!title || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  try {
    if (sessionStorage.getItem('tawel_opened')) return;
    sessionStorage.setItem('tawel_opened', '1');
  } catch { return; }

  const headline = splitLetters(title);
  const down = 'cubic-bezier(0.5, 0, 0.9, 0.6)';
  const up = 'cubic-bezier(0.1, 0.4, 0.5, 1)';
  Promise.all(headline.letters.map((el, i) => el.animate([
    { translate: '0 -90px', rotate: `${i % 2 ? 14 : -14}deg`, opacity: 0, easing: down },
    { opacity: 1, offset: 0.2 },
    { translate: '0 0', rotate: '0deg', offset: 0.42, easing: up },
    { translate: '0 -18px', offset: 0.6, easing: down },
    { translate: '0 0', rotate: '0deg', opacity: 1 },
  ], { duration: 800, delay: i * 32, fill: 'backwards' }).finished)).finally(headline.restore);
}

// ---------------------------------------------------------------- Visitors
// Counts visits with Vercel Web Analytics (no cookies, no names). Anyone logged
// in to the admin in this browser is left out. The rest of the address is
// dropped so order references are never sent; a product keeps its id.
async function countVisit() {
  if (!/(^|\.)tawelstyle\.com$/.test(location.hostname)) return;
  const { data } = supabaseClient ? await supabaseClient.auth.getSession() : {};
  if (data?.session) return;
  window.va = window.va || function va() { (window.vaq = window.vaq || []).push(arguments); };
  window.va('beforeSend', (event) => {
    const url = new URL(event.url);
    const id = /^\/product(\.html)?$/.test(url.pathname) && url.searchParams.get('id');
    return { ...event, url: url.origin + (id ? `/product/${encodeURIComponent(id)}` : url.pathname) };
  });
  const script = document.createElement('script');
  script.defer = true;
  script.src = '/_vercel/insights/script.js';
  document.head.append(script);
}

// -------------------------------------------------------------------- Boot
// Every storefront page runs through here: draw the chrome, stop at the lock
// screen if the owner has locked the site, otherwise let the page render.
async function bootPage(render, { evenIfLocked = false } = {}) {
  countVisit().catch(() => {});
  renderFooter();
  renderHeader();
  try {
    if (!evenIfLocked && await isSiteLocked()) {
      await renderLockScreen();
      return;
    }
    if (render) await render();
    applySiteContent();
    initMotion();
  } finally {
    kernDisplay();
    await fontsReady();
    document.body.style.visibility = 'visible';
    openSite();
  }
}
