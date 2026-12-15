// Tawel Style checkout. The Worker owns order creation and payment reconciliation.
const SUPABASE_URL = 'https://gnbmbvsumegybmuqvbkn.supabase.co';
const PAYSTACK_URL = 'https://api.paystack.co';
const CURRENCY = 'USD';
const REFERENCE = /^TS-PAY-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ADDRESS_FIELDS = ['address', 'city', 'postcode', 'country'];

class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function paystackMode(env) {
  return /^sk_(test|live)_.+/.exec(env.PAYSTACK_SECRET_KEY)?.[1];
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
      Authorization: 'Bearer ' + key,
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

async function paystack(env, path, options = {}) {
  const response = await fetch(PAYSTACK_URL + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + env.PAYSTACK_SECRET_KEY,
      'Content-Type': 'application/json',
    },
  });
  const result = await response.json();
  if (!response.ok || result.status !== true || !result.data) {
    console.error('Paystack request failed', options.method || 'GET', response.status);
    throw new CheckoutError(502, 'Paystack is temporarily unavailable. Please try again.');
  }
  return result.data;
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

async function initialize(request, env) {
  const body = await readJson(request);
  const email = field(body?.customer_email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new CheckoutError(400, 'Please enter a valid email address.');
  }
  const name = field(body.customer_name, 160);
  const address = Object.fromEntries(ADDRESS_FIELDS.map(key => [key, field(body.shipping_address?.[key], 250)]));
  const { items, total } = await priceCart(env, body.items);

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
      shipping_address: address,
      items,
      amount: total / 100,
      currency: CURRENCY,
      paystack_mode: paystackMode(env),
      payment_status: 'pending',
    }),
  });

  const transaction = await paystack(env, '/transaction/initialize', {
    method: 'POST',
    body: JSON.stringify({
      reference,
      email,
      amount: total,
      currency: CURRENCY,
      callback_url: new URL('/order-confirmation.html', request.url).toString(),
    }),
  });
  const authorizationUrl = URL.parse(transaction.authorization_url);
  if (transaction.reference !== reference || authorizationUrl?.origin !== 'https://checkout.paystack.com'
      || authorizationUrl.username || authorizationUrl.password) {
    throw new CheckoutError(502, 'Paystack did not return a valid checkout session. Please try again.');
  }

  return json({ reference, authorization_url: authorizationUrl.href });
}

async function findOrder(env, reference) {
  const [order] = await database(env, 'orders', {
    select: 'reference,amount,currency,paystack_mode,payment_status',
    reference: 'eq.' + reference,
    limit: '1',
  });
  return order;
}

function matchesOrder(order, transaction) {
  return order.reference === transaction.reference
    && order.currency === transaction.currency
    && order.paystack_mode === transaction.domain
    && minorUnits(order.amount) === transaction.amount;
}

// Also lowers stock. The database function ignores an order that is already
// paid, so verify and webhook can both call it, at once or repeatedly.
async function markPaid(env, order) {
  if (order.payment_status === 'paid') return;
  await database(env, 'rpc/mark_order_paid', {}, {
    method: 'POST',
    body: JSON.stringify({ order_reference: order.reference }),
  });
}

async function verify(request, env) {
  const body = await readJson(request);
  const reference = body?.reference;
  if (typeof reference !== 'string' || !REFERENCE.test(reference)) {
    throw new CheckoutError(400, 'This payment reference is invalid.');
  }
  const order = await findOrder(env, reference);
  if (!order) throw new CheckoutError(404, 'We could not find this order.');
  if (order.payment_status === 'paid') return json({ status: 'paid' });
  if (order.paystack_mode !== paystackMode(env)) {
    throw new CheckoutError(409, 'This payment belongs to a different Paystack mode.');
  }

  const transaction = await paystack(env, '/transaction/verify/' + reference);
  if (!matchesOrder(order, transaction)) {
    console.error('Paystack verification did not match the saved order');
    throw new CheckoutError(409, 'We could not match this payment to your order. Please contact Tawel Style before paying again.');
  }
  if (transaction.status === 'success') {
    await markPaid(env, order);
    return json({ status: 'paid' });
  }
  if (transaction.status === 'failed' || transaction.status === 'abandoned') {
    return json({ status: 'failed' });
  }
  return json({ status: 'pending' });
}

async function verifySignature(secret, signatures, body) {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-512' }, false, ['verify'],
  );
  for (const signature of signatures) {
    if (!signature || !/^[0-9a-f]{128}$/i.test(signature)) continue;
    const digest = Uint8Array.from(signature.match(/../g), byte => Number.parseInt(byte, 16));
    if (await crypto.subtle.verify('HMAC', key, digest, body)) return true;
  }
  return false;
}

function hasValidWebhookSignature(request, env, rawBody) {
  if (!env.PAYSTACK_WEBHOOK_SECRET) {
    return verifySignature(env.PAYSTACK_SECRET_KEY, [request.headers.get('x-paystack-signature')], rawBody);
  }

  const parts = (request.headers.get('paystack-signature') || '').split(',').map(part => part.trim());
  const timestamps = parts.filter(part => part.startsWith('t='));
  const timestamp = timestamps[0]?.slice(2);
  if (timestamps.length !== 1 || !/^\d+$/.test(timestamp)
      || Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) {
    return false;
  }

  const signatures = parts.filter(part => part.startsWith('v1=whk_')).map(part => part.split(':')[1]);
  const prefix = new TextEncoder().encode(timestamp + '.');
  const signedBody = new Uint8Array(prefix.length + rawBody.byteLength);
  signedBody.set(prefix);
  signedBody.set(new Uint8Array(rawBody), prefix.length);
  return verifySignature(env.PAYSTACK_WEBHOOK_SECRET, signatures, signedBody);
}

async function webhook(request, env) {
  const rawBody = await request.arrayBuffer();
  if (!await hasValidWebhookSignature(request, env, rawBody)) {
    throw new CheckoutError(401, 'Invalid signature.');
  }

  let event;
  try {
    event = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    throw new CheckoutError(400, 'Invalid webhook payload.');
  }
  const transaction = event?.data;
  if (event?.event !== 'charge.success' || transaction?.status !== 'success'
      || typeof transaction.reference !== 'string' || !REFERENCE.test(transaction.reference)
      || transaction.domain !== paystackMode(env)) {
    return new Response('ok');
  }

  const order = await findOrder(env, transaction.reference);
  if (order && matchesOrder(order, transaction)) {
    await markPaid(env, order);
  } else {
    // Acknowledge the event. Retrying a mismatched charge cannot reconcile it.
    console.error('Paystack webhook did not match the saved order', transaction.reference);
  }
  return new Response('ok');
}

const routes = {
  '/api/paystack/initialize': initialize,
  '/api/paystack/verify': verify,
  '/api/paystack/webhook': webhook,
};

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const handler = routes[path];
    if (!handler) return env.ASSETS.fetch(request);
    if (request.method !== 'POST') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
    }
    if (!paystackMode(env) || !env.SUPABASE_SERVICE_ROLE_KEY) {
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
