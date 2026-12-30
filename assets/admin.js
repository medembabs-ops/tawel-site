// Tawel Style — admin panel: login, product CRUD, site copy editor.

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

// escapeHtml leaves quotes alone, which would end an attribute early.
function escapeAttr(str) {
  return escapeHtml(str).replaceAll('"', '&quot;');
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
  'images.about_photo': 'The House — photo',
  'images.lock_logo': 'Locked page — logo',
  'images.lock_tagline': 'Locked page — tagline',
  'images.lock_photo': 'Locked page — photo (fallback, used only if no photos are added below)',
  'images.debut_1': 'Photo 1',
  'images.debut_2': 'Photo 2',
  'images.debut_3': 'Photo 3',
  'images.debut_4': 'Photo 4',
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
  // "0" weeks turns preorders off (see preorder() in main.js).
  'preorder.weeks': '3',
  'preorder.reason': 'festive season production breaks',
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
}

function formatCurrency(n) {
  return '₦' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

// Plain-SVG area chart — no charting library. `data` is [{ label, value }]:
// a gradient-filled line, anchored to a baseline, with the value written over
// each day that has one.
function renderAreaChart(container, data) {
  // Drawn at its real width, so the text stays readable on a phone.
  const width = container.clientWidth || 640;
  const chartHeight = 190;
  const top = 24;
  const maxValue = Math.max(1, ...data.map((d) => d.value));
  const stepX = data.length > 1 ? width / (data.length - 1) : 0;

  const points = data.map((d, i) => [
    data.length > 1 ? i * stepX : width / 2,
    chartHeight - (d.value / maxValue) * (chartHeight - top),
  ]);

  const linePath = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L${width},${chartHeight} L0,${chartHeight} Z`;

  const dots = points.map(([x, y], i) => `
    <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="#63010F" />
    ${data[i].value ? `<text x="${x.toFixed(1)}" y="${(y - 9).toFixed(1)}" font-size="13" font-weight="600" fill="#1A1315" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}" font-family="Inter, sans-serif">${data[i].value}</text>` : ''}
  `).join('');

  // Every other day, so the dates stay readable on a phone.
  const labels = points.map(([x], i) => i % 2 && i !== points.length - 1 ? '' : i === points.length - 2 ? '' : `
    <text x="${x.toFixed(1)}" y="${chartHeight + 20}" font-size="13" fill="#655B5D" text-anchor="${i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}" font-family="Inter, sans-serif">${escapeHtml(data[i].label)}</text>
  `).join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${width} ${chartHeight + 28}" class="w-full h-auto">
      <defs>
        <linearGradient id="fill-${container.id}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#63010F" stop-opacity="0.3" />
          <stop offset="100%" stop-color="#63010F" stop-opacity="0" />
        </linearGradient>
      </defs>
      <line x1="0" y1="${chartHeight}" x2="${width}" y2="${chartHeight}" stroke="#CAAAAA" stroke-width="1" />
      <path d="${areaPath}" fill="url(#fill-${container.id})" />
      <path d="${linePath}" fill="none" stroke="#63010F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
      ${dots}
      ${labels}
    </svg>
  `;
}

function statTileHtml(label, value, note) {
  return `
    <div class="card p-5">
      <p class="soft mb-2">${escapeHtml(label)}</p>
      <p class="nums font-semibold tracking-tight text-[24px] leading-none mb-2">${value}</p>
      <p class="soft text-[13px]">${escapeHtml(note)}</p>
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

let orders = [];
let guests = [];
let orderFilter = 'ship';

const isPaid = (order) => order.payment_status === 'paid';
const needsShipping = (order) => isPaid(order) && order.paystack_mode !== 'test' && !order.shipped_at;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const shortDate = (value) => new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// The overview is worked out from what the other panels have loaded.
function renderOverview() {
  const real = orders.filter((order) => order.paystack_mode !== 'test');
  const paid = real.filter(isPaid);
  const weekAgo = Date.now() - 7 * 864e5;
  const recent = (rows) => rows.filter((row) => new Date(row.created_at) >= weekAgo);
  const revenue = (rows) => rows.filter((order) => order.currency === 'NGN').reduce((sum, order) => sum + Number(order.amount), 0);
  const toShip = real.filter(needsShipping);

  const week = visitors ? visitorSum(7) : null;
  analyticsStats.innerHTML = [
    statTileHtml('Visitors today', visitors ? visitorSum(1).toLocaleString('en-US') : '–', visitors ? `${week.toLocaleString('en-US')} in the last 7 days` : 'See the Visitors page'),
    statTileHtml('Revenue', formatCurrency(revenue(paid)), `${formatCurrency(revenue(recent(paid)))} in the last 7 days`),
    statTileHtml('Paid orders', paid.length, `${recent(paid).length} in the last 7 days`),
    statTileHtml('To ship', toShip.length, toShip.length ? 'Paid and waiting' : 'All caught up'),
    statTileHtml('Guest list', guests.length, `${recent(guests).length} in the last 7 days`),
  ].join('');
  document.getElementById('to-ship-count').textContent = toShip.length || '';

  const days = lastNDays(14);
  const counts = countByDay(paid, days);
  renderAreaChart(ordersChartEl, days.map((day, i) => ({ label: String(day.getDate()), value: counts[i] })));

  const names = (rows) => rows.map((product) => product.name).join(', ');
  const saved = products.filter((product) => product.id);
  const soldOut = saved.filter(isSoldOut);
  const low = saved.filter((product) => product.stock > 0 && product.stock <= 3);
  const untracked = saved.filter((product) => product.stock === null);
  const oversold = toShip.filter((order) => order.oversold);
  const attention = [
    oversold.length && ['orders', `${plural(oversold.length, 'order')} oversold`, 'Restock or refund before shipping.'],
    toShip.length && ['orders', `${plural(toShip.length, 'order')} to ship`, 'Paid and waiting to be sent.'],
    deliveryFees && !Object.keys(deliveryFees).length && ['delivery', 'No delivery fees set', 'Delivery is free until you add them.'],
    soldOut.length && ['products', `${plural(soldOut.length, 'product')} sold out`, names(soldOut)],
    low.length && ['products', `${plural(low.length, 'product')} running low`, names(low)],
    untracked.length && ['products', `${plural(untracked.length, 'product')} without a stock number`, 'These never show as sold out.'],
  ].filter(Boolean);
  document.getElementById('attention-list').innerHTML = attention.map(([panel, title, text]) => `
    <li><a href="#${panel}" class="block py-3 hover:text-bordeaux active:opacity-60"><span class="font-medium">${escapeHtml(title)}</span><br><span class="soft text-[13px]">${escapeHtml(text)}</span></a></li>
  `).join('') || '<li class="soft py-3">Nothing right now.</li>';
}

const ORDER_FILTERS = {
  ship: ['To ship', needsShipping],
  shipped: ['Shipped', (order) => Boolean(order.shipped_at)],
  unfinished: ['Not paid', (order) => !isPaid(order)],
  all: ['All', () => true],
};

function orderBadge(order) {
  if (order.shipped_at) return ['Shipped', 'badge-good'];
  if (isPaid(order)) return order.paystack_mode === 'test' ? ['Test, paid', ''] : ['To ship', 'badge-due'];
  return { pending: ['Payment not finished', ''], cancelled: ['Cancelled', ''], failed: ['Payment failed', 'badge-bad'] }[order.payment_status];
}

function addressLines(order) {
  const a = order.shipping_address || {};
  return [order.customer_name, a.address, a.landmark && `Near ${a.landmark}`, [a.city, a.postcode].filter(Boolean).join(' '), a.state, a.country, a.phone].filter(Boolean);
}

function orderMoney(order, amount) {
  return order.currency === 'NGN' ? formatCurrency(amount) : `${escapeHtml(order.currency)} ${Number(amount).toLocaleString('en-US')}`;
}

function orderRowHtml(order) {
  const [status, tone] = orderBadge(order);
  const items = Array.isArray(order.items) ? order.items : [];
  const pieces = items.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  // Orders from before Worker-owned checkout are settled by hand.
  const legacy = order.payment_status === 'pending' && !order.paystack_mode;
  const canShip = isPaid(order) && 'shipped_at' in order;
  return `
    <details class="row" data-order-id="${order.id}">
      <summary class="flex items-center gap-4 px-5 py-4">
        <span class="flex-1 min-w-0">
          <span class="block font-medium truncate">${escapeHtml(order.customer_name)}</span>
          <span class="block soft text-[13px]">${shortDate(order.created_at)}, ${plural(pieces, 'piece')}</span>
        </span>
        <span class="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-5">
          <span class="nums font-medium">${orderMoney(order, order.amount)}</span>
          <span class="badge ${tone}">${status}</span>
        </span>
        <svg class="chevron h-4 w-4 soft flex-none" stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>
      </summary>
      <div class="px-5 pt-2 pb-6 grid md:grid-cols-[3fr_2fr] gap-8">
        <div>
          ${order.oversold ? `<p class="badge badge-bad !whitespace-normal !rounded mb-3">Oversold: ${order.oversold.map(({ name, qty }) => `${escapeHtml(name)} (${qty} short)`).join(', ')}. Restock or refund in Bachs.</p>` : ''}
          <h2 class="text-[16px] mb-2">What to send</h2>
          <ul class="list">${items.map((item) => `
            <li class="flex justify-between gap-4 py-2"><span>${escapeHtml(item.name || item.id)}<span class="block soft text-[13px]">${item.size ? `Size ${escapeHtml(item.size)}, ` : ''}quantity ${Number(item.qty)}</span></span><span class="nums">${orderMoney(order, Number(item.price) * Number(item.qty))}</span></li>`).join('')}
            ${order.shipping_address?.delivery_fee === undefined ? '' : `<li class="flex justify-between gap-4 py-2"><span>Delivery</span><span class="nums">${order.shipping_address.delivery_fee ? orderMoney(order, order.shipping_address.delivery_fee) : 'Free'}</span></li>`}
            ${order.discount_code ? `<li class="flex justify-between gap-4 py-2"><span>Discount ${escapeHtml(order.discount_code)}</span><span class="nums">-${orderMoney(order, order.discount)}</span></li>` : ''}
          </ul>
        </div>
        <div>
          <h2 class="text-[16px] mb-2">Where to send it</h2>
          <address class="not-italic mb-2" data-role="address">${addressLines(order).map(escapeHtml).join('<br>')}</address>
          ${order.shipping_address?.phone ? `<p><a class="link-btn" href="tel:${escapeAttr(order.shipping_address.phone.replace(/[^\d+]/g, ''))}">Call ${escapeHtml(order.shipping_address.phone)}</a></p>` : ''}
          <p class="mb-3"><a class="link-btn" href="mailto:${encodeURIComponent(order.customer_email)}">${escapeHtml(order.customer_email)}</a></p>
          <p class="soft text-[12px] break-all mb-4">${escapeHtml(order.reference)}${order.shipped_at ? `<br>Shipped ${shortDate(order.shipped_at)}` : ''}</p>
          <div class="flex flex-wrap gap-2">
            ${canShip ? `<button type="button" data-action="${order.shipped_at ? 'unship' : 'ship'}" class="btn ${order.shipped_at ? '' : 'btn-primary'}">${order.shipped_at ? 'Mark as not shipped' : 'Mark as shipped'}</button>` : ''}
            ${legacy ? '<button type="button" data-action="paid" class="btn btn-primary">Mark as paid</button><button type="button" data-action="cancel" class="btn">Cancel order</button>' : ''}
            <button type="button" data-action="copy" class="btn">Copy address</button>
          </div>
        </div>
      </div>
    </details>
  `;
}

function renderOrders() {
  const term = document.getElementById('order-search').value.trim().toLowerCase();
  document.getElementById('order-filters').innerHTML = Object.entries(ORDER_FILTERS).map(([key, [label, test]]) => `
    <button type="button" data-filter="${key}" aria-pressed="${key === orderFilter}">${label} <span class="nums">${orders.filter(test).length}</span></button>`).join('');
  const shown = orders.filter(ORDER_FILTERS[orderFilter][1])
    .filter((order) => !term || [order.customer_name, order.customer_email, order.shipping_address?.phone, order.reference].join(' ').toLowerCase().includes(term));
  ordersListEl.innerHTML = shown.map(orderRowHtml).join('');
  ordersListStatusEl.textContent = shown.length ? '' : term ? 'No orders match that search.' : { ship: 'Nothing to ship right now.', all: 'No orders yet.' }[orderFilter] || 'None yet.';
}

async function loadOrdersList() {
  const { data, error } = await supabaseClient.from('orders').select('*').order('created_at', { ascending: false }).limit(1000);
  analyticsStatus.textContent = error ? `Could not load orders: ${error.message}` : '';
  if (error) {
    ordersListStatusEl.textContent = analyticsStatus.textContent;
    return;
  }
  orders = data || [];
  renderOrders();
  renderOverview();
  renderDiscounts();
}

document.getElementById('order-search').addEventListener('input', renderOrders);
document.getElementById('order-filters').addEventListener('click', (e) => {
  const button = e.target.closest('[data-filter]');
  if (!button) return;
  orderFilter = button.dataset.filter;
  renderOrders();
});
document.getElementById('orders-refresh').addEventListener('click', loadOrdersList);

const ordersToast = document.getElementById('orders-toast');
ordersListEl.addEventListener('click', async (e) => {
  const action = e.target.getAttribute('data-action');
  if (!action) return;
  const card = e.target.closest('[data-order-id]');
  const id = Number(card.getAttribute('data-order-id'));

  if (action === 'copy') {
    const order = orders.find((entry) => entry.id === id);
    const copied = await navigator.clipboard.writeText(addressLines(order).join('\n')).then(() => true, () => false);
    ordersToast.textContent = copied ? 'Address copied.' : 'Could not copy. Select the address instead.';
    return;
  }

  e.target.disabled = true;
  const { error } = action === 'ship' || action === 'unship'
    ? await supabaseClient.rpc('set_order_shipped', { order_id: id, shipped: action === 'ship' })
    : await supabaseClient.from('orders').update({ payment_status: action === 'paid' ? 'paid' : 'cancelled' }).eq('id', id).is('paystack_mode', null);
  e.target.disabled = false;
  ordersToast.textContent = error ? `Update failed: ${error.message}` : { ship: 'Marked as shipped.', unship: 'Moved back to To ship.' }[action] || 'Order updated.';
  if (error) return;
  await loadOrdersList();
  if (action !== 'ship') return;
  const { data } = await supabaseClient.auth.getSession();
  const result = await fetch('/api/admin/order-shipped', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
    body: JSON.stringify({ order_id: id }),
  }).then((response) => response.json()).catch(() => null);
  ordersToast.textContent = result?.sent
    ? 'Marked as shipped, and the customer has been emailed.'
    : `Marked as shipped, but the customer could not be emailed. ${result?.reason || result?.error || ''}`;
});

// Spreadsheets run cells that start with these characters, and customers type
// their own names and addresses, so such cells are marked as text.
function downloadCsv(name, rows) {
  const cell = (value) => `"${String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
  link.download = `tawel-${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
document.getElementById('orders-export').addEventListener('click', () => downloadCsv('orders', [
  ['Date', 'Reference', 'Status', 'Name', 'Email', 'Phone', 'Address', 'State', 'Items', 'Currency', 'Delivery', 'Discount code', 'Discount', 'Amount', 'Shipped'],
  ...orders.map((order) => [order.created_at, order.reference, orderBadge(order)[0], order.customer_name, order.customer_email, order.shipping_address?.phone, addressLines(order).slice(1).join(', '), order.shipping_address?.state,
    (order.items || []).map((item) => `${item.qty} x ${item.name || item.id}${item.size ? ` (${item.size})` : ''}`).join('; '), order.currency, order.shipping_address?.delivery_fee, order.discount_code, order.discount, order.amount, order.shipped_at]),
]));
document.getElementById('guests-export').addEventListener('click', () => downloadCsv('guest-list', [['Email', 'Joined'], ...guests.map((guest) => [guest.email, guest.created_at])]));

async function loadNewsletterSignups() {
  const { data, error } = await supabaseClient.from('guest_list').select('email, created_at').order('created_at', { ascending: false });
  if (error) {
    newsletterListStatusEl.textContent = `Could not load the guest list: ${error.message}`;
    return;
  }
  guests = data || [];
  newsletterListEl.innerHTML = guests.map((guest) => `
    <div class="flex items-center justify-between gap-4 px-5 py-3"><span class="truncate">${escapeHtml(guest.email)}</span><span class="soft text-[13px] flex-none">${shortDate(guest.created_at)}</span></div>`).join('');
  newsletterListStatusEl.textContent = guests.length ? '' : 'Nobody has joined yet.';
  renderOverview();
}

// ---------- Visitors
let visitors = null;
const visitorsStatusEl = document.getElementById('visitors-status');
const visitorSum = (days, key = 'visitors') => visitors.days.slice(-days).reduce((sum, day) => sum + day[key], 0);
const PAGE_NAMES = { '/': 'Home', '/shop': 'Shop', '/product': 'A product', '/vault': 'The Vault', '/about': 'The House', '/contact': 'Contact', '/cart': 'Bag', '/checkout': 'Checkout', '/order-confirmation': 'Order confirmation' };

function pageName(path) {
  const clean = path.replace(/\.html$/, '').replace(/^\/index$/, '/');
  const id = /^\/product\/(.+)$/.exec(clean)?.[1];
  if (!id) return PAGE_NAMES[clean] || path;
  const product = products.find((entry) => encodeURIComponent(entry.id) === id || String(entry.id) === id);
  return product ? product.name : 'A removed product';
}

function countryName(code) {
  try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code); } catch { return code || 'Unknown'; }
}

const capital = (word) => word.charAt(0).toUpperCase() + word.slice(1);
const sourceName = (host) => (!host ? 'Direct or unknown' : host === 'Others' ? 'Other sites' : host.replace(/^(www|m|l|lm)\./, ''));

function visitorListHtml(title, rows, name) {
  const most = Math.max(1, ...rows.map((row) => row.visitors));
  return `
    <div class="card p-6">
      <h2 class="text-[18px] mb-4">${title}</h2>
      <ul class="grid gap-3">${rows.map((row) => `
        <li>
          <div class="flex justify-between gap-4"><span class="truncate">${escapeHtml(name(row.name))}</span><span class="nums font-medium flex-none">${Number(row.visitors).toLocaleString('en-US')}</span></div>
          <div class="h-1 mt-1.5 rounded bg-ivory"><div class="h-1 rounded bg-bordeaux" style="width:${(row.visitors / most) * 100}%"></div></div>
        </li>`).join('') || '<li class="soft">Nothing yet.</li>'}
      </ul>
    </div>`;
}

function renderVisitors() {
  if (!visitors) return;
  document.getElementById('visitors-body').hidden = false;
  const number = (days, key) => visitorSum(days, key).toLocaleString('en-US');
  document.getElementById('visitors-stats').innerHTML = [
    statTileHtml('Today', number(1), `${number(1, 'views')} pages opened`),
    statTileHtml('Last 7 days', number(7), `${number(7, 'views')} pages opened`),
    statTileHtml('Last 30 days', number(30), `${number(30, 'views')} pages opened`),
    statTileHtml('Pages each', (visitorSum(30, 'views') / (visitorSum(30) || 1)).toFixed(1), 'Average per visitor'),
  ].join('');
  renderAreaChart(document.getElementById('visitors-chart'), visitors.days.slice(-14).map((day) => ({ label: String(Number(day.date.slice(8))), value: day.visitors })));
  document.getElementById('visitors-lists').innerHTML = [
    visitorListHtml('Most visited pages', visitors.pages, (path) => (path === 'Others' ? 'Other pages' : pageName(path))),
    visitorListHtml('Where they came from', visitors.sources, sourceName),
    visitorListHtml('Countries', visitors.countries, (code) => (code === 'Others' ? 'Other countries' : countryName(code))),
    visitorListHtml('Phone or laptop', visitors.devices, (device) => (device === 'desktop' ? 'Laptop or desktop' : device === 'mobile' ? 'Phone' : capital(device || 'unknown'))),
  ].join('');
}

async function loadVisitors() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  const response = await fetch('/api/admin/visitors', { headers: { Authorization: 'Bearer ' + session?.access_token } }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok || !result?.days) {
    visitorsStatusEl.textContent = result?.error || 'Could not load visitor numbers. Please try again.';
    return;
  }
  visitorsStatusEl.textContent = '';
  visitors = result;
  renderVisitors();
  renderOverview();
}

// One panel at a time, named in the address so Back and bookmarks work.
function openPanel() {
  const key = location.hash.slice(1);
  const panels = [...document.querySelectorAll('[data-panel]')];
  const current = panels.find((panel) => panel.dataset.panel === key) || panels[0];
  panels.forEach((panel) => { panel.hidden = panel !== current; });
  document.querySelectorAll('[data-nav]').forEach((link) => {
    if (link.dataset.nav === current.dataset.panel) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  toggleMenu(false);
  window.scrollTo(0, 0);
  if (current.dataset.panel === 'overview') renderOverview();
  if (current.dataset.panel === 'visitors') { renderVisitors(); loadVisitors(); }
  if (current.dataset.panel === 'logins') loadLogins().catch((error) => sayLogins(error.message, true));
  if (current.dataset.panel === 'password') showPasswordAccount();
  if (current.dataset.panel === 'campaigns') openCampaigns();
}

function toggleMenu(open) {
  document.getElementById('side').classList.toggle('is-open', open);
  document.getElementById('menu-toggle').setAttribute('aria-expanded', String(open));
}
document.getElementById('menu-toggle').addEventListener('click', () => toggleMenu(!document.getElementById('side').classList.contains('is-open')));
window.addEventListener('resize', () => { if (ordersChartEl.clientWidth) renderOverview(); if (document.getElementById('visitors-chart').clientWidth) renderVisitors(); });
window.addEventListener('hashchange', () => { if (!adminView.classList.contains('hidden')) openPanel(); });

// Messages clear themselves; problems stay long enough to read.
document.querySelectorAll('.toast').forEach((toast) => {
  let timer;
  new MutationObserver(() => {
    clearTimeout(timer);
    if (toast.textContent) timer = setTimeout(() => { toast.textContent = ''; }, /fail|not saved|could not/i.test(toast.textContent) ? 9000 : 3500);
  }).observe(toast, { childList: true });
});

function showAdmin() {
  loginView.classList.add('hidden');
  adminView.classList.remove('hidden');
  openPanel();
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
  const [stock, tone] = isSoldOut(product) ? ['Sold out', 'badge-bad']
    : product.stock === null || product.stock === undefined ? ['Stock not tracked', '']
      : [`${product.stock} in stock`, product.stock <= 3 ? 'badge-due' : 'badge-good'];
  const image = product.image || 'https://placehold.co/240x300?text=No+image';
  return `
    <details class="row" data-product-id="${product.id || ''}" data-is-new="${isNew}" ${isNew ? 'open' : ''}>
      <summary class="flex items-center gap-4 px-5 py-3">
        <img src="${escapeHtml(image)}" alt="" class="w-12 h-[60px] object-cover rounded bg-ivory flex-none" />
        <span class="flex-1 min-w-0">
          <span class="block font-medium">${escapeHtml(product.name) || 'New product'}</span>
          <span class="block soft text-[13px]">${escapeHtml([product.category, (product.sizes || []).join(' ')].filter(Boolean).join(', '))}</span>
        </span>
        <span class="flex flex-col sm:flex-row items-end sm:items-center gap-1 sm:gap-5">
          <span class="nums font-medium">${isNew ? '' : formatCurrency(product.price)}</span>
          ${isNew ? '' : `<span class="badge ${tone}">${stock}</span>`}
        </span>
        <svg class="chevron h-4 w-4 soft flex-none" stroke="currentColor" fill="none" stroke-width="2" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"></path></svg>
      </summary>
      <div class="px-5 pt-3 pb-6 flex flex-col md:flex-row gap-6">
        <div class="w-36 flex-none">
          <img src="${escapeHtml(image)}" alt="" class="w-full aspect-[4/5] object-cover rounded bg-ivory mb-2" data-role="image-preview" />
          <label class="link-btn">Change photo<input type="file" accept="image/*" class="sr-only" data-field="image-upload" /></label>
          <p class="soft text-[13px] mt-1" data-role="upload-status"></p>
        </div>
        <div class="flex-1 grid sm:grid-cols-2 gap-4">
          <label class="block sm:col-span-2"><span class="field-label">Name</span><input type="text" value="${escapeAttr(product.name)}" data-field="name" class="field" /></label>
          <label class="block"><span class="field-label">Price (₦)</span><input type="number" step="0.01" min="0" value="${product.price ?? ''}" data-field="price" class="field" /></label>
          <label class="block"><span class="field-label">Stock</span><input type="number" step="1" min="0" value="${product.stock ?? ''}" placeholder="Empty: never sells out" data-field="stock" class="field" /></label>
          <label class="block"><span class="field-label">Category</span><input type="text" value="${escapeAttr(product.category)}" data-field="category" class="field" /></label>
          <label class="block"><span class="field-label">Sizes, separated by commas</span><input type="text" value="${escapeAttr((product.sizes || []).join(', '))}" data-field="sizes" class="field" /></label>
          <label class="block sm:col-span-2"><span class="field-label">Description</span><textarea rows="3" data-field="description" class="field">${escapeHtml(product.description || '')}</textarea></label>
          <p class="text-bordeaux sm:col-span-2 empty:hidden" data-role="save-problem" role="alert"></p>
          <div class="flex gap-2 sm:col-span-2">
            <button type="button" data-action="save" class="btn btn-primary">Save product</button>
            <button type="button" data-action="delete" class="btn">${isNew ? 'Discard' : 'Delete'}</button>
          </div>
        </div>
      </div>
    </details>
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
  renderOverview();
}

function siteImageCardHtml(row) {
  return `
    <div class="card p-4" data-image-key="${row.key}">
      <img src="${row.value || 'https://placehold.co/400x300?text=No+image'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <p class="font-medium mb-2">${humanizeKey(row.key)}</p>
      <label class="link-btn">
        Change photo
        <input type="file" accept="image/*" class="sr-only" data-role="image-upload" />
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
    <div class="card p-4" data-image-key="${imageRow.key}">
      <img src="${imageRow.value || 'https://placehold.co/400x300?text=No+image'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <p class="font-medium mb-2">${humanizeKey(imageRow.key)}</p>
      <label class="link-btn">
        Change photo
        <input type="file" accept="image/*" class="sr-only" data-role="image-upload" />
      </label>
      <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
      <label class="block mt-3">
        <span class="field-label">Subtitle</span>
        <input type="text" value="${escapeAttr(subtitleValue)}" data-subtitle-key="${subtitleKey}" placeholder="Shown below this photo in the slider" class="field" />
      </label>
    </div>
  `;
}

// ---- Delivery fees, one per state (see assets/states.js)
const deliveryForm = document.getElementById('delivery-form');
const deliveryStatus = document.getElementById('delivery-status');
let deliveryFees = null;

function renderDelivery(fees) {
  deliveryFees = fees;
  const count = Object.keys(fees).length;
  document.getElementById('delivery-state').textContent = count
    ? `You deliver to ${count} of ${NIGERIAN_STATES.length} states.`
    : 'No fees yet, so delivery is free to every state.';
  document.getElementById('delivery-list').innerHTML = NIGERIAN_STATES.map((state) => `
    <label class="flex items-center justify-between gap-3"><span>${state}</span><input type="number" min="0" step="1" value="${fees[state] ?? ''}" data-state="${state}" class="field nums !w-28 text-right" /></label>`).join('');
  renderOverview();
}

document.getElementById('delivery-fill-btn').addEventListener('click', () => {
  const fill = document.getElementById('delivery-fill');
  if (!fill.value || !fill.reportValidity()) return;
  deliveryForm.querySelectorAll('[data-state]').forEach((input) => { if (input.value === '') input.value = fill.value; });
  fill.value = '';
  deliveryStatus.textContent = 'Filled in. Save to use these fees.';
});

deliveryForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const fees = Object.fromEntries([...deliveryForm.querySelectorAll('[data-state]')].filter((input) => input.value !== '').map((input) => [input.dataset.state, Number(input.value)]));
  const { error } = await supabaseClient.from('site_content').upsert({ key: 'shop.delivery', value: JSON.stringify(fees) });
  deliveryStatus.textContent = error ? `Save failed: ${error.message}` : 'Delivery fees saved.';
  if (!error) renderDelivery(fees);
});

