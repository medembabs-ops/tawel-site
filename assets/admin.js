// Tawel Style — admin panel: login, product CRUD, site copy editor.

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function slugify(str) {
  return (str || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const IMAGE_LABELS = {
  'images.wordmark': 'Logo (wordmark)',
  'images.gold_star': 'Gold star mark',
  'images.lifestyle_seated': 'Homepage — hero photo (fills the first screen, landscape works best)',
  'images.lifestyle_back': 'Homepage — “Curated for the life you love” photo',
  'images.about_photo': 'About page — photo',
  'images.lock_logo': 'Locked page — logo',
  'images.lock_tagline': 'Locked page — tagline',
  'images.lock_photo': 'Locked page — photo (fallback, used only if no photos are added below)',
  'images.debut_1': 'Debut slider — photo 1',
  'images.debut_2': 'Debut slider — photo 2',
  'images.debut_3': 'Debut slider — photo 3',
  'images.debut_4': 'Debut slider — photo 4',
  'lock.eyebrow': 'Locked page — top eyebrow line',
  'lock.subheading': 'Locked page — subheading',
  'lock.cta': 'Locked page — call to action',
};

function humanizeKey(key) {
  if (IMAGE_LABELS[key]) return IMAGE_LABELS[key];
  const [section, field] = key.split('.');
  return `${section[0].toUpperCase()}${section.slice(1)} — ${field.replace(/_/g, ' ')}`;
}

// Known text keys that should always show up in Site copy, with their
// fallback wording — same self-healing idea as the image tiles above: a
// key added to the site after the initial Supabase seed ran would
// otherwise never appear here to be edited until its site_content row
// happens to exist. Saving (contentForm's submit handler) already upserts,
// so this only affects what's rendered, not how it's saved.
const KNOWN_TEXT_DEFAULTS = {
  'vault.heading': 'For the beautiful life',
  'vault.subheading': 'An ongoing archive, added to as it happens.',
};

// Read now: the Supabase client clears a reset link's details from the address.
const linkParams = new URLSearchParams(location.hash.slice(1));

const loginView = document.getElementById('login-view');
const adminView = document.getElementById('admin-view');
const logoutBtn = document.getElementById('logout-btn');
const loginForm = document.getElementById('login-form');
const loginError = document.getElementById('login-error');
const analyticsStats = document.getElementById('analytics-stats');
const ordersChartEl = document.getElementById('orders-chart');
const analyticsStatus = document.getElementById('analytics-status');
const conversionValueEl = document.getElementById('conversion-value');
const conversionBarEl = document.getElementById('conversion-bar');
const signupGrowthTextEl = document.getElementById('signup-growth-text');
const productsList = document.getElementById('products-list');
const productsStatus = document.getElementById('products-status');
const addProductBtn = document.getElementById('add-product-btn');
const contentForm = document.getElementById('content-form');
const contentStatus = document.getElementById('content-status');
const siteImagesList = document.getElementById('site-images-list');
const debutImagesList = document.getElementById('debut-images-list');
const lockStatusText = document.getElementById('lock-status-text');
const lockToggleBtn = document.getElementById('lock-toggle-btn');
const ordersListEl = document.getElementById('orders-list');
const ordersListStatusEl = document.getElementById('orders-list-status');
const newsletterListEl = document.getElementById('newsletter-list');
const newsletterListStatusEl = document.getElementById('newsletter-list-status');
const vaultImagesList = document.getElementById('vault-images-list');
const vaultImagesStatus = document.getElementById('vault-images-status');
const addVaultPhotoBtn = document.getElementById('add-vault-photo-btn');
const lockPhotosList = document.getElementById('lock-photos-list');
const lockPhotosStatus = document.getElementById('lock-photos-status');
const addLockPhotoBtn = document.getElementById('add-lock-photo-btn');
const lockPhotosAlternateText = document.getElementById('lock-photos-alternate-text');
const lockPhotosAlternateBtn = document.getElementById('lock-photos-alternate-btn');

let vaultImages = [];
let lockPhotos = [];

let products = [];

function showLogin() {
  loginView.classList.remove('hidden');
  adminView.classList.add('hidden');
  logoutBtn.classList.add('hidden');
}

function formatCurrency(n) {
  return '₦' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

// Plain-SVG area chart — no charting library. `data` is [{ label, value }]:
// a gradient-filled line, anchored to a baseline, with the exact value
// available as a native hover tooltip on each point.
function renderAreaChart(container, data) {
  const width = 640;
  const chartHeight = 140;
  const maxValue = Math.max(1, ...data.map((d) => d.value));
  const stepX = data.length > 1 ? width / (data.length - 1) : 0;

  const points = data.map((d, i) => [
    data.length > 1 ? i * stepX : width / 2,
    chartHeight - (d.value / maxValue) * chartHeight,
  ]);

  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${width},${chartHeight} L0,${chartHeight} Z`;

  const dots = points.map(([x, y], i) => `
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#63010F">
      <title>${escapeHtml(data[i].label)}: ${data[i].value}</title>
    </circle>
  `).join('');

  const labels = points.map(([x], i) => `
    <text x="${x.toFixed(1)}" y="${chartHeight + 16}" font-size="9" fill="#1A1315" fill-opacity="0.5" text-anchor="middle" font-family="Montserrat, sans-serif">${escapeHtml(data[i].label)}</text>
  `).join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${chartHeight + 24}" class="w-full h-auto">
      <defs>
        <linearGradient id="analytics-area-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#63010F" stop-opacity="0.3" />
          <stop offset="100%" stop-color="#63010F" stop-opacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1="${chartHeight}" x2="${width}" y2="${chartHeight}" stroke="#CAAAAA" stroke-width="1" />
      <path d="${areaPath}" fill="url(#analytics-area-fill)" />
      <path d="${linePath}" fill="none" stroke="#63010F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      ${dots}
      ${labels}
    </svg>
  `;
}

// A ▲/▼ + percentage badge — never color alone, always paired with a sign
// and arrow. `higherIsBetter` flips which direction reads as favorable
// (e.g. more orders is good, more pending orders is not).
function trendBadge(current, previous, higherIsBetter = true) {
  if (previous === 0 && current === 0) return '';
  if (previous === 0) {
    return '<span class="label text-[9px] px-1.5 py-0.5 text-gold bg-gold/10 flex-shrink-0">▲ NEW</span>';
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) return '';
  const isUp = pct > 0;
  const favorable = isUp === higherIsBetter;
  const color = favorable ? 'text-gold bg-gold/10' : 'text-bordeaux bg-bordeaux/10';
  const arrow = isUp ? '▲' : '▼';
  return `<span class="label text-[9px] px-1.5 py-0.5 ${color} flex-shrink-0">${arrow} ${Math.abs(pct)}%</span>`;
}

function statTileHtml(label, value, badge) {
  return `
    <div class="admin-surface bg-white p-4">
      <p class="label text-[10px] text-ink/60 mb-2">${escapeHtml(label)}</p>
      <div class="flex items-baseline justify-between gap-2">
        <p class="font-display text-[24px] leading-none">${value}</p>
        ${badge}
      </div>
    </div>
  `;
}

function lastNDays(n) {
  const days = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    days.push(d);
  }
  return days;
}

function countByDay(rows, days) {
  const counts = days.map(() => 0);
  rows.forEach((row) => {
    const rowDate = new Date(row.created_at);
    rowDate.setHours(0, 0, 0, 0);
    const idx = days.findIndex((d) => d.getTime() === rowDate.getTime());
    if (idx !== -1) counts[idx] += 1;
  });
  return counts;
}

async function loadAnalytics() {
  const [ordersRes, guestListRes] = await Promise.all([
    supabaseClient.from('orders').select('amount, currency, payment_status, paystack_mode, created_at'),
    supabaseClient.from('guest_list').select('email, created_at'),
  ]);

  if (ordersRes.error || guestListRes.error) {
    analyticsStatus.textContent = `Failed to load analytics: ${(ordersRes.error || guestListRes.error).message}`;
    return;
  }

  const orders = (ordersRes.data || []).filter(order => order.paystack_mode !== 'test');
  const guestList = guestListRes.data || [];

  const paidOrders = orders.filter((o) => o.payment_status === 'paid');
  const pendingOrders = orders.filter((o) => o.payment_status === 'pending');
  const cancelledOrders = orders.filter((o) => o.payment_status === 'cancelled');
  const paidNairaOrders = paidOrders.filter(order => order.currency === 'NGN');
  const revenue = paidNairaOrders.reduce((sum, o) => sum + Number(o.amount), 0);

  const now = new Date();
  const weekAgo = new Date(now);
  weekAgo.setDate(weekAgo.getDate() - 7);
  const twoWeeksAgo = new Date(now);
  twoWeeksAgo.setDate(twoWeeksAgo.getDate() - 14);

  const inRange = (rows, start, end) => rows.filter((r) => {
    const t = new Date(r.created_at);
    return t >= start && (!end || t < end);
  });

  // "Orders" means paid orders — an order that's still pending or was
  // cancelled never actually became a sale.
  const ordersThisWeek = inRange(paidOrders, weekAgo);
  const ordersLastWeek = inRange(paidOrders, twoWeeksAgo, weekAgo);
  const revenueThisWeek = inRange(paidNairaOrders, weekAgo).reduce((s, o) => s + Number(o.amount), 0);
  const revenueLastWeek = inRange(paidNairaOrders, twoWeeksAgo, weekAgo).reduce((s, o) => s + Number(o.amount), 0);
  const signupsThisWeek = inRange(guestList, weekAgo);
  const signupsLastWeek = inRange(guestList, twoWeeksAgo, weekAgo);
  const pendingThisWeek = inRange(pendingOrders, weekAgo);
  const pendingLastWeek = inRange(pendingOrders, twoWeeksAgo, weekAgo);
  const cancelledThisWeek = inRange(cancelledOrders, weekAgo);
  const cancelledLastWeek = inRange(cancelledOrders, twoWeeksAgo, weekAgo);

  // Payment conversion card.
  const conversionRate = orders.length ? Math.round((paidOrders.length / orders.length) * 100) : 0;
  conversionValueEl.textContent = orders.length ? `${conversionRate}%` : '—';
  conversionBarEl.style.width = `${conversionRate}%`;

  // Guest list insight card.
  if (signupsLastWeek.length === 0 && signupsThisWeek.length === 0) {
    signupGrowthTextEl.textContent = 'No signups yet — share the link once the site unlocks.';
  } else if (signupsLastWeek.length === 0) {
    signupGrowthTextEl.innerHTML = `<span class="text-ink font-semibold">${signupsThisWeek.length}</span> new signups this week.`;
  } else {
    const pct = Math.round(((signupsThisWeek.length - signupsLastWeek.length) / signupsLastWeek.length) * 100);
    const direction = pct >= 0 ? 'up' : 'down';
    signupGrowthTextEl.innerHTML = `<span class="text-ink font-semibold">${signupsThisWeek.length}</span> new signups this week, ${direction} <span class="text-ink font-semibold">${Math.abs(pct)}%</span> vs. last week.`;
  }

  // KPI row, each with a real week-over-week trend badge.
  const tiles = [
    statTileHtml('Orders (paid)', paidOrders.length, trendBadge(ordersThisWeek.length, ordersLastWeek.length, true)),
    statTileHtml('Revenue (NGN)', formatCurrency(revenue), trendBadge(revenueThisWeek, revenueLastWeek, true)),
    statTileHtml('Guest list signups', guestList.length, trendBadge(signupsThisWeek.length, signupsLastWeek.length, true)),
    statTileHtml('Pending orders', pendingOrders.length, trendBadge(pendingThisWeek.length, pendingLastWeek.length, false)),
    statTileHtml('Cancelled orders', cancelledOrders.length, trendBadge(cancelledThisWeek.length, cancelledLastWeek.length, false)),
  ];
  analyticsStats.innerHTML = tiles.join('');

  // Main chart: paid orders per day, last 14 days.
  const days = lastNDays(14);
  const orderCounts = countByDay(paidOrders, days);
  const dayLabels = days.map((d) => String(d.getDate()));
  renderAreaChart(ordersChartEl, dayLabels.map((label, i) => ({ label, value: orderCounts[i] })));

  analyticsStatus.textContent = '';
}

const ORDER_STATUS_BADGE = {
  paid: 'text-gold bg-gold/10',
  cancelled: 'text-bordeaux bg-bordeaux/10',
  failed: 'text-bordeaux bg-bordeaux/10',
};

function orderRowHtml(order) {
  const date = new Date(order.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const canEditManually = order.payment_status === 'pending' && !order.paystack_mode;
  const action = canEditManually
    ? `
      <div class="flex gap-2 flex-shrink-0">
        <button type="button" data-action="sent" class="label text-[10px] bg-bordeaux text-ivory px-4 py-2 hover:bg-bordeaux-dark transition-colors">Sent</button>
        <button type="button" data-action="cancel" class="label text-[10px] border border-blush px-4 py-2 hover:border-bordeaux hover:text-bordeaux transition-colors">Cancel</button>
      </div>
    `
    : `<span class="label text-[10px] px-3 py-2 flex-shrink-0 ${ORDER_STATUS_BADGE[order.payment_status] || 'text-ink/60 bg-blush/20'}">${order.payment_status.toUpperCase()}</span>`;

  return `
    <div class="admin-surface bg-white p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-6" data-order-id="${order.id}">
      <div class="flex-1 min-w-0">
        <p class="text-[13px] truncate">${escapeHtml(order.customer_name)} — <span class="text-ink/60">${escapeHtml(order.customer_email)}</span></p>
        <p class="text-[11px] text-ink/50 mt-1">${escapeHtml(order.reference)} · ${date}${order.paystack_mode === 'test' ? ' · Test payment' : ''}</p>
        ${order.oversold ? `<p class="text-[12px] text-bordeaux mt-1">Oversold: ${order.oversold.map(({ name, qty }) => `${escapeHtml(name)} (${qty} short)`).join(', ')}</p>` : ''}
      </div>
      <p class="text-[14px] font-medium flex-shrink-0">${order.currency === 'NGN' ? formatCurrency(order.amount) : escapeHtml(order.currency) + ' ' + Number(order.amount).toLocaleString('en-US')}</p>
      ${action}
    </div>
  `;
}

async function loadOrdersList() {
  const { data, error } = await supabaseClient.from('orders').select('*').order('created_at', { ascending: false }).limit(50);
  if (error) {
    ordersListStatusEl.textContent = `Failed to load orders: ${error.message}`;
    return;
  }
  const orders = data || [];
  ordersListEl.innerHTML = orders.map(orderRowHtml).join('');
  ordersListStatusEl.textContent = orders.length ? '' : 'No orders yet.';
}

ordersListEl.addEventListener('click', async (e) => {
  const action = e.target.getAttribute('data-action');
  if (action !== 'sent' && action !== 'cancel') return;
  const card = e.target.closest('[data-order-id]');
  const id = card.getAttribute('data-order-id');
  const nextStatus = action === 'sent' ? 'paid' : 'cancelled';
  const { error } = await supabaseClient.from('orders').update({ payment_status: nextStatus }).eq('id', id).is('paystack_mode', null);
  ordersListStatusEl.textContent = error ? `Failed to update: ${error.message}` : 'Updated.';
  if (!error) {
    await loadOrdersList();
    await loadAnalytics();
  }
});

function newsletterRowHtml(entry, isNew) {
  const date = new Date(entry.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `
    <div class="admin-surface bg-white p-4 flex items-center justify-between gap-4">
      <p class="text-[13px] truncate">${escapeHtml(entry.email)}</p>
      <div class="flex items-center gap-3 flex-shrink-0">
        ${isNew ? '<span class="label text-[9px] px-1.5 py-0.5 text-gold bg-gold/10">NEW THIS WEEK</span>' : ''}
        <p class="text-[11px] text-ink/50">${date}</p>
      </div>
    </div>
  `;
}

async function loadNewsletterSignups() {
  const { data, error } = await supabaseClient.from('guest_list').select('email, created_at').order('created_at', { ascending: false });
  if (error) {
    newsletterListStatusEl.textContent = `Failed to load signups: ${error.message}`;
    return;
  }
  const entries = data || [];
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  newsletterListEl.innerHTML = entries.map((entry) => newsletterRowHtml(entry, new Date(entry.created_at) >= weekAgo)).join('');
  newsletterListStatusEl.textContent = entries.length ? '' : 'No signups yet.';
}

function showAdmin() {
  loginView.classList.add('hidden');
  adminView.classList.remove('hidden');
  logoutBtn.classList.remove('hidden');
}

// Stock is nullable/untracked by default (empty field = always available,
// same as every product before this existed) — only an explicit 0 (or
// less) counts as sold out. isSoldOut() is the one place that rule lives,
// reused by both the admin badge here and the storefront pages.
function isSoldOut(product) {
  return product.stock !== null && product.stock !== undefined && Number(product.stock) <= 0;
}

function productCardHtml(product) {
  const isNew = !product.id;
  return `
    <div class="admin-surface bg-white p-5 flex flex-col md:flex-row gap-5" data-product-id="${product.id || ''}" data-is-new="${isNew}">
      <div class="w-full md:w-32 flex-shrink-0">
        <div class="relative mb-2">
          <img src="${product.image || 'https://placehold.co/240x300?text=No+image'}" alt="" class="w-full aspect-[4/5] object-cover bg-blush/20" data-role="image-preview" />
          ${isSoldOut(product) ? '<span class="label text-[9px] text-ivory bg-ink/80 px-2 py-1 absolute top-2 left-2">Sold out</span>' : ''}
        </div>
        <label class="label text-[10px] text-bordeaux underline-grow cursor-pointer">
          Change photo
          <input type="file" accept="image/*" class="hidden" data-field="image-upload" />
        </label>
        <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
      </div>
      <div class="flex-1 grid sm:grid-cols-2 gap-3">
        <label class="block text-[12px]">
          <span class="label text-[10px] text-ink/60 block mb-1">Name</span>
          <input type="text" value="${escapeHtml(product.name)}" data-field="name" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white" />
        </label>
        <label class="block text-[12px]">
          <span class="label text-[10px] text-ink/60 block mb-1">Category</span>
          <input type="text" value="${escapeHtml(product.category)}" data-field="category" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white" />
        </label>
        <label class="block text-[12px]">
          <span class="label text-[10px] text-ink/60 block mb-1">Price (₦)</span>
          <input type="number" step="0.01" value="${product.price ?? ''}" data-field="price" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white" />
        </label>
        <label class="block text-[12px]">
          <span class="label text-[10px] text-ink/60 block mb-1">Stock</span>
          <input type="number" step="1" min="0" value="${product.stock ?? ''}" placeholder="Untracked (always in stock)" data-field="stock" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white" />
        </label>
        <label class="block text-[12px]">
          <span class="label text-[10px] text-ink/60 block mb-1">Sizes (comma-separated)</span>
          <input type="text" value="${escapeHtml((product.sizes || []).join(', '))}" data-field="sizes" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white" />
        </label>
        <label class="block text-[12px] sm:col-span-2">
          <span class="label text-[10px] text-ink/60 block mb-1">Description</span>
          <textarea rows="2" data-field="description" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white">${escapeHtml(product.description || '')}</textarea>
        </label>
        <p class="text-[13px] text-bordeaux sm:col-span-2" data-role="save-problem" role="alert"></p>
      </div>
      <div class="flex md:flex-col gap-2 justify-end">
        <button type="button" data-action="save" class="label text-[10px] bg-bordeaux text-ivory px-4 py-2 hover:bg-bordeaux-dark transition-colors">Save</button>
        <button type="button" data-action="delete" class="label text-[10px] border border-blush px-4 py-2 hover:border-bordeaux hover:text-bordeaux transition-colors">Delete</button>
      </div>
    </div>
  `;
}

function renderProducts() {
  productsList.innerHTML = products.map(productCardHtml).join('');
}

function readCardFields(card) {
  const stockRaw = card.querySelector('[data-field="stock"]').value.trim();
  return {
    name: card.querySelector('[data-field="name"]').value.trim(),
    category: card.querySelector('[data-field="category"]').value.trim(),
    price: parseFloat(card.querySelector('[data-field="price"]').value) || 0,
    stock: stockRaw === '' ? null : Math.max(0, parseInt(stockRaw, 10) || 0),
    sizes: card.querySelector('[data-field="sizes"]').value.split(',').map((s) => s.trim()).filter(Boolean),
    description: card.querySelector('[data-field="description"]').value.trim(),
  };
}

// Paid orders lower stock while this page is open, so a save must not write
// back the number the page loaded with. Stock is only sent when the owner
// changed it, and then only if nothing has sold since; otherwise nothing is
// saved, what they typed stays put, and they're told the current number.
// Returns an error message, or '' once saved.
async function updateProduct(id, { stock, ...fields }) {
  const product = products.find((p) => p.id === id);
  const shownStock = product.stock ?? null;
  const stockChanged = stock !== shownStock;

  let update = supabaseClient.from('products').update(stockChanged ? { ...fields, stock } : fields).eq('id', id);
  if (stockChanged) update = shownStock === null ? update.is('stock', null) : update.eq('stock', shownStock);
  const { data: saved, error } = await update.select('id');
  if (error) return `Save failed: ${error.message}`;
  if (saved.length) return '';

  const { data: current, error: readError } = await supabaseClient.from('products').select('stock').eq('id', id).maybeSingle();
  if (readError) return `Save failed: ${readError.message}`;
  if (!current) return 'Not saved: this product no longer exists.';
  product.stock = current.stock;
  return `Not saved: stock for "${fields.name}" is now ${current.stock ?? 'untracked'}, it was ${shownStock ?? 'untracked'} when you opened this page. Check the stock number, then save again.`;
}

async function loadProductsPanel() {
  const { data, error } = await supabaseClient.from('products').select('*').order('created_at', { ascending: true });
  if (error) {
    productsStatus.textContent = `Failed to load products: ${error.message}`;
    return;
  }
  products = data || [];
  renderProducts();
}

function siteImageCardHtml(row) {
  return `
    <div class="admin-surface bg-white p-4" data-image-key="${row.key}">
      <img src="${row.value || 'https://placehold.co/400x300?text=No+image'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <p class="label text-[10px] text-ink/60 mb-2">${humanizeKey(row.key)}</p>
      <label class="label text-[10px] text-bordeaux underline-grow cursor-pointer">
        Change photo
        <input type="file" accept="image/*" class="hidden" data-role="image-upload" />
      </label>
      <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
    </div>
  `;
}

// Same as siteImageCardHtml, plus a subtitle field for the caption shown
// below this slot in the homepage DEBUT slider. subtitleRow may be absent
// (row hasn't been created in site_content yet) — the field still renders,
// keyed off the slot's own index, and creates the row on first save.
function debutCardHtml(imageRow, subtitleRow, index) {
  const subtitleKey = subtitleRow ? subtitleRow.key : `debut.subtitle_${index}`;
  const subtitleValue = subtitleRow ? subtitleRow.value : '';
  return `
    <div class="admin-surface bg-white p-4" data-image-key="${imageRow.key}">
      <img src="${imageRow.value || 'https://placehold.co/400x300?text=No+image'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <p class="label text-[10px] text-ink/60 mb-2">${humanizeKey(imageRow.key)}</p>
      <label class="label text-[10px] text-bordeaux underline-grow cursor-pointer">
        Change photo
        <input type="file" accept="image/*" class="hidden" data-role="image-upload" />
      </label>
      <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
      <label class="block mt-3">
        <span class="label text-[10px] text-ink/60 block mb-1">Subtitle</span>
        <input type="text" value="${escapeHtml(subtitleValue)}" data-subtitle-key="${subtitleKey}" placeholder="Shown below this photo in the slider" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[12px] bg-white" />
      </label>
    </div>
  `;
}

async function loadContentPanel() {
  const { data, error } = await supabaseClient.from('site_content').select('*').order('key', { ascending: true });
  if (error) {
    contentStatus.textContent = `Failed to load site copy: ${error.message}`;
    return;
  }
  const rows = data || [];
  const rowsByKey = Object.fromEntries(rows.map((row) => [row.key, row]));

  // Known image slots (from IMAGE_LABELS) always get a tile, even if the
  // site_content row hasn't been created yet — e.g. a key added to the
  // site after the initial Supabase seed ran never got inserted, and
  // would otherwise just silently never appear here to be filled in.
  // Saving a tile (handleSiteImageUpload) upserts, so the row is created
  // on first use either way.
  const knownImageKeys = Object.keys(IMAGE_LABELS).filter((key) => key.startsWith('images.'));
  const allImageKeys = [...new Set([...knownImageKeys, ...rows.map((row) => row.key).filter((key) => key.startsWith('images.'))])];
  const asRow = (key) => rowsByKey[key] || { key, value: '' };

  const debutRows = allImageKeys.filter((key) => key.startsWith('images.debut_')).sort().map(asRow);
  const debutSubtitleRows = rows.filter((row) => row.key.startsWith('debut.subtitle_'));
  const imageRows = allImageKeys.filter((key) => !key.startsWith('images.debut_')).sort().map(asRow);

  const dbTextRows = rows.filter((row) => !row.key.startsWith('images.') && !row.key.startsWith('debut.subtitle_') && row.key !== 'site.locked' && row.key !== 'lock.photos_alternate');
  const dbTextKeys = new Set(dbTextRows.map((row) => row.key));
  const missingTextRows = Object.keys(KNOWN_TEXT_DEFAULTS)
    .filter((key) => !dbTextKeys.has(key))
    .map((key) => ({ key, value: KNOWN_TEXT_DEFAULTS[key] }));
  const textRows = [...dbTextRows, ...missingTextRows];

  debutImagesList.innerHTML = debutRows
    .map((row, i) => debutCardHtml(row, debutSubtitleRows.find((s) => s.key === `debut.subtitle_${i + 1}`), i + 1))
    .join('');
  siteImagesList.innerHTML = imageRows.map(siteImageCardHtml).join('');

  contentForm.innerHTML = textRows
    .map((row) => {
      const long = row.value.length > 80;
      const field = long
        ? `<textarea rows="4" data-key="${row.key}" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white">${escapeHtml(row.value)}</textarea>`
        : `<input type="text" value="${escapeHtml(row.value)}" data-key="${row.key}" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[13px] bg-white" />`;
      return `
        <label class="block">
          <span class="label text-[10px] text-ink/60 block mb-2">${humanizeKey(row.key)}</span>
          ${field}
        </label>
      `;
    })
    .join('');
}

async function handleSiteImageUpload(e) {
  if (e.target.getAttribute('data-role') !== 'image-upload') return;
  const card = e.target.closest('[data-image-key]');
  const key = card.getAttribute('data-image-key');
  const file = e.target.files[0];
  if (!file) return;

  const uploadStatus = card.querySelector('[data-role="upload-status"]');
  const preview = card.querySelector('[data-role="image-preview"]');
  uploadStatus.textContent = 'Uploading…';

  const path = `${Date.now()}-${slugify(file.name)}`;
  const { error: uploadError } = await supabaseClient.storage.from('site-images').upload(path, file);
  if (uploadError) {
    uploadStatus.textContent = `Upload failed: ${uploadError.message}`;
    return;
  }

  const { data: publicData } = supabaseClient.storage.from('site-images').getPublicUrl(path);
  const { error: saveError } = await supabaseClient.from('site_content').upsert({ key, value: publicData.publicUrl });
  if (saveError) {
    uploadStatus.textContent = `Save failed: ${saveError.message}`;
    return;
  }
  preview.setAttribute('src', publicData.publicUrl);
  uploadStatus.textContent = 'Updated — live on the site now.';
}

siteImagesList.addEventListener('change', handleSiteImageUpload);
debutImagesList.addEventListener('change', handleSiteImageUpload);

// Debut subtitles autosave on blur, same pattern as the photo uploads —
// 'blur' doesn't bubble, so this needs the capture phase.
debutImagesList.addEventListener('blur', async (e) => {
  const key = e.target.getAttribute('data-subtitle-key');
  if (!key) return;
  const card = e.target.closest('[data-image-key]');
  const uploadStatus = card.querySelector('[data-role="upload-status"]');
  const { error } = await supabaseClient.from('site_content').upsert({ key, value: e.target.value });
  uploadStatus.textContent = error ? `Save failed: ${error.message}` : 'Subtitle saved.';
}, true);

productsList.addEventListener('click', async (e) => {
  const card = e.target.closest('[data-product-id], [data-is-new]');
  if (!card) return;
  const action = e.target.getAttribute('data-action');
  if (!action) return;

  if (action === 'save') {
    const fields = readCardFields(card);
    const isNew = card.getAttribute('data-is-new') === 'true';
    const existingId = card.getAttribute('data-product-id');
    const id = isNew ? slugify(fields.name) : existingId;

    if (!id) {
      productsStatus.textContent = 'Enter a product name before saving.';
      return;
    }

    const imagePreview = card.querySelector('[data-role="image-preview"]').getAttribute('src');
    const image = imagePreview.startsWith('https://placehold.co') ? null : imagePreview;

    let problem;
    if (isNew) {
      const { error } = await supabaseClient.from('products').insert({ id, ...fields, image });
      problem = error ? `Save failed: ${error.message} — try a different name, that id may already exist.` : '';
    } else {
      problem = await updateProduct(existingId, { ...fields, image });
    }

    // Shown on the card itself: the status line is below the whole list.
    card.querySelector('[data-role="save-problem"]').textContent = problem;
    productsStatus.textContent = problem || `Saved "${fields.name}".`;
    if (!problem) await loadProductsPanel();
  }

  if (action === 'delete') {
    const existingId = card.getAttribute('data-product-id');
    if (!existingId) {
      card.remove();
      return;
    }
    if (e.target.getAttribute('data-confirm') !== 'true') {
      e.target.textContent = 'Click again to confirm';
      e.target.setAttribute('data-confirm', 'true');
      return;
    }
    const { error } = await supabaseClient.from('products').delete().eq('id', existingId);
    productsStatus.textContent = error ? `Delete failed: ${error.message}` : 'Product deleted.';
    if (!error) await loadProductsPanel();
  }
});

productsList.addEventListener('change', async (e) => {
  if (e.target.getAttribute('data-field') !== 'image-upload') return;
  const card = e.target.closest('[data-product-id], [data-is-new]');
  const file = e.target.files[0];
  if (!file) return;

  const uploadStatus = card.querySelector('[data-role="upload-status"]');
  const preview = card.querySelector('[data-role="image-preview"]');
  uploadStatus.textContent = 'Uploading…';

  const path = `${Date.now()}-${slugify(file.name)}`;
  const { error: uploadError } = await supabaseClient.storage.from('product-images').upload(path, file);
  if (uploadError) {
    uploadStatus.textContent = `Upload failed: ${uploadError.message}`;
    return;
  }

  const { data } = supabaseClient.storage.from('product-images').getPublicUrl(path);
  preview.setAttribute('src', data.publicUrl);
  uploadStatus.textContent = 'Uploaded — click Save to apply.';
});

addProductBtn.addEventListener('click', () => {
  products.unshift({ id: null, name: '', category: '', price: 0, sizes: [], image: '', description: '' });
  renderProducts();
});

// THE VAULT: an open-ended gallery (unlike the fixed Debut slots) — same
// upload-then-Save-to-apply pattern as Products, reusing the site-images
// storage bucket since these are editorial photos, not product shots.
function vaultCardHtml(photo) {
  const isNew = !photo.id;
  return `
    <div class="admin-surface bg-white p-4" data-vault-id="${photo.id || ''}" data-is-new="${isNew}">
      <img src="${photo.image || 'https://placehold.co/400x300?text=Upload+photo'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <label class="label text-[10px] text-bordeaux underline-grow cursor-pointer">
        ${photo.image ? 'Change photo' : 'Upload photo'}
        <input type="file" accept="image/*" class="hidden" data-role="image-upload" />
      </label>
      <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
      <label class="block mt-3">
        <span class="label text-[10px] text-ink/60 block mb-1">Name</span>
        <input type="text" value="${escapeHtml(photo.name || '')}" data-field="name" placeholder="e.g. Golf Day, 2024" class="w-full border border-blush focus:border-bordeaux outline-none px-3 py-2 text-[12px] bg-white" />
      </label>
      <div class="flex gap-2 mt-3">
        <button type="button" data-action="save" class="label text-[10px] bg-bordeaux text-ivory px-4 py-2 hover:bg-bordeaux-dark transition-colors">Save</button>
        <button type="button" data-action="delete" class="label text-[10px] border border-blush px-4 py-2 hover:border-bordeaux hover:text-bordeaux transition-colors">Delete</button>
      </div>
    </div>
  `;
}

function renderVaultImages() {
  vaultImagesList.innerHTML = vaultImages.map(vaultCardHtml).join('');
}

async function loadVaultImages() {
  const { data, error } = await supabaseClient.from('vault_images').select('*').order('created_at', { ascending: true });
  if (error) {
    vaultImagesStatus.textContent = `Failed to load The Vault: ${error.message}`;
    return;
  }
  vaultImages = data || [];
  renderVaultImages();
}

vaultImagesList.addEventListener('click', async (e) => {
  const card = e.target.closest('[data-vault-id], [data-is-new]');
  if (!card) return;
  const action = e.target.getAttribute('data-action');
  if (!action) return;

  if (action === 'save') {
    const name = card.querySelector('[data-field="name"]').value.trim();
    const isNew = card.getAttribute('data-is-new') === 'true';
    const existingId = card.getAttribute('data-vault-id');
    const imagePreview = card.querySelector('[data-role="image-preview"]').getAttribute('src');
    const image = imagePreview.startsWith('https://placehold.co') ? null : imagePreview;

    if (!image) {
      vaultImagesStatus.textContent = 'Upload a photo before saving.';
      return;
    }

    const { error } = isNew
      ? await supabaseClient.from('vault_images').insert({ name, image })
      : await supabaseClient.from('vault_images').update({ name, image }).eq('id', existingId);

    vaultImagesStatus.textContent = error ? `Save failed: ${error.message}` : 'Saved to The Vault.';
    if (!error) await loadVaultImages();
  }

  if (action === 'delete') {
    const existingId = card.getAttribute('data-vault-id');
    if (!existingId) {
      card.remove();
      return;
    }
    if (e.target.getAttribute('data-confirm') !== 'true') {
      e.target.textContent = 'Click again to confirm';
      e.target.setAttribute('data-confirm', 'true');
      return;
    }
    const { error } = await supabaseClient.from('vault_images').delete().eq('id', existingId);
    vaultImagesStatus.textContent = error ? `Delete failed: ${error.message}` : 'Photo removed from The Vault.';
    if (!error) await loadVaultImages();
  }
});

vaultImagesList.addEventListener('change', async (e) => {
  if (e.target.getAttribute('data-role') !== 'image-upload') return;
  const card = e.target.closest('[data-vault-id], [data-is-new]');
  const file = e.target.files[0];
  if (!file) return;

  const uploadStatus = card.querySelector('[data-role="upload-status"]');
  const preview = card.querySelector('[data-role="image-preview"]');
  uploadStatus.textContent = 'Uploading…';

  const path = `${Date.now()}-${slugify(file.name)}`;
  const { error: uploadError } = await supabaseClient.storage.from('site-images').upload(path, file);
  if (uploadError) {
    uploadStatus.textContent = `Upload failed: ${uploadError.message}`;
    return;
  }

  const { data } = supabaseClient.storage.from('site-images').getPublicUrl(path);
  preview.setAttribute('src', data.publicUrl);
  uploadStatus.textContent = 'Uploaded — click Save to apply.';
});

addVaultPhotoBtn.addEventListener('click', () => {
  vaultImages.unshift({ id: null, name: '', image: '' });
  renderVaultImages();
});

// Locked-page photo set — a single field (just the image), so unlike
// Vault/Products there's no separate Save step: uploading immediately
// inserts (new card) or updates (existing card) the row, same pattern as
// the single-slot site image tiles above.
function lockPhotoCardHtml(photo) {
  return `
    <div class="admin-surface bg-white p-4" data-lock-photo-id="${photo.id || ''}">
      <img src="${photo.image || 'https://placehold.co/400x300?text=Upload+photo'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <label class="label text-[10px] text-bordeaux underline-grow cursor-pointer">
        ${photo.image ? 'Change photo' : 'Upload photo'}
        <input type="file" accept="image/*" class="hidden" data-role="image-upload" />
      </label>
      <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
      <button type="button" data-action="delete" class="label text-[10px] text-ink/50 hover:text-bordeaux transition-colors mt-3">Delete</button>
    </div>
  `;
}

function renderLockPhotos() {
  lockPhotosList.innerHTML = lockPhotos.map(lockPhotoCardHtml).join('');
}

async function loadLockPhotosPanel() {
  const { data, error } = await supabaseClient.from('lock_photos').select('*').order('created_at', { ascending: true });
  if (error) {
    lockPhotosStatus.textContent = `Failed to load locked-page photos: ${error.message}`;
    return;
  }
  lockPhotos = data || [];
  renderLockPhotos();
}

lockPhotosList.addEventListener('change', async (e) => {
  if (e.target.getAttribute('data-role') !== 'image-upload') return;
  const card = e.target.closest('[data-lock-photo-id]');
  const file = e.target.files[0];
  if (!file) return;

  const uploadStatus = card.querySelector('[data-role="upload-status"]');
  const preview = card.querySelector('[data-role="image-preview"]');
  uploadStatus.textContent = 'Uploading…';

  const path = `${Date.now()}-${slugify(file.name)}`;
  const { error: uploadError } = await supabaseClient.storage.from('site-images').upload(path, file);
  if (uploadError) {
    uploadStatus.textContent = `Upload failed: ${uploadError.message}`;
    return;
  }

  const { data: publicData } = supabaseClient.storage.from('site-images').getPublicUrl(path);
  const existingId = card.getAttribute('data-lock-photo-id');
  const { data: savedRow, error: saveError } = existingId
    ? await supabaseClient.from('lock_photos').update({ image: publicData.publicUrl }).eq('id', existingId).select().single()
    : await supabaseClient.from('lock_photos').insert({ image: publicData.publicUrl }).select().single();

  if (saveError) {
    uploadStatus.textContent = `Save failed: ${saveError.message}`;
    return;
  }
  preview.setAttribute('src', publicData.publicUrl);
  card.setAttribute('data-lock-photo-id', savedRow.id);
  uploadStatus.textContent = 'Updated — live on the site now.';
});

lockPhotosList.addEventListener('click', async (e) => {
  if (e.target.getAttribute('data-action') !== 'delete') return;
  const card = e.target.closest('[data-lock-photo-id]');
  const existingId = card.getAttribute('data-lock-photo-id');
  if (!existingId) {
    card.remove();
    return;
  }
  if (e.target.getAttribute('data-confirm') !== 'true') {
    e.target.textContent = 'Click again to confirm';
    e.target.setAttribute('data-confirm', 'true');
    return;
  }
  const { error } = await supabaseClient.from('lock_photos').delete().eq('id', existingId);
  lockPhotosStatus.textContent = error ? `Delete failed: ${error.message}` : 'Photo removed.';
  if (!error) await loadLockPhotosPanel();
});

addLockPhotoBtn.addEventListener('click', () => {
  lockPhotos.unshift({ id: null, image: '' });
  renderLockPhotos();
});

async function loadLockPhotosAlternateToggle() {
  const { data, error } = await supabaseClient.from('site_content').select('value').eq('key', 'lock.photos_alternate').maybeSingle();
  const alternate = !error && data?.value === 'true';
  lockPhotosAlternateText.textContent = alternate
    ? 'On — rotates through every photo below, 30 minutes apart.'
    : 'Off — always shows the first photo below.';
  lockPhotosAlternateBtn.textContent = alternate ? 'Turn off' : 'Turn on';
  lockPhotosAlternateBtn.dataset.alternate = String(alternate);
}

lockPhotosAlternateBtn.addEventListener('click', async () => {
  const next = lockPhotosAlternateBtn.dataset.alternate !== 'true';
  const { error } = await supabaseClient.from('site_content').upsert({ key: 'lock.photos_alternate', value: String(next) });
  if (error) {
    lockPhotosAlternateText.textContent = `Failed to update: ${error.message}`;
    return;
  }
  await loadLockPhotosAlternateToggle();
});

contentForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const rows = [...contentForm.querySelectorAll('[data-key]')].map((el) => ({
    key: el.getAttribute('data-key'),
    value: el.value,
  }));
  const { error } = await supabaseClient.from('site_content').upsert(rows);
  contentStatus.textContent = error ? `Save failed: ${error.message}` : 'Site copy saved.';
});

async function loadLockStatus() {
  const { data, error } = await supabaseClient.from('site_content').select('value').eq('key', 'site.locked').maybeSingle();
  const locked = !error && data?.value === 'true';
  lockStatusText.textContent = locked
    ? 'The site is locked — visitors only see a landing page.'
    : 'The site is live and visible to everyone.';
  lockToggleBtn.textContent = locked ? 'Unlock site' : 'Lock site';
  lockToggleBtn.dataset.locked = String(locked);
}

lockToggleBtn.addEventListener('click', async () => {
  const next = lockToggleBtn.dataset.locked !== 'true';
  if (next && !confirm('Lock the site? Visitors will only see a landing page until you unlock it.')) return;
  const { error } = await supabaseClient.from('site_content').upsert({ key: 'site.locked', value: String(next) });
  if (error) {
    lockStatusText.textContent = `Failed to update: ${error.message}`;
    return;
  }
  await loadLockStatus();
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.classList.add('hidden');
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    loginError.textContent = error.message;
    loginError.classList.remove('hidden');
    return;
  }
  showAdmin();
  await Promise.all([loadProductsPanel(), loadContentPanel(), loadLockStatus(), loadAnalytics(), loadOrdersList(), loadNewsletterSignups(), loadVaultImages(), loadLockPhotosPanel(), loadLockPhotosAlternateToggle()]);
});

// Creating a login needs the secret key, so api/admin/logins.js does it after
// checking who is asking.
const loginCreateForm = document.getElementById('login-create-form');
const loginsList = document.getElementById('logins-list');
const loginsStatus = document.getElementById('logins-status');

function sayLogins(text, isError = false) {
  loginsStatus.textContent = text;
  loginsStatus.classList.toggle('text-bordeaux', isError);
}

async function loginsRequest(options = {}) {
  const { data } = await supabaseClient.auth.getSession();
  const response = await fetch('/api/admin/logins', {
    ...options,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw new Error(result?.error || 'Could not reach the login service. Please try again.');
  return result;
}

async function loadLogins() {
  const { logins } = await loginsRequest();
  loginsList.innerHTML = logins.map(({ id, email, last_sign_in_at, you }) => `
    <div class="border border-blush p-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p class="text-[13px] truncate">${escapeHtml(email)}${you ? ' (you)' : ''}</p>
      <p class="text-[11px] text-ink/50 flex-shrink-0">${last_sign_in_at ? 'Last in ' + new Date(last_sign_in_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Never signed in'}</p>
      ${you ? '' : `<button type="button" data-reset-login="${escapeHtml(id)}" data-email="${escapeHtml(email)}" class="w-full text-left text-[12px] text-bordeaux underline underline-offset-4 hover:text-bordeaux-dark active:opacity-60 transition-colors">Set a new password</button>`}
    </div>`).join('');
}

// The same form creates a login, or sets a new password for the one picked.
let resettingLogin = null;
function pickLogin(id, email) {
  resettingLogin = id;
  const field = document.getElementById('new-login-email');
  field.value = email;
  field.readOnly = Boolean(id);
  document.getElementById('login-submit').textContent = id ? 'Set new password' : 'Create login';
  document.getElementById('login-cancel').classList.toggle('hidden', !id);
}
loginsList.addEventListener('click', (e) => {
  const { resetLogin, email } = e.target.dataset;
  if (!resetLogin) return;
  pickLogin(resetLogin, email);
  sayLogins('');
  document.getElementById('new-login-password').focus();
});
document.getElementById('login-cancel').addEventListener('click', () => {
  loginCreateForm.reset();
  pickLogin(null, '');
  sayLogins('');
});

loginCreateForm.closest('details').addEventListener('toggle', (e) => {
  if (e.target.open) loadLogins().catch((error) => sayLogins(error.message, true));
});

loginCreateForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = document.getElementById('login-submit');
  const id = resettingLogin;
  button.disabled = true;
  sayLogins('Saving…');
  try {
    const { email } = await loginsRequest({
      method: id ? 'PUT' : 'POST',
      body: JSON.stringify({
        id,
        email: document.getElementById('new-login-email').value,
        password: document.getElementById('new-login-password').value,
      }),
    });
    loginCreateForm.reset();
    pickLogin(null, '');
    sayLogins(`${id ? 'New password set' : 'Login created'} for ${email}. Ask them to change the password after signing in.`);
    await loadLogins().catch(() => {});
  } catch (error) {
    sayLogins(error.message, true);
  } finally {
    button.disabled = false;
  }
});

// Each login changes its own password. The current one is checked first, so an
// unattended signed-in screen is not enough to take the account over.
const passwordForm = document.getElementById('password-form');
const passwordStatus = document.getElementById('password-status');

passwordForm.closest('details').addEventListener('toggle', async () => {
  const { data } = await supabaseClient.auth.getSession();
  const email = data.session?.user.email || '';
  document.getElementById('password-account').textContent = email || 'your login';
  document.getElementById('password-username').value = email;
});

passwordForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = passwordForm.querySelector('button');
  const say = (text, isError) => {
    passwordStatus.textContent = text;
    passwordStatus.classList.toggle('text-bordeaux', isError);
  };
  const current = document.getElementById('current-password').value;
  const next = document.getElementById('new-password').value;
  if (next.length < 10) return say('Use at least 10 characters.', true);
  if (next !== document.getElementById('confirm-password').value) return say('The new passwords do not match.', true);
  if (next === current) return say('Choose a password you are not already using.', true);

  button.disabled = true;
  say('Changing…', false);
  try {
    const { data } = await supabaseClient.auth.getSession();
    const email = data.session?.user.email;
    if (!email) return say('Your session has ended. Log in again first.', true);
    const { error: wrong } = await supabaseClient.auth.signInWithPassword({ email, password: current });
    if (wrong) return say(wrong.code === 'invalid_credentials' ? 'The current password is not right.' : wrong.message, true);
    const { error } = await supabaseClient.auth.updateUser({ password: next });
    if (error) return say(`Password not changed: ${error.message}`, true);
    passwordForm.reset();
    const { error: stillIn } = await supabaseClient.auth.signOut({ scope: 'others' });
    say(stillIn ? 'Password changed, but other devices may still be logged in.' : 'Password changed.', false);
  } catch {
    say('Could not reach the server. Try your new password before changing it again.', true);
  } finally {
    button.disabled = false;
  }
});

