import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import worker from '../worker/index.js';

const env = {
  BACHS_SECRET_KEY: 'sk_sandbox_fixture',
  BACHS_WEBHOOK_SECRET: 'webhook-fixture-secret',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture',
};
const fixture = {
  customer_name: 'Checkout Tester',
  customer_email: 'buyer@example.com',
  shipping_address: { phone: '0803 123 4567', address: 'Test address', landmark: 'Allen roundabout', city: 'Ikeja', state: 'Lagos', postcode: '100001', country: 'Nigeria' },
  items: [{ id: 'rugby-polo', size: 'M', qty: 2, price: 1 }],
  expected_total: 13600,
};
const CHECKOUT_ID = 'chk_fixture';

function post(path, data, headers, bindings = env) {
  return worker.fetch(new Request('https://www.tawelstyle.com/api/bachs/' + path, {
    method: 'POST',
    body: typeof data === 'string' ? data : JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', ...headers },
  }), bindings);
}

function setUp(t) {
  const state = { paymentStatus: 'succeeded', sessionStatus: 'completed', writes: 0, stock: 2, sessionAmount: '136.00' };
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.origin === 'https://api.bachs.io') assert.fail('A sandbox key must not reach the live Bachs API');
    switch (url.pathname) {
      case '/rest/v1/products':
        assert.equal(options.method, undefined, 'only the database function may change stock');
        return Response.json([{
          id: 'rugby-polo', name: 'Rugby Polo', sizes: ['M', 'L'], price: 68, stock: state.stock,
        }]);
      case '/rest/v1/site_content':
        assert.equal(url.searchParams.get('key'), 'eq.shop.delivery');
        return Response.json(state.fees === undefined ? [] : [{ value: state.fees }]);
      case '/rest/v1/discount_codes':
        return Response.json((state.codes || []).filter(row => 'eq.' + row.code === url.searchParams.get('code')));
      case '/rest/v1/orders':
        assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
        assert.equal(options.headers.Authorization, undefined, 'new Supabase secret keys go in apikey only');
        if (options.method === 'POST') {
          state.order = JSON.parse(options.body);
          return new Response(null, { status: 201 });
        }
        assert.equal(options.method, undefined, 'only the database function may mark an order paid');
        if (url.searchParams.has('discount_code')) {
          assert.equal(url.searchParams.get('payment_status'), 'eq.paid');
          return Response.json(Array.from({ length: state.used || 0 }, (_, id) => ({ id })));
        }
        assert.equal(url.searchParams.get('reference'), 'eq.' + state.order.reference);
        return Response.json([state.order]);
      case '/rest/v1/rpc/mark_order_paid':
        assert.equal(options.method, 'POST');
        assert.deepEqual(JSON.parse(options.body), { order_reference: state.order.reference });
        state.writes++;
        await state.beforeWrite?.();
        if (state.failWrite) return new Response(null, { status: 503 });
        markOrderPaid(state);
        return new Response(null, { status: 204 });
      case '/v1/checkout-sessions':
        assert.equal(url.origin, 'https://sandbox-api.bachs.io');
        assert.equal(options.headers.Authorization, 'Bearer ' + env.BACHS_SECRET_KEY);
        state.session = JSON.parse(options.body);
        assert.equal(options.headers['Idempotency-Key'], state.session.reference);
        if (state.limitExceeded) return Response.json({ detail: 'Over the limit', error_code: 'DEPOSIT_LIMIT_EXCEEDED' }, { status: 400 });
        return Response.json({
          checkout_id: CHECKOUT_ID, reference: state.session.reference, status: 'open',
          checkout_url: state.checkoutUrl || 'https://sandbox-checkout.bachs.io/c/fixture',
        }, { status: 201 });
      case '/v1/checkout-sessions/' + CHECKOUT_ID:
        state.lookups = (state.lookups || 0) + 1;
        return Response.json({
          checkout_id: CHECKOUT_ID, reference: state.order.reference, status: state.sessionStatus,
          payment_status: state.paymentStatus, amount: state.sessionAmount, currency: 'NGN',
        });
      case '/emails':
        assert.equal(url.origin, 'https://api.resend.com');
        (state.emails ||= []).push({ key: options.headers['Idempotency-Key'], ...JSON.parse(options.body) });
        if (state.failEmail) throw new TypeError('network');
        return Response.json({ id: 'email' });
      default:
        assert.fail('Unexpected outbound request ' + url.href);
    }
  });
  return state;
}

