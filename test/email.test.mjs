import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/admin/order-shipped.js';
import { orderEmail } from '../worker/email.js';

const order = {
  reference: 'TS-PAY-1', customer_name: '<b>Ada</b> Obi', customer_email: 'ada@example.com', currency: 'NGN', amount: 65000,
  shipping_address: { address: '1 "Main" St', city: 'Lagos', country: 'Nigeria' }, items: [{ name: 'Polo <script>', size: 'M', qty: 1, price: 65000 }],
};

test('escapes what customers type', () => {
  const { html } = orderEmail('paid', order);
  assert.doesNotMatch(html, /<script>|<b>Ada/);
  assert.match(html, /₦65,000/);
});

test('emails only shipped orders, and only for a signed-in admin', async t => {
  const before = { ...process.env };
  t.after(() => { for (const name of ['SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY']) { if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name]; } });
  Object.assign(process.env, { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', RESEND_API_KEY: 're_fixture' });
  const sent = [];
  let rows = [];
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') return options.headers.Authorization === 'Bearer owner' ? Response.json({ id: 'me' }) : Response.json({}, { status: 403 });
    if (url.pathname === '/rest/v1/orders') {
      assert.equal(url.searchParams.get('shipped_at'), 'not.is.null');
      assert.equal(url.searchParams.get('id'), 'eq.7');
      return Response.json(rows);
    }
    sent.push([options.headers['Idempotency-Key'], JSON.parse(options.body)]);
    return Response.json({ id: 'email' });
  });
  const call = (token, id) => handler.fetch(new Request('https://www.tawelstyle.com/api/admin/order-shipped', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify({ order_id: id }) }));
  assert.equal((await call('stranger', 7)).status, 401);
  assert.equal((await call('owner', '7&id=gt.0')).status, 400);
  assert.equal((await call('owner', 7)).status, 409);
  assert.equal(sent.length, 0);
  rows = [order];
  assert.deepEqual(await (await call('owner', 7)).json(), { sent: true });
  assert.equal(sent[0][0], 'shipped-TS-PAY-1');
  assert.deepEqual(sent[0][1].to, ['ada@example.com']);
  assert.match(sent[0][1].subject, /on its way/);
});