// Every password box gets an eye to show what was typed.
const EYE = '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"></path><circle cx="12" cy="12" r="2.8"></circle>';
document.querySelectorAll('input[type="password"]').forEach((input) => {
  const wrap = document.createElement('div');
  wrap.className = 'relative';
  input.replaceWith(wrap);
  wrap.append(input);
  input.classList.add('!pr-12');
  const eye = document.createElement('button');
  eye.type = 'button';
  eye.className = 'absolute inset-y-0 right-0 w-12 flex items-center justify-center text-ink/50 hover:text-bordeaux active:opacity-60 transition-colors';
  const draw = () => {
    const shown = input.type === 'text';
    eye.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
    eye.innerHTML = `<svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">${EYE}${shown ? '<path d="M4 20L20 4"></path>' : ''}</svg>`;
  };
  eye.addEventListener('click', () => { input.type = input.type === 'text' ? 'password' : 'text'; draw(); });
  // Never leave a password on screen once it has been sent.
  input.form.addEventListener('submit', () => { input.type = 'password'; draw(); });
  draw();
  wrap.append(eye);
});

document.getElementById('forgot-btn').addEventListener('click', async (e) => {
  const email = document.getElementById('login-email');
  const status = document.getElementById('forgot-status');
  if (!email.reportValidity()) return;
  e.target.disabled = true;
  const { error } = await supabaseClient.auth.resetPasswordForEmail(email.value, { redirectTo: location.origin + location.pathname });
  // The same words either way, so this can't be used to find out who has a login.
  status.textContent = error?.status === 429
    ? 'Too many reset emails. Wait an hour, or ask another admin to set a new password for you.'
    : 'If that email has a login, a reset link is on its way. If nothing arrives, ask another admin to set a new password for you.';
  e.target.disabled = false;
});

