// Tawel Style checkout. The Worker owns order creation and payment reconciliation.
// Payments run on Bachs hosted checkout, in Nigerian naira.
import { sendOrderEmail } from './email.js';

const SUPABASE_URL = 'https://swncfkwtfhbiqxfgbaff.supabase.co';
const BACHS_API = { test: 'https://sandbox-api.bachs.io', live: 'https://api.bachs.io' };
const BACHS_CHECKOUT = ['https://checkout.bachs.io', 'https://sandbox-checkout.bachs.io'];
const CURRENCY = 'NGN';
const REFERENCE = /^TS-PAY-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const CHECKOUT_ID = /^chk_[A-Za-z0-9_-]{1,128}$/;
const PAID = ['succeeded', 'accepted', 'overpaid', 'paid'];
const ADDRESS_FIELDS = ['address', 'city', 'state', 'postcode', 'country'];

class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Sandbox keys make test orders. Orders keep the mode in paystack_mode, the
// column's name from before the move to Bachs.
function paymentMode(env) {
  return { sandbox: 'test', live: 'live' }[/^sk_(sandbox|live)_.+/.exec(env.BACHS_SECRET_KEY)?.[1]];
}

function json(data, status = 200) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new CheckoutError(400, 'Invalid request body.');
  }
}

async function database(env, table, params = {}, options = {}) {
  const url = new URL('/rest/v1/' + table, SUPABASE_URL);
  url.search = new URLSearchParams(params).toString();
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const response = await fetch(url, {
    ...options,
    headers: {
      apikey: key,
      // Older service_role keys are tokens and go here too. sb_secret_ keys must not.
      ...(key.startsWith('eyJ') && { Authorization: 'Bearer ' + key }),
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
  });
  if (!response.ok) {
    console.error('Checkout database request failed', table, options.method || 'GET', response.status);
    throw new CheckoutError(503, 'The order service is temporarily unavailable. Please try again.');
  }
  if (!options.method) return response.json();
}

async function bachs(env, path, options = {}) {
  const response = await fetch(BACHS_API[paymentMode(env)] + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + env.BACHS_SECRET_KEY,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    console.error('Bachs request failed', options.method || 'GET', response.status, result?.error_code);
    if (result?.error_code === 'DEPOSIT_LIMIT_EXCEEDED') {
      throw new CheckoutError(409, 'This order is above the card payment limit. Please contact Tawel Style to complete it.');
    }
    throw new CheckoutError(502, 'The payment service is temporarily unavailable. Please try again.');
  }
  return result;
}

function field(value, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw new CheckoutError(400, 'Please fill in your contact and shipping details.');
  }
  return value.trim();
}

function minorUnits(amount) {
  return Math.round(Number(amount) * 100);
}

async function priceCart(env, cart) {
  if (!Array.isArray(cart) || cart.length === 0 || cart.length > 50) {
    throw new CheckoutError(400, 'Your bag must contain between 1 and 50 items.');
  }

  const quantities = new Map();
  for (const item of cart) {
    if (!item || typeof item.id !== 'string' || !/^[\w-]{1,128}$/.test(item.id)
        || (item.size != null && (typeof item.size !== 'string' || item.size.length > 100))
        || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > 99) {
      throw new CheckoutError(400, 'Your bag contains an invalid item or quantity.');
    }
    quantities.set(item.id, (quantities.get(item.id) || 0) + item.qty);
  }

  const products = await database(env, 'products', {
    select: 'id,name,price,sizes,stock',
    id: 'in.(' + [...quantities.keys()].join(',') + ')',
  });
  const catalogue = new Map(products.map(product => [product.id, product]));
  const items = [];
  let total = 0;

  for (const { id, size, qty } of cart) {
    const product = catalogue.get(id);
    if (!product) throw new CheckoutError(409, 'An item in your bag is no longer available.');
    const validSize = product.sizes.length ? product.sizes.includes(size) : !size;
    if (!validSize) {
      throw new CheckoutError(409, 'A size in your bag is no longer available. Please reselect the item.');
    }
    if (product.stock !== null && quantities.get(id) > product.stock) {
      throw new CheckoutError(409, 'An item in your bag does not have enough stock. Please update your bag.');
    }

    const price = minorUnits(product.price);
    if (!Number.isSafeInteger(price) || price < 1) {
      throw new CheckoutError(409, 'An item in your bag does not have a valid price.');
    }
    total += price * qty;
    items.push({ id, name: product.name, size: size || '', qty, price: price / 100 });
  }
  if (!Number.isSafeInteger(total)) {
    throw new CheckoutError(400, 'The order total is too large.');
  }
  return { items, total };
}