// ---- Discount codes. Only signed-in admins can read them; checkout asks the
// Worker about one code at a time.
const discountForm = document.getElementById('discount-form');
const discountsStatus = document.getElementById('discounts-status');
const discountKind = document.getElementById('discount-kind');
let discounts = [];

function renderDiscounts() {
  document.getElementById('discounts-list').innerHTML = discounts.map((discount) => {
    const used = orders.filter((order) => isPaid(order) && order.discount_code === discount.code).length;
    const expired = discount.expires_at && new Date(discount.expires_at) < new Date();
    const usedUp = discount.max_uses && used >= discount.max_uses;
    const [state, tone] = !discount.active ? ['Off', ''] : expired ? ['Expired', ''] : usedUp ? ['Used up', ''] : ['On', 'badge-good'];
    return `
      <div class="px-5 py-4 flex flex-wrap items-center gap-x-6 gap-y-3" data-discount="${escapeAttr(discount.code)}">
        <div class="basis-full sm:basis-0 sm:flex-1 min-w-0">
          <p class="font-medium break-all">${escapeHtml(discount.code)} <span class="badge ${tone} ml-1">${state}</span></p>
          <p class="soft text-[13px]">${discount.kind === 'percent' ? `${Number(discount.percent)}% off` : 'Free delivery'}, used ${used}${discount.max_uses ? ` of ${Number(discount.max_uses)}` : ''} ${used === 1 && !discount.max_uses ? 'time' : 'times'}${discount.expires_at ? `, until ${shortDate(discount.expires_at)}` : ''}</p>
        </div>
        <button type="button" class="btn" data-action="toggle">${discount.active ? 'Turn off' : 'Turn on'}</button>
        <button type="button" class="btn" data-action="delete">Delete</button>
      </div>`;
  }).join('');
}

