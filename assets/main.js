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
  const sizes = isSoldOut(product) ? '' : `<span class="piece-sizes caps" aria-hidden="true">${product.sizes.map((size) => `<span>${esc(size)}</span>`).join('')}</span>`;
  return `
    <a href="product.html?id=${encodeURIComponent(product.id)}" class="piece">
      ${productPicture(product, '(min-width: 900px) 26vw, 50vw', undefined, sizes)}
      <div class="piece-info">
        <span class="piece-name">${esc(piece)}</span>
        <span class="piece-price">${formatPrice(product.price)}</span>
        <span class="piece-tone">${esc(tone)}</span>
      </div>
    </a>`;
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
    <dialog class="sheet sheet-right" id="bag" aria-label="Your bag"></dialog>`);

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
    const eased = menuOpen ? 1 : Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * 0.5)));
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
      <div class="bag-foot">
        <div class="flex justify-between mb-1"><span>Subtotal</span><span class="tabular-nums">${formatPrice(cartSubtotal())}</span></div>
        <p class="soft text-[13px] mb-5">Delivery is added at checkout.</p>
        <a href="checkout.html" class="btn caps w-full">Checkout</a>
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
const SOFT_LANDING = 'cubic-bezier(0.16, 1, 0.3, 1)';
const pause = (ms) => new Promise((done) => { setTimeout(done, ms); });

// Fonts and Tailwind load alongside the loader; hold the page back until both
// are in (within reason), so it never appears half-dressed.
async function stylesReady() {
  const fonts = document.getElementById('fonts');
  const type = (async () => {
    if (fonts && fonts.media !== 'all') await new Promise((done) => { fonts.addEventListener('load', done, { once: true }); });
    await Promise.all(['400 40px "Bodoni Moda"', '400 13px "Jost"', '400 15px "Inter"'].map((font) => document.fonts.load(font)));
  })().catch(() => {});

  const probe = document.createElement('i');
  probe.className = 'hidden';
  document.body.append(probe);
  const utilities = (async () => {
    while (probe.isConnected && getComputedStyle(probe).display !== 'none') await pause(16);
  })();
  await Promise.race([Promise.all([type, utilities]), pause(2500)]);
  probe.remove();
}

// Cuts a picture into a grid of shards laid exactly over the original. They
// come back in falling order: bottom row first, scattered across each row.
function shatter(stage, layer) {
  const box = stage.getBoundingClientRect();
  const [cols, rows] = box.width > box.height ? [4, 3] : [3, 4];
  const edge = (i, n, size) => Math.round((i * size) / n);
  const shards = [];
  for (let row = rows - 1; row >= 0; row -= 1) {
    const order = [...Array(cols).keys()].sort((a, b) => ((a * 2 + row) % cols) - ((b * 2 + row) % cols) || a - b);
    order.forEach((col) => {
      const x = edge(col, cols, box.width);
      const y = edge(row, rows, box.height);
      const shard = document.createElement('div');
      shard.className = 'shard';
      shard.style.cssText = `left:${box.left + x}px;top:${box.top + y}px;width:${edge(col + 1, cols, box.width) - x}px;height:${edge(row + 1, rows, box.height) - y}px`;
      const copy = stage.cloneNode(true);
      copy.removeAttribute('id');
      copy.querySelector('.hero-foot')?.remove();
      copy.style.cssText += `;visibility:visible;position:absolute;inset:auto;min-height:0;margin:0;left:${-x}px;top:${-y}px;width:${box.width}px;height:${box.height}px`;
      shard.append(copy);
      layer.append(shard);
      shards.push(shard);
    });
  }
  return shards;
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

async function openSite() {
  const loader = document.getElementById('loader');
  const root = document.documentElement;
  if (!loader) return;

  const intro = root.classList.contains('intro') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!intro) {
    root.classList.remove('intro');
    const shown = Number(getComputedStyle(loader).opacity);
    if (shown > 0.05) await loader.animate({ opacity: [shown, 0] }, { duration: 200, easing: 'ease' }).finished;
    loader.remove();
    return;
  }

  // Any tap, key or scroll goes straight to the page.
  const running = new Set();
  let skipped = false;
  const skip = () => {
    skipped = true;
    running.forEach((animation) => animation.finish());
  };
  const skipEvents = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
  skipEvents.forEach((type) => window.addEventListener(type, skip, { passive: true }));
  const play = (el, frames, options) => {
    const animation = el.animate(frames, { easing: SOFT_LANDING, fill: 'both', ...options });
    running.add(animation);
    if (skipped) animation.finish();
    return animation.finished;
  };
  // translate and rotate rather than transform, which some of these already use.
  const fall = (elements, start = 0) => Promise.all(elements.map((el, i) => play(
    el,
    { translate: ['0 -72px', '0 0'], rotate: [`${i % 2 ? 2.5 : -2.5}deg`, '0deg'], opacity: [0, 1] },
    { duration: 700, delay: start + i * 70, fill: 'backwards' },
  )));

  // Drops in and bounces twice, each time lower.
  const down = 'cubic-bezier(0.5, 0, 0.9, 0.6)';
  const up = 'cubic-bezier(0.1, 0.4, 0.5, 1)';
  const bounce = (el, i, { height, delay, duration = 950 }) => play(
    el,
    [
      { translate: `0 ${-height}px`, rotate: `${i % 2 ? 14 : -14}deg`, opacity: 0, easing: down },
      { opacity: 1, offset: 0.2 },
      { translate: '0 0', rotate: '0deg', offset: 0.42, easing: up },
      { translate: `0 ${-height * 0.2}px`, offset: 0.6, easing: down },
      { translate: '0 0', offset: 0.78, easing: up },
      { translate: `0 ${-height * 0.05}px`, offset: 0.88, easing: down },
      { translate: '0 0', rotate: '0deg', opacity: 1 },
    ],
    { duration, delay, easing: 'linear', fill: 'backwards' },
  );

  const mark = loader.querySelector('.loader-mark');
  const nib = loader.querySelector('.nib');
  const hero = document.getElementById('landing-hero');
  const stage = hero || document.querySelector('.lock-photo, .pdp-media');

  try {
    // Let the signature finish, and have the picture ready to cut.
    const writing = mark.querySelector('.wordmark').getAnimations()[0];
    if (writing) running.add(writing);
    const photo = stage?.querySelector('img');
    await Promise.all([writing?.finished, photo && Promise.race([photo.decode().catch(() => {}), pause(2200)])]);

    const dropShards = () => {
      const bottom = window.innerHeight;
      return Promise.all(shatter(stage, loader).map((shard, i) => play(
        shard,
        { transform: [`translateY(${-bottom - 40}px) rotate(${i % 2 ? 5 : -5}deg)`, 'none'] },
        { duration: 850, delay: i * 62 },
      )));
    };

    play(nib, { opacity: [1, 0] }, { duration: 200, easing: 'ease' });

    if (hero) {
      // The picture lands on the maroon while the signature travels from the
      // centre to the masthead, so the page is already there underneath.
      const target = document.querySelector('.site-header .brand img');
      target.classList.remove('ink-write');
      const from = mark.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const landing = dropShards();
      mark.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;translate:none;transform-origin:0 0`;
      await Promise.all([landing, play(
        mark,
        { transform: [`translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, 'none'] },
        { duration: 1350, delay: 120, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
      )]);
      loader.remove();
      // Then the words drop in a letter at a time: the headline, and the link
      // close behind it with its underline drawn last.
      const title = document.querySelector('.hero-foot h1');
      const link = document.querySelector('.hero-foot .link');
      const headline = splitLetters(title);
      const action = splitLetters(link);
      const linkAt = 420;
      // On a phone the link sits under the headline: a short drop keeps its
      // letters from falling through the words above.
      const stacked = link.getBoundingClientRect().top >= title.getBoundingClientRect().bottom;
      try {
        await Promise.all([
          ...[...document.querySelectorAll('.site-header .hbtn')].filter((el) => el.offsetParent)
            .map((el, i) => bounce(el, i, { height: 60, delay: i * 90 })),
          ...headline.letters.map((el, i) => bounce(el, i, { height: 90, delay: 120 + i * 48 })),
          ...action.letters.map((el, i) => bounce(el, i, { height: stacked ? 20 : 56, delay: linkAt + i * 36 })),
          play(
            link,
            { transform: ['scaleX(0)', 'none'], transformOrigin: ['left', 'left'] },
            { duration: 700, delay: linkAt + action.letters.length * 36 + 250, pseudoElement: '::after', fill: 'backwards' },
          ),
        ]);
      } finally {
        headline.restore();
        action.restore();
      }
    } else {
      // Elsewhere the maroon drops away and the page's own pieces fall in.
      const inView = (el) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.top < window.innerHeight && box.bottom > 0;
      };
      const pieces = [...document.querySelectorAll('.site-header .hbtn, .site-header .brand, .lock-copy > *, main h1, main .filters, main .prose-house, main .piece, .pdp-info > *, main dl, main form')]
        .filter((el, _, all) => inView(el) && !all.some((other) => other !== el && other.contains(el)));
      // These arrive by falling, so they don't also unroll.
      pieces.forEach((el) => [el, ...el.querySelectorAll('.m-wait')].forEach((part) => part.classList.remove('m-wait')));
      if (stage) stage.style.visibility = 'hidden';
      document.querySelector('.lock .ink-write')?.classList.remove('ink-write');

      const falling = fall(pieces, 420);
      await Promise.all([loader.querySelector('.loader-field'), mark].map((el) => play(
        el,
        { transform: ['none', `translateY(${window.innerHeight + 10}px)`] },
        { duration: 650, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
      )));
      if (stage) {
        await dropShards();
        stage.style.visibility = '';
      }
      loader.remove();
      await falling;
    }
  } finally {
    skipEvents.forEach((type) => window.removeEventListener(type, skip));
    if (stage) stage.style.visibility = '';
    loader.remove();
    root.classList.remove('intro');
    try { sessionStorage.setItem('tawel_opened', '1'); } catch { /* storage off: it simply plays again */ }
  }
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
    await stylesReady();
    document.body.style.visibility = 'visible';
    await openSite();
  }
}