// Stands in for public.mark_order_paid in supabase/schema.sql.
function markOrderPaid(state) {
  if (state.order.payment_status === 'paid') return;
  state.order.payment_status = 'paid';
  for (const { qty } of state.order.items) {
    if (state.stock !== null) state.stock = Math.max(state.stock - qty, 0);
  }
}

async function initialize(state) {
  const response = await post('initialize', fixture);
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.reference, state.order.reference);
  return session;
}

const verify = state => post('verify', { reference: state.order.reference, checkout_id: CHECKOUT_ID });

function collection(state, overrides = {}) {
  return {
    id: 'evt_fixture',
    type: 'collection.succeeded',
    data: { checkout_id: CHECKOUT_ID, reference: state.order.reference, status: 'SUCCEEDED', amount: '136.00', currency: 'NGN', ...overrides },
  };
}

function signedWebhook(event, { secret = env.BACHS_WEBHOOK_SECRET, timestamp = Math.floor(Date.now() / 1000), v2 = true, bindings } = {}) {
  const body = JSON.stringify(event);
  const signature = createHmac('sha256', secret).update(timestamp + '.' + body).digest('hex');
  const headers = v2
    ? { 'X-Bachs-Signature-V2': `t=${timestamp},v1=${'0'.repeat(64)},v1=${signature}` }
    : { 'X-Bachs-Timestamp': String(timestamp), 'X-Bachs-Signature': signature };
  return post('webhook', body, headers, bindings);
}

test('creates an order and a naira Bachs checkout for the catalogue total', async t => {
  const state = setUp(t);
  const session = await initialize(state);
  assert.match(session.reference, /^TS-PAY-/);
  assert.equal(session.checkout_url, 'https://sandbox-checkout.bachs.io/c/fixture');
  assert.equal(state.order.payment_status, 'pending');
  assert.equal(state.order.paystack_mode, 'test');
  assert.equal(state.order.items[0].price, 68);
  assert.equal(state.order.amount, 136);
  assert.deepEqual(state.session.pricing, { currency: 'NGN', amount: '136.00' });
  assert.equal(state.session.billing_currency, 'NGN');
  assert.equal(state.session.success_url, 'https://www.tawelstyle.com/order-confirmation?reference=' + session.reference);
  assert.equal(state.session.cancel_url, 'https://www.tawelstyle.com/checkout');
});

test('keeps the preorder time the customer agreed to, and refuses a made-up one', async t => {
  const state = setUp(t);
  assert.equal((await post('initialize', { ...fixture, preorder_weeks: 'soon' })).status, 400);
  assert.equal(state.order, undefined);
  assert.equal((await post('initialize', { ...fixture, preorder_weeks: 3 })).status, 200);
  assert.equal(state.order.shipping_address.preorder_weeks, 3);
});

test('rejects a checkout address outside Bachs and explains the card limit', async t => {
  const state = setUp(t);
  state.checkoutUrl = 'https://checkout.example.com/c/fixture';
  assert.equal((await post('initialize', fixture)).status, 502);
  state.checkoutUrl = undefined;
  state.limitExceeded = true;
  const limited = await post('initialize', fixture);
  assert.equal(limited.status, 409);
  assert.match((await limited.json()).error, /card payment limit/);
});

test('rejects a changed total and insufficient stock before creating an order', async t => {
  const state = setUp(t);
  const changed = await post('initialize', { ...fixture, expected_total: 200 });
  assert.equal(changed.status, 409);
  state.stock = 1;
  const soldOut = await post('initialize', fixture);
  assert.equal(soldOut.status, 409);
  assert.equal(state.order, undefined);
  assert.equal(state.session, undefined);
});

test('confirms the payment with Bachs and handles a duplicate webhook', async t => {
  const state = setUp(t);
  await initialize(state);
  assert.deepEqual(await (await verify(state)).json(), { status: 'paid' });
  assert.equal(state.order.payment_status, 'paid');
  assert.equal((await signedWebhook(collection(state))).status, 200);
  assert.equal(state.writes, 1);
});