// The owner's fee for each state, in naira. A state without one is not
// delivered to; with none set at all, delivery is free.
async function deliveryFee(env, state) {
  const [row] = await database(env, 'site_content', { select: 'value', key: 'eq.shop.delivery', limit: '1' });
  let fees = {};
  try {
    fees = JSON.parse(row?.value || '{}') || {};
  } catch {
    console.error('Delivery fees could not be read');
    throw new CheckoutError(503, 'Checkout is temporarily unavailable. Please try again.');
  }
  if (Object.keys(fees).length === 0) return 0;
  const fee = Object.hasOwn(fees, state) ? minorUnits(fees[state]) : NaN;
  if (!Number.isSafeInteger(fee) || fee < 0) {
    throw new CheckoutError(409, 'We do not deliver to that state yet. Please contact Tawel Style.');
  }
  return fee;
}

// A code that can be used now. Its limit counts paid orders, so checkouts left
// unfinished never use one up.
async function findDiscount(env, entered) {
  const code = typeof entered === 'string' ? entered.trim().toUpperCase() : '';
  const refuse = () => { throw new CheckoutError(409, 'That discount code is not valid.'); };
  if (!/^[A-Z0-9-]{3,30}$/.test(code)) refuse();
  const [discount] = await database(env, 'discount_codes', { select: 'code,kind,percent,active,max_uses,expires_at', code: 'eq.' + code, limit: '1' });
  if (!discount?.active) refuse();
  if (discount.expires_at && new Date(discount.expires_at) < new Date()) throw new CheckoutError(409, 'That discount code has expired.');
  if (discount.max_uses) {
    const used = await database(env, 'orders', { select: 'id', discount_code: 'eq.' + code, payment_status: 'eq.paid', limit: String(discount.max_uses) });
    if (used.length >= discount.max_uses) throw new CheckoutError(409, 'That discount code has been used up.');
  }
  return discount;
}

// Tells the checkout page what a code gives. The order is priced again, code
// included, when it is placed.
async function checkDiscount(request, env) {
  const { code, kind, percent } = await findDiscount(env, (await readJson(request))?.code);
  return json({ code, kind, percent });
}