function showReset() {
  loginView.classList.add('hidden');
  adminView.classList.add('hidden');
  document.getElementById('reset-view').classList.remove('hidden');
}

document.getElementById('reset-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const password = document.getElementById('reset-password').value;
  const status = document.getElementById('reset-status');
  if (password.length < 10) { status.textContent = 'Use at least 10 characters.'; return; }
  status.textContent = 'Saving…';
  const { error } = await supabaseClient.auth.updateUser({ password });
  if (error) { status.textContent = `Password not changed: ${error.message}`; return; }
  await supabaseClient.auth.signOut({ scope: 'others' });
  location.replace(location.pathname);
});

logoutBtn.addEventListener('click', async () => {
  await supabaseClient.auth.signOut();
  showLogin();
});

(async () => {
  if (!supabaseClient) {
    document.getElementById('login-form').innerHTML =
      '<p class="text-[13px] text-bordeaux">Supabase isn\'t configured yet — add your project URL and anon key to assets/supabase-client.js.</p>';
    return;
  }
  const { data } = await supabaseClient.auth.getSession();
  if (linkParams.get('type') === 'recovery' && data.session) {
    showReset();
    return;
  }
  if (linkParams.has('error')) {
    showLogin();
    loginError.textContent = 'That reset link has expired or was already used. Ask for a new one.';
    loginError.classList.remove('hidden');
    return;
  }
  if (data.session) {
    showAdmin();
    await Promise.all([loadProductsPanel(), loadContentPanel(), loadLockStatus(), loadAnalytics(), loadOrdersList(), loadNewsletterSignups(), loadVaultImages(), loadLockPhotosPanel(), loadLockPhotosAlternateToggle()]);
  } else {
    showLogin();
  }
})();