test('lowers stock once when verify and webhook confirm the payment together', async t => {
  const state = setUp(t);
  state.stock = 5;
  await initialize(state);
  // Hold the first call until the second arrives, so both have read a pending order.
  const bothCalled = Promise.withResolvers();
  state.beforeWrite = () => {
    if (state.writes === 2) bothCalled.resolve();
    return bothCalled.promise;
  };
  const [verification, webhook] = await Promise.all([verify(state), signedWebhook(collection(state))]);
  assert.deepEqual(await verification.json(), { status: 'paid' });
  assert.equal(webhook.status, 200);
  assert.equal(state.writes, 2);
  assert.equal(state.stock, 3);
});

test('leaves untracked stock untouched', async t => {
  const state = setUp(t);
  state.stock = null;
  await initialize(state);
  assert.equal((await signedWebhook(collection(state), { v2: false })).status, 200);
  assert.equal(state.order.payment_status, 'paid');
  assert.equal(state.stock, null);
});

test('marks a successful payment paid when stock ran out after checkout', async t => {
  const state = setUp(t);
  await initialize(state);
  state.stock = 1;
  assert.deepEqual(await (await verify(state)).json(), { status: 'paid' });
  assert.equal(state.order.payment_status, 'paid');
  assert.equal(state.stock, 0);
});

test('keeps an unfinished payment pending and lets a signed webhook confirm it', async t => {
  const state = setUp(t);
  const { reference } = await initialize(state);
  state.paymentStatus = 'processing';
  state.sessionStatus = 'open';
  assert.deepEqual(await (await verify(state)).json(), { status: 'pending' });
  // A return without the checkout waits for the webhook instead of asking Bachs.
  assert.deepEqual(await (await post('verify', { reference })).json(), { status: 'pending' });
  assert.equal(state.lookups, 1);
  assert.equal((await signedWebhook(collection(state))).status, 200);
  assert.equal(state.order.payment_status, 'paid');
  assert.deepEqual(await (await verify(state)).json(), { status: 'paid' });
  assert.equal(state.writes, 1);
});

test('reports an expired or failed checkout as failed', async t => {
  const state = setUp(t);
  await initialize(state);
  state.paymentStatus = 'requires_payment_method';
  state.sessionStatus = 'expired';
  assert.deepEqual(await (await verify(state)).json(), { status: 'failed' });
  state.paymentStatus = 'failed';
  state.sessionStatus = 'open';
  assert.deepEqual(await (await verify(state)).json(), { status: 'failed' });
  assert.equal(state.order.payment_status, 'pending');
});

test('rejects bad signatures and leaves mismatched payments unpaid', async t => {
  const state = setUp(t);
  await initialize(state);
  assert.equal((await signedWebhook(collection(state), { secret: 'wrong-secret' })).status, 400);
  assert.equal((await signedWebhook(collection(state), { timestamp: Math.floor(Date.now() / 1000) - 301 })).status, 400);
  assert.equal((await post('webhook', JSON.stringify(collection(state)))).status, 400);
  assert.equal((await signedWebhook(collection(state, { amount: '1.00' }))).status, 200);
  assert.equal((await signedWebhook(collection(state, { currency: 'USD' }))).status, 200);
  assert.equal((await signedWebhook(collection(state, { status: 'FAILED' }))).status, 200);
  assert.equal((await signedWebhook({ ...collection(state), type: 'checkout.expired' })).status, 200);
  state.sessionAmount = '1.00';
  assert.equal((await verify(state)).status, 409);
  const live = { ...env, BACHS_SECRET_KEY: 'sk_live_fixture' };
  assert.equal((await signedWebhook(collection(state), { bindings: live })).status, 200);
  assert.equal(state.order.payment_status, 'pending');
  assert.equal(state.writes, 0);
});

test('returns an error for a failed database update so Bachs can retry', async t => {
  const state = setUp(t);
  await initialize(state);
  state.failWrite = true;
  assert.equal((await signedWebhook(collection(state))).status, 503);
  assert.equal((await verify(state)).status, 503);
  assert.equal(state.order.payment_status, 'pending');
  assert.equal(state.stock, 2);
  state.failWrite = false;
  assert.equal((await signedWebhook(collection(state))).status, 200);
  assert.equal(state.order.payment_status, 'paid');
  assert.equal(state.stock, 0);
});