async function loadDiscounts() {
  const { data, error } = await supabaseClient.from('discount_codes').select('*').order('created_at', { ascending: false });
  discounts = data || [];
  renderDiscounts();
  document.getElementById('discounts-empty').textContent = error ? `Could not load discount codes: ${error.message}` : discounts.length ? '' : 'No codes yet.';
}

discountKind.addEventListener('change', () => {
  const percent = document.getElementById('discount-percent');
  percent.disabled = discountKind.value !== 'percent';
  percent.closest('label').classList.toggle('hidden', percent.disabled);
});

discountForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const value = (id) => document.getElementById(id).value.trim();
  const code = value('discount-code').toUpperCase();
  const { error } = await supabaseClient.from('discount_codes').insert({
    code,
    kind: discountKind.value,
    percent: discountKind.value === 'percent' ? Number(value('discount-percent')) : null,
    max_uses: value('discount-limit') ? Number(value('discount-limit')) : null,
    // The whole of the last day, Nigerian time.
    expires_at: value('discount-expires') ? `${value('discount-expires')}T23:59:59+01:00` : null,
  });
  discountsStatus.textContent = error ? `Save failed: ${error.code === '23505' ? 'that code already exists.' : error.message}` : `${code} is ready to use.`;
  if (error) return;
  discountForm.reset();
  discountKind.dispatchEvent(new Event('change'));
  await loadDiscounts();
});