async function initialize(request, env) {
  const body = await readJson(request);
  const email = field(body?.customer_email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new CheckoutError(400, 'Please enter a valid email address.');
  }
  const name = field(body.customer_name, 160);
  const address = Object.fromEntries(ADDRESS_FIELDS.map(key => [key, field(body.shipping_address?.[key], 250)]));
  // The rider calls this number, so it has to look like one.
  address.phone = field(body.shipping_address?.phone, 25);
  if (!/^\+?[\d\s().-]+$/.test(address.phone) || !/^\d{10,15}$/.test(address.phone.replace(/\D/g, ''))) {
    throw new CheckoutError(400, 'Please enter a valid phone number.');
  }
  if (body.shipping_address.landmark) address.landmark = field(body.shipping_address.landmark, 250);
  // What the customer was told and ticked before paying, kept with the order.
  const weeks = body.preorder_weeks;
  if (weeks !== undefined && !(Number.isFinite(weeks) && weeks > 0 && weeks <= 52)) {
    throw new CheckoutError(400, 'The preorder time is invalid. Please refresh checkout.');
  }
  const [{ items, total: goods }, fee, discount] = await Promise.all([
    priceCart(env, body.items),
    deliveryFee(env, address.state),
    body.discount_code ? findDiscount(env, body.discount_code) : null,
  ]);
  // Percentages come off the pieces, never the delivery.
  const saved = !discount ? 0 : discount.kind === 'percent' ? Math.round(goods * discount.percent / 100) : fee;
  const total = goods + fee - saved;

  if (body.expected_total !== total) {
    throw new CheckoutError(409, 'Your order total changed. Refresh checkout to review the current prices.');
  }

  const reference = 'TS-PAY-' + crypto.randomUUID();
  await database(env, 'orders', {}, {
    method: 'POST',
    body: JSON.stringify({
      reference,
      customer_name: name,
      customer_email: email,
      shipping_address: { ...address, delivery_fee: fee / 100, ...(weeks && { preorder_weeks: weeks }) },
      items,
      amount: total / 100,
      currency: CURRENCY,
      paystack_mode: paymentMode(env),
      payment_status: 'pending',
      ...(discount && { discount_code: discount.code, discount: saved / 100 }),
    }),
  });

  const origin = new URL(request.url).origin;
  const session = await bachs(env, '/v1/checkout-sessions', {
    method: 'POST',
    headers: { 'Idempotency-Key': reference },
    body: JSON.stringify({
      reference,
      pricing: { currency: CURRENCY, amount: (total / 100).toFixed(2) },
      billing_currency: CURRENCY,
      customer: { email, name },
      success_url: origin + '/order-confirmation?reference=' + reference,
      cancel_url: origin + '/checkout',
      metadata: { reference },
    }),
  });
  const checkoutUrl = URL.parse(session.checkout_url);
  if (session.reference !== reference || !BACHS_CHECKOUT.includes(checkoutUrl?.origin)
      || checkoutUrl.username || checkoutUrl.password) {
    throw new CheckoutError(502, 'The payment service did not return a valid checkout. Please try again.');
  }

  return json({ reference, checkout_url: checkoutUrl.href });
}

async function findOrder(env, reference) {
  const [order] = await database(env, 'orders', {
    select: '*',
    reference: 'eq.' + reference,
    limit: '1',
  });
  return order;
}

// A Bachs session or collection belongs to the order when it carries its
// reference and at least its amount, in naira.
function matchesOrder(order, payment) {
  return order.reference === payment.reference
    && order.currency === payment.currency?.toUpperCase()
    && minorUnits(payment.amount) >= minorUnits(order.amount);
}

// Also lowers stock. The database function ignores an order that is already
// paid, so verify and webhook can both call it, at once or repeatedly.
async function markPaid(env, order) {
  if (order.payment_status === 'paid') return;
  await database(env, 'rpc/mark_order_paid', {}, {
    method: 'POST',
    body: JSON.stringify({ order_reference: order.reference }),
  });
  await sendOrderEmail(env, 'paid', order);
}

async function verify(request, env) {
  const body = await readJson(request);
  const { reference, checkout_id: checkoutId } = body || {};
  if (typeof reference !== 'string' || !REFERENCE.test(reference)) {
    throw new CheckoutError(400, 'This payment reference is invalid.');
  }
  const order = await findOrder(env, reference);
  if (!order) throw new CheckoutError(404, 'We could not find this order.');
  if (order.payment_status === 'paid') return json({ status: 'paid' });
  if (order.paystack_mode !== paymentMode(env)) {
    throw new CheckoutError(409, 'This payment belongs to a different payment mode.');
  }
  // Bachs adds the checkout to the return address. Without it, the webhook
  // confirms the payment.
  if (typeof checkoutId !== 'string' || !CHECKOUT_ID.test(checkoutId)) return json({ status: 'pending' });

  const session = await bachs(env, '/v1/checkout-sessions/' + checkoutId);
  if (!matchesOrder(order, session)) {
    console.error('Bachs checkout did not match the saved order');
    throw new CheckoutError(409, 'We could not match this payment to your order. Please contact Tawel Style before paying again.');
  }
  const paymentStatus = String(session.payment_status).toLowerCase();
  if (PAID.includes(paymentStatus)) {
    await markPaid(env, order);
    return json({ status: 'paid' });
  }
  if (['failed', 'canceled', 'cancelled'].includes(paymentStatus) || ['expired', 'cancelled'].includes(session.status)) {
    return json({ status: 'failed' });
  }
  return json({ status: 'pending' });
}