test('emails the customer once paid, and never fails the payment over it', async t => {
  const state = setUp(t);
  const bindings = { ...env, RESEND_API_KEY: 're_fixture' };
  const { reference } = await initialize(state);
  state.failEmail = true;
  assert.equal((await signedWebhook(collection(state), { bindings })).status, 200);
  assert.equal(state.order.payment_status, 'paid');
  assert.equal(state.emails.length, 1);
  const [email] = state.emails;
  assert.equal(email.key, 'paid-' + reference);
  assert.deepEqual(email.to, ['buyer@example.com']);
  assert.match(email.html, /Rugby Polo[\s\S]*Size M, quantity 2[\s\S]*₦136/);
  assert.match(email.text, /Test address\nNear Allen roundabout\nIkeja 100001\nLagos\nNigeria\n0803 123 4567/);
  await signedWebhook(collection(state), { bindings });
  assert.equal(state.emails.length, 1);
});

test('adds the fee the owner set for the state', async t => {
  const state = setUp(t);
  state.fees = JSON.stringify({ Lagos: 2500, Oyo: 0 });
  assert.equal((await post('initialize', fixture)).status, 409, 'a total without the fee is refused');
  assert.equal((await post('initialize', { ...fixture, expected_total: 13600 + 250000 })).status, 200);
  assert.equal(state.order.amount, 2636);
  assert.equal(state.order.shipping_address.delivery_fee, 2500);
  assert.equal(state.session.pricing.amount, '2636.00');
  const to = name => ({ ...fixture, shipping_address: { ...fixture.shipping_address, state: name } });
  assert.equal((await post('initialize', to('Oyo'))).status, 200);
  state.order = undefined;
  for (const name of ['Kano', 'constructor']) assert.equal((await post('initialize', to(name))).status, 409);
  state.fees = 'broken';
  assert.equal((await post('initialize', fixture)).status, 503);
  assert.equal(state.order, undefined);
});

test('applies a percentage to the pieces and free delivery to the fee', async t => {
  const state = setUp(t);
  state.fees = JSON.stringify({ Lagos: 2500 });
  const code = { active: true, max_uses: null, expires_at: null, percent: null };
  state.codes = [{ ...code, code: 'TEN', kind: 'percent', percent: 10 }, { ...code, code: 'SHIPFREE', kind: 'free_delivery' }];
  assert.deepEqual(await (await post('discount', { code: ' ten ' })).json(), { code: 'TEN', kind: 'percent', percent: 10 });
  assert.equal((await post('initialize', { ...fixture, discount_code: 'ten', expected_total: 12240 + 250000 })).status, 200);
  assert.deepEqual([state.order.amount, state.order.discount_code, state.order.discount], [2622.4, 'TEN', 13.6]);
  assert.equal((await post('initialize', { ...fixture, discount_code: 'SHIPFREE', expected_total: 13600 })).status, 200);
  assert.deepEqual([state.order.amount, state.order.discount], [136, 2500]);
});

test('refuses codes that are unknown, off, expired or used up', async t => {
  const state = setUp(t);
  const code = { kind: 'percent', percent: 10, active: true, max_uses: null, expires_at: null };
  state.codes = [
    { ...code, code: 'OFF', active: false },
    { ...code, code: 'OLD', expires_at: '2020-01-01T00:00:00Z' },
    { ...code, code: 'LIMITED', max_uses: 2 },
  ];
  state.used = 2;
  for (const name of ['NOPE', 'OFF', 'OLD', 'LIMITED', 'x&select=*', 7]) {
    assert.equal((await post('discount', { code: name })).status, 409, String(name));
    assert.equal((await post('initialize', { ...fixture, discount_code: name, expected_total: 12240 })).status, 409);
  }
  assert.equal(state.order, undefined);
  state.used = 1;
  assert.equal((await post('discount', { code: 'LIMITED' })).status, 200);
});

test('needs a real phone number and keeps the landmark optional', async t => {
  const state = setUp(t);
  const change = fields => post('initialize', { ...fixture, shipping_address: { ...fixture.shipping_address, ...fields } });
  for (const phone of [undefined, '', '12345', 'call me maybe', '080312345678901234']) assert.equal((await change({ phone })).status, 400, String(phone));
  assert.equal((await change({ landmark: 'x'.repeat(251) })).status, 400);
  assert.equal(state.order, undefined);
  assert.equal((await change({ phone: '+234 803 123 4567', landmark: '' })).status, 200);
  assert.equal(state.order.shipping_address.phone, '+234 803 123 4567');
  assert.equal('landmark' in state.order.shipping_address, false);
});