document.getElementById('discounts-list').addEventListener('click', async (e) => {
  const action = e.target.getAttribute('data-action');
  if (!action) return;
  const { discount: code } = e.target.closest('[data-discount]').dataset;
  if (action === 'delete' && e.target.dataset.confirm !== 'true') {
    e.target.textContent = 'Click again to confirm';
    e.target.dataset.confirm = 'true';
    return;
  }
  const table = supabaseClient.from('discount_codes');
  const { error } = action === 'delete'
    ? await table.delete().eq('code', code)
    : await table.update({ active: !discounts.find((discount) => discount.code === code).active }).eq('code', code);
  discountsStatus.textContent = error ? `Update failed: ${error.message}` : action === 'delete' ? `${code} deleted.` : `${code} updated.`;
  if (!error) await loadDiscounts();
});

// ---- Campaigns: emails to the guest list, sent by /api/admin/campaigns
const campaignForm = document.getElementById('campaign-form');
const campaignStatus = document.getElementById('campaign-status');
const campaignTestTo = document.getElementById('campaign-test-to');
const campaignPhotos = { photo: '', photo2: '' };
let campaignPreviewTimer;

async function campaignRequest(body, query = '') {
  const { data } = await supabaseClient.auth.getSession();
  const response = await fetch('/api/admin/campaigns' + query, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token || ''}` },
    body: body && JSON.stringify(body),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok || !result) throw new Error(result?.error || 'Could not reach the email service. Check Sent campaigns before trying again.');
  return result;
}

const campaignFields = () => ({ ...Object.fromEntries(new FormData(campaignForm)), ...campaignPhotos });

async function openCampaigns() {
  if (!campaignTestTo.value) {
    const { data } = await supabaseClient.auth.getSession();
    campaignTestTo.value = data.session?.user.email || '';
  }
  const notice = document.getElementById('campaign-notice');
  const empty = document.getElementById('campaigns-empty');
  try {
    const { campaigns } = await campaignRequest();
    notice.hidden = true;
    document.getElementById('campaigns-list').innerHTML = campaigns.map((campaign) => `
      <div class="flex items-center justify-between gap-4 px-5 py-4">
        <span class="min-w-0"><span class="block font-medium truncate">${escapeHtml(campaign.subject)}</span><span class="soft text-[13px]">${shortDate(campaign.at)}</span><span class="soft block text-[13px] break-words" data-delivery="${escapeHtml(campaign.id)}"></span></span>
        <span class="badge ${campaign.status === 'sent' ? 'badge-good' : 'badge-due'}">${campaign.status === 'sent' ? 'Sent' : campaign.status === 'queued' ? 'Sending' : escapeHtml(campaign.status)}</span>
      </div>`).join('');
    empty.textContent = campaigns.length ? '' : 'None yet.';
    showDelivery(campaigns);
  } catch (error) {
    notice.textContent = error.message;
    notice.hidden = false;
    empty.textContent = 'Could not load.';
  }
}

// Counts for the newest five, one at a time so Resend isn't rushed.
async function showDelivery(campaigns) {
  for (const { id } of campaigns.filter(({ status }) => status === 'sent' || status === 'queued').slice(0, 5)) {
    const line = document.querySelector(`[data-delivery="${CSS.escape(id)}"]`);
    if (!line) return;
    line.textContent = 'Checking delivery…';
    try {
      const { delivered, more, failed } = await campaignRequest(null, '?id=' + encodeURIComponent(id));
      const names = failed.slice(0, 10).join(', ') + (failed.length > 10 ? ` and ${failed.length - 10} more` : '');
      line.textContent = `${delivered.toLocaleString('en-US')}${more ? '+' : ''} delivered` + (failed.length ? `, ${failed.length} not delivered: ${names}` : '');
    } catch {
      line.textContent = 'Could not load delivery numbers.';
    }
  }
}

function previewCampaign() {
  clearTimeout(campaignPreviewTimer);
  campaignPreviewTimer = setTimeout(async () => {
    if (!campaignForm.checkValidity()) return;
    const fields = campaignFields();
    const frame = document.getElementById('campaign-preview');
    const empty = document.getElementById('campaign-preview-empty');
    try {
      const { html } = await campaignRequest({ action: 'preview', ...fields });
      if (JSON.stringify(fields) !== JSON.stringify(campaignFields())) return;
      frame.srcdoc = html;
      frame.hidden = false;
      empty.hidden = true;
    } catch (error) {
      frame.hidden = true;
      empty.hidden = false;
      empty.textContent = error.message;
    }
  }, 500);
}
campaignForm.addEventListener('input', previewCampaign);

// Shrinks a photo to twice the email's 600px width, so it stays sharp on phones
// and loads quickly. Saved as JPG, which every email app can show.
async function emailPhoto(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 1200 / image.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#FFFFFF';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
}

// The top photo replaces the usual one; the second is extra.
const campaignPhotoWords = { photo: 'Use my own photo', photo2: 'Add a photo' };
function setCampaignPhoto(slot, url) {
  campaignPhotos[slot] = url;
  document.getElementById(`campaign-${slot}-label`).textContent = url ? 'Change photo' : campaignPhotoWords[slot];
  document.getElementById(`campaign-${slot}-remove`).classList.toggle('hidden', !url);
  document.getElementById(`campaign-${slot}-status`).textContent = url ? 'Photo added.' : 'JPG or PNG, up to 10 MB.';
  if (slot === 'photo2') document.getElementById('campaign-photo2-place').classList.toggle('hidden', !url);
  previewCampaign();
}
Object.keys(campaignPhotos).forEach((slot) => {
  const status = document.getElementById(`campaign-${slot}-status`);
  document.getElementById(`campaign-${slot}-remove`).addEventListener('click', () => setCampaignPhoto(slot, ''));
  document.getElementById(`campaign-${slot}`).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { status.textContent = 'Use a JPG or PNG photo.'; return; }
    if (file.size > 10 * 1024 * 1024) { status.textContent = 'That photo is over 10 MB. Use a smaller one.'; return; }
    status.textContent = 'Uploading…';
    const photo = await emailPhoto(file).catch(() => null);
    if (!photo) { status.textContent = 'That photo could not be opened. Try another one.'; return; }
    const path = `campaign-${slot}-${Date.now()}.jpg`;
    const { error } = await supabaseClient.storage.from('site-images').upload(path, photo);
    if (error) { status.textContent = `Upload failed: ${error.message}`; return; }
    setCampaignPhoto(slot, supabaseClient.storage.from('site-images').getPublicUrl(path).data.publicUrl);
  });
});

// Lists the message's paragraphs by their first words. Starts in the middle,
// then stays where the owner puts it.
const campaignPlace = campaignForm.elements.photo2After;
let campaignPlaceChosen = false;
function listCampaignParagraphs() {
  const paragraphs = campaignForm.elements.message.value.split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean);
  const count = Math.max(paragraphs.length, 1);
  const place = campaignPlaceChosen ? Math.min(Number(campaignPlace.value), count) : Math.ceil(count / 2);
  campaignPlace.innerHTML = Array.from({ length: count }, (_, i) => {
    const words = paragraphs[i] || '';
    return `<option value="${i + 1}">Paragraph ${i + 1}${words ? `: ${escapeHtml(words.length > 40 ? words.slice(0, 40).trim() + '…' : words)}` : ''}</option>`;
  }).join('');
  campaignPlace.value = place;
}
campaignPlace.addEventListener('change', () => { campaignPlaceChosen = true; });
campaignForm.elements.message.addEventListener('input', listCampaignParagraphs);
listCampaignParagraphs();

async function runCampaign(button, busy, body, done) {
  const label = button.textContent;
  const buttons = [document.getElementById('campaign-test'), document.getElementById('campaign-send')];
  buttons.forEach((entry) => { entry.disabled = true; });
  button.textContent = busy;
  campaignStatus.textContent = '';
  try {
    await campaignRequest(body);
    campaignStatus.textContent = done;
    return true;
  } catch (error) {
    campaignStatus.textContent = error.message;
    return false;
  } finally {
    button.textContent = label;
    buttons.forEach((entry) => { entry.disabled = false; });
  }
}

document.getElementById('campaign-test').addEventListener('click', (e) => {
  campaignTestTo.required = true;
  const ready = campaignForm.reportValidity();
  campaignTestTo.required = false;
  if (ready) runCampaign(e.target, 'Sending…', { action: 'test', to: campaignTestTo.value, ...campaignFields() }, `Test sent to ${campaignTestTo.value}.`);
});

campaignForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const locked = lockToggleBtn.dataset.locked === 'true' ? '\n\nThe site is locked, so people who open it from the email will see the locked page.' : '';
  if (!confirm(`Send this to the guest list (${plural(guests.length, 'person').replace('persons', 'people')}, minus anyone who has unsubscribed)? It can't be taken back.${locked}`)) return;
  const sent = await runCampaign(document.getElementById('campaign-send'), 'Sending, keep this page open…', { action: 'send', ...campaignFields() }, 'Campaign sent. It can take a few minutes to reach everyone.');
  if (sent) {
    campaignForm.reset();
    setCampaignPhoto('photo', '');
    setCampaignPhoto('photo2', '');
    campaignPlaceChosen = false;
    listCampaignParagraphs();
    campaignTestTo.value = '';
    document.getElementById('campaign-preview').hidden = true;
    const empty = document.getElementById('campaign-preview-empty');
    empty.textContent = 'Fill in the subject, headline and message to see the email.';
    empty.hidden = false;
  }
  await openCampaigns();
});