function hex(buffer) {
  return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// Bachs signs "{timestamp}.{raw body}" with HMAC-SHA256, in the V2 header
// (t=…,v1=…, several v1 while a secret rotates) or the older header pair.
async function hasValidWebhookSignature(request, env, rawBody) {
  let timestamp = request.headers.get('x-bachs-timestamp');
  let signatures = [request.headers.get('x-bachs-signature')];
  const v2 = request.headers.get('x-bachs-signature-v2');
  if (v2) {
    const parts = v2.split(',').map(part => part.trim());
    timestamp = parts.find(part => part.startsWith('t='))?.slice(2);
    signatures = parts.filter(part => part.startsWith('v1=')).map(part => part.slice(3));
  }
  if (!env.BACHS_WEBHOOK_SECRET || !/^\d+$/.test(timestamp || '')
      || Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(env.BACHS_WEBHOOK_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const prefix = new TextEncoder().encode(timestamp + '.');
  const signed = new Uint8Array(prefix.length + rawBody.byteLength);
  signed.set(prefix);
  signed.set(new Uint8Array(rawBody), prefix.length);
  const expected = hex(await crypto.subtle.sign('HMAC', key, signed));
  return signatures.some(signature => sameText(signature?.toLowerCase(), expected));
}

// Compares in constant time, so the check does not leak the signature.
function sameText(a, b) {
  if (typeof a !== 'string' || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

async function webhook(request, env) {
  const rawBody = await request.arrayBuffer();
  if (!await hasValidWebhookSignature(request, env, rawBody)) {
    // Bachs does not retry a 400.
    throw new CheckoutError(400, 'Invalid signature.');
  }

  let event;
  try {
    event = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    throw new CheckoutError(400, 'Invalid webhook payload.');
  }
  const payment = event?.data;
  if (event?.type !== 'collection.succeeded' || !PAID.includes(String(payment?.status).toLowerCase())
      || typeof payment.reference !== 'string' || !REFERENCE.test(payment.reference)) {
    return new Response('ok');
  }

  const order = await findOrder(env, payment.reference);
  if (order && order.paystack_mode === paymentMode(env) && matchesOrder(order, payment)) {
    await markPaid(env, order);
  } else {
    // Acknowledge the event. Retrying a mismatched charge cannot reconcile it.
    console.error('Bachs webhook did not match the saved order', payment.reference);
  }
  return new Response('ok');
}

const routes = {
  '/api/bachs/initialize': initialize,
  '/api/bachs/discount': checkDiscount,
  '/api/bachs/verify': verify,
  '/api/bachs/webhook': webhook,
};

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const handler = routes[path];
    if (!handler) return env.ASSETS.fetch(request);
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    if (!paymentMode(env) || !env.SUPABASE_SERVICE_ROLE_KEY) {
      return json({ error: 'Payments are not connected yet. Please check back soon.' }, 503);
    }
    try {
      return await handler(request, env);
    } catch (error) {
      if (error instanceof CheckoutError) return json({ error: error.message }, error.status);
      console.error('Unexpected checkout error', path, error.name);
      return json({ error: 'Checkout is temporarily unavailable. Please try again.' }, 503);
    }
  },
};
