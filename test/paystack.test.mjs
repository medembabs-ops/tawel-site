import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../worker/index.js', import.meta.url), 'utf8');
const { default: worker } = await import('data:text/javascript,' + encodeURIComponent(source));

const env = {
  PAYSTACK_SECRET_KEY: 'sk_test_fixture',
  SUPABASE_SERVICE_ROLE_KEY: 'database-fixture-secret',
};
const fixture = {
  customer_name: 'Checkout Tester',
  customer_email: 'buyer@example.com',
  shipping_address: { address: 'Test address', city: 'Lagos', postcode: '100001', country: 'Nigeria' },
  items: [{ id: 'rugby-polo', size: 'M', qty: 2, price: 1 }],
  expected_total: 13600,
};

function post(path, data, headers, bindings = env) {
  return worker.fetch(new Request('https://tawelstyle.com/api/paystack/' + path, {
    method: 'POST',
    body: JSON.stringify(data),
    headers: { 'Content-Type': 'application/json', ...headers },
  }), bindings);
}

function setUp(t) {
  const state = { status: 'success', mode: 'test', writes: 0, stock: 2 };
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    switch (url.pathname) {
      case '/rest/v1/products':
        return Response.json([{
          id: 'rugby-polo', name: 'Rugby Polo', sizes: ['M', 'L'], price: 68, stock: state.stock,
        }]);
      case '/rest/v1/orders':
        assert.equal(options.headers.apikey, env.SUPABASE_SERVICE_ROLE_KEY);
        if (options.method === 'POST') {
          state.order = JSON.parse(options.body);
          return new Response(null, { status: 201 });
        }
        assert.equal(url.searchParams.get('reference'), 'eq.' + state.order.reference);
        if (options.method === 'PATCH') {
          assert.equal(url.searchParams.get('payment_status'), 'neq.paid');
          state.writes++;
          if (state.failWrite) return new Response(null, { status: 503 });
          state.order.payment_status = JSON.parse(options.body).payment_status;
          return new Response(null, { status: 204 });
        }
        return Response.json([state.order]);
      case '/transaction/initialize':
        assert.equal(options.headers.Authorization, 'Bearer ' + env.PAYSTACK_SECRET_KEY);
        state.initialization = JSON.parse(options.body);
        return Response.json({ status: true, data: {
          reference: state.initialization.reference,
          authorization_url: 'https://checkout.paystack.com/fixture',
        } });
      case '/transaction/verify/' + state.order?.reference:
        return Response.json({ status: true, data: payment(state) });
      default:
        assert.fail('Unexpected outbound request ' + url.pathname);
    }
  });
  return state;
}

async function initialize(state) {
  const response = await post('initialize', fixture);
  assert.equal(response.status, 200);
  const session = await response.json();
  assert.equal(session.reference, state.order.reference);
  return session;
}

function payment(state, overrides = {}) {
  return {
    reference: state.order.reference,
    amount: 13600,
    currency: 'USD',
    status: state.status,
    domain: state.mode,
    ...overrides,
  };
}

function signedWebhook(data, secret = env.PAYSTACK_SECRET_KEY) {
  const event = { event: 'charge.success', data };
  const signature = createHmac('sha512', secret).update(JSON.stringify(event)).digest('hex');
  return post('webhook', event, { 'x-paystack-signature': signature });
}

test('creates an order and charges the catalogue total in US cents', async t => {
  const state = setUp(t);
  const session = await initialize(state);
  assert.match(session.reference, /^TS-PAY-/);
  assert.equal(session.authorization_url, 'https://checkout.paystack.com/fixture');
  assert.equal(state.order.payment_status, 'pending');
  assert.equal(state.order.paystack_mode, 'test');
  assert.equal(state.order.items[0].price, 68);
  assert.equal(state.order.amount, 136);
  assert.equal(state.initialization.amount, 13600);
  assert.equal(state.initialization.currency, 'USD');
  assert.equal(state.initialization.callback_url, 'https://tawelstyle.com/order-confirmation.html');
});

test('rejects a changed total and insufficient stock before creating an order', async t => {
  const state = setUp(t);
  const changed = await post('initialize', { ...fixture, expected_total: 200 });
  assert.equal(changed.status, 409);
  state.stock = 1;
  const soldOut = await post('initialize', fixture);
  assert.equal(soldOut.status, 409);
  assert.equal(state.order, undefined);
  assert.equal(state.initialization, undefined);
});

test('confirms the payment from Paystack and handles a duplicate webhook', async t => {
  const state = setUp(t);
  const { reference } = await initialize(state);
  const verification = await post('verify', { reference });
  assert.deepEqual(await verification.json(), { status: 'paid' });
  assert.equal(state.order.payment_status, 'paid');
  assert.equal((await signedWebhook(payment(state))).status, 200);
  assert.equal(state.writes, 1);
});

test('keeps a pending transaction unpaid and lets a signed webhook confirm it', async t => {
  const state = setUp(t);
  const { reference } = await initialize(state);
  state.status = 'pending';
  const verification = await post('verify', { reference });
  assert.deepEqual(await verification.json(), { status: 'pending' });
  assert.equal(state.order.payment_status, 'pending');
  state.status = 'success';
  assert.equal((await signedWebhook(payment(state))).status, 200);
  assert.equal(state.order.payment_status, 'paid');
  const afterWebhook = await post('verify', { reference });
  assert.deepEqual(await afterWebhook.json(), { status: 'paid' });
  assert.equal(state.writes, 1);
});

test('rejects an invalid signature and leaves mismatched payments unpaid', async t => {
  const state = setUp(t);
  const { reference } = await initialize(state);
  assert.equal((await signedWebhook(payment(state), 'wrong-key')).status, 401);
  assert.equal((await signedWebhook(payment(state, { amount: 1 }))).status, 200);
  assert.equal((await signedWebhook(payment(state, { currency: 'NGN' }))).status, 200);
  state.mode = 'live';
  assert.equal((await post('verify', { reference })).status, 409);
  assert.equal(state.order.payment_status, 'pending');
  assert.equal(state.writes, 0);
});

test('returns an error for a failed database update so Paystack can retry', async t => {
  const state = setUp(t);
  await initialize(state);
  state.failWrite = true;
  assert.equal((await signedWebhook(payment(state))).status, 503);
  assert.equal(state.order.payment_status, 'pending');
  state.failWrite = false;
  assert.equal((await signedWebhook(payment(state))).status, 200);
  assert.equal(state.order.payment_status, 'paid');
});

test('accepts a timestamped signature and rejects stale signatures when configured', async t => {
  const state = setUp(t);
  await initialize(state);
  const secret = 'whsec_fixture';
  const bindings = { ...env, PAYSTACK_WEBHOOK_SECRET: secret };
  const event = { event: 'charge.success', data: payment(state) };
  const now = Math.floor(Date.now() / 1000);
  const signed = timestamp => {
    const digest = createHmac('sha512', secret).update(timestamp + '.').update(JSON.stringify(event)).digest('hex');
    return post('webhook', event, {
      'paystack-signature': 't=' + timestamp + ',v1=whk_other:' + '0'.repeat(128) + ',v1=whk_fixture:' + digest,
    }, bindings);
  };

  assert.equal((await signed(now - 301)).status, 401);
  assert.equal((await post('webhook', event, {
    'x-paystack-signature': createHmac('sha512', env.PAYSTACK_SECRET_KEY).update(JSON.stringify(event)).digest('hex'),
  }, bindings)).status, 401);
  assert.equal(state.order.payment_status, 'pending');
  assert.equal((await signed(now)).status, 200);
  assert.equal(state.order.payment_status, 'paid');
});