async function loadContentPanel() {
  const { data, error } = await supabaseClient.from('site_content').select('*').order('key', { ascending: true });
  if (error) {
    contentStatus.textContent = `Failed to load site copy: ${error.message}`;
    return;
  }
  const rows = data || [];
  const rowsByKey = Object.fromEntries(rows.map((row) => [row.key, row]));
  renderDelivery(parseDeliveryFees(rowsByKey['shop.delivery']?.value));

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

  const dbTextRows = rows.filter((row) => !row.key.startsWith('images.') && !row.key.startsWith('debut.subtitle_') && row.key !== 'site.locked' && row.key !== 'shop.delivery' && row.key !== 'lock.photos_alternate');
  const dbTextKeys = new Set(dbTextRows.map((row) => row.key));
  const missingTextRows = Object.keys(KNOWN_TEXT_DEFAULTS)
    .filter((key) => !dbTextKeys.has(key))
    .map((key) => ({ key, value: KNOWN_TEXT_DEFAULTS[key] }));
  const textRows = [...dbTextRows, ...missingTextRows];

  debutImagesList.innerHTML = debutRows
    .map((row, i) => debutCardHtml(row, debutSubtitleRows.find((s) => s.key === `debut.subtitle_${i + 1}`), i + 1))
    .join('');
  siteImagesList.innerHTML = imageRows.map(siteImageCardHtml).join('');

  const pages = { preorder: 'Preorder (0 weeks turns it off)', home: 'Homepage', about: 'The House', vault: 'The Vault', contact: 'Client care', lock: 'Locked page' };
  const groups = Object.groupBy(textRows, (row) => row.key.split('.')[0]);
  const order = [...Object.keys(pages).filter((key) => groups[key]), ...Object.keys(groups).filter((key) => !pages[key])];
  contentForm.innerHTML = order.map((group) => `
    <fieldset class="card p-6">
      <h2 class="text-[18px] mb-4">${escapeHtml(pages[group] || group)}</h2>
      <div class="space-y-4">${groups[group].map((row) => {
        const name = row.key.split('.')[1].replace(/_/g, ' ');
        return `<label class="block"><span class="field-label">${escapeHtml(name[0].toUpperCase() + name.slice(1))}</span>${row.value.length > 80
          ? `<textarea rows="4" data-key="${row.key}" class="field">${escapeHtml(row.value)}</textarea>`
          : `<input type="text" value="${escapeAttr(row.value)}" data-key="${row.key}" class="field" />`}</label>`;
      }).join('')}</div>
    </fieldset>`).join('');
}

// Camera originals run past 20 MB. Bigger photos are saved at 2400px wide,
// keeping any see-through background. If that fails, the original is used.
async function lighterPhoto(file) {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size < 1024 * 1024) return file;
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 2400 / image.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const photo = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
    return photo && photo.size < file.size ? photo : file;
  } catch {
    return file;
  }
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
  const { error: uploadError } = await supabaseClient.storage.from('site-images').upload(path, await lighterPhoto(file));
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
  const { error: uploadError } = await supabaseClient.storage.from('product-images').upload(path, await lighterPhoto(file));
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
    <div class="card p-4" data-vault-id="${photo.id || ''}" data-is-new="${isNew}">
      <img src="${photo.image || 'https://placehold.co/400x300?text=Upload+photo'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <label class="link-btn">
        ${photo.image ? 'Change photo' : 'Upload photo'}
        <input type="file" accept="image/*" class="sr-only" data-role="image-upload" />
      </label>
      <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
      <label class="block mt-3">
        <span class="field-label">Name</span>
        <input type="text" value="${escapeAttr(photo.name || '')}" data-field="name" placeholder="e.g. Golf Day, 2024" class="field" />
      </label>
      <div class="flex gap-2 mt-3">
        <button type="button" data-action="save" class="btn btn-primary">Save</button>
        <button type="button" data-action="delete" class="btn">Delete</button>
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
  const { error: uploadError } = await supabaseClient.storage.from('site-images').upload(path, await lighterPhoto(file));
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
    <div class="card p-4" data-lock-photo-id="${photo.id || ''}">
      <img src="${photo.image || 'https://placehold.co/400x300?text=Upload+photo'}" alt="" class="w-full aspect-[4/3] object-cover bg-blush/20 mb-3" data-role="image-preview" />
      <label class="link-btn">
        ${photo.image ? 'Change photo' : 'Upload photo'}
        <input type="file" accept="image/*" class="sr-only" data-role="image-upload" />
      </label>
      <p class="text-[11px] text-ink/50 mt-1" data-role="upload-status"></p>
      <button type="button" data-action="delete" class="link-btn mt-3">Delete</button>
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
  const { error: uploadError } = await supabaseClient.storage.from('site-images').upload(path, await lighterPhoto(file));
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
    ? 'On. Changes to the next photo every 30 minutes.'
    : 'Off. Always shows the first photo.';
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
  contentStatus.textContent = error ? `Save failed: ${error.message}` : 'Text saved.';
});

async function loadLockStatus() {
  const { data, error } = await supabaseClient.from('site_content').select('value').eq('key', 'site.locked').maybeSingle();
  const locked = !error && data?.value === 'true';
  lockStatusText.textContent = locked
    ? 'Visitors only see the guest list page.'
    : 'Everyone can see and buy from the shop.';
  const badge = document.getElementById('lock-badge');
  badge.textContent = locked ? 'Site locked' : 'Site open';
  badge.className = `badge ${locked ? 'badge-due' : 'badge-good'}`;
  lockToggleBtn.textContent = locked ? 'Unlock site' : 'Lock site';
  lockToggleBtn.dataset.locked = String(locked);
  document.querySelectorAll('[data-role="view-site"]').forEach((link) => { link.textContent = locked ? 'Preview site' : 'View site'; });
}

lockToggleBtn.addEventListener('click', async () => {
  const next = lockToggleBtn.dataset.locked !== 'true';
  if (!confirm(next ? 'Lock the site? Visitors will only see the guest list page until you unlock it.' : 'Open the site? Everyone will be able to see the shop and buy.')) return;
  const { error } = await supabaseClient.from('site_content').upsert({ key: 'site.locked', value: String(next) });
  if (error) {
    lockStatusText.textContent = `Failed to update: ${error.message}`;
    return;
  }
  await loadLockStatus();
});

const loadEverything = () => Promise.all([loadDiscounts(), loadProductsPanel(), loadContentPanel(), loadLockStatus(), loadOrdersList(), loadNewsletterSignups(), loadVaultImages(), loadLockPhotosPanel(), loadLockPhotosAlternateToggle(), loadVisitors()]);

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
  await loadEverything();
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
    <div class="px-5 py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
      <p class="basis-full sm:basis-0 sm:flex-1 min-w-0 break-words font-medium">${escapeHtml(email)}${you ? ' (you)' : ''}</p>
      <p class="soft text-[13px]">${last_sign_in_at ? 'Last in ' + new Date(last_sign_in_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Never signed in'}</p>
      ${you ? '' : `<button type="button" data-reset-login="${escapeHtml(id)}" data-email="${escapeHtml(email)}" class="link-btn">Set a new password</button>`}
    </div>`).join('');
}

// The same form creates a login, or sets a new password for the one picked.
let resettingLogin = null;
function pickLogin(id, email) {
  resettingLogin = id;
  const field = document.getElementById('new-login-email');
  field.value = email;
  field.readOnly = Boolean(id);
  document.getElementById('login-form-title').textContent = id ? 'Set a new password' : 'Create a login';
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

async function showPasswordAccount() {
  const { data } = await supabaseClient.auth.getSession();
  const email = data.session?.user.email || '';
  document.getElementById('password-account').textContent = email || 'your login';
  document.getElementById('password-username').value = email;
}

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
    await loadEverything();
  } else {
    showLogin();
  }
})();
