import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/paystack/[action].js';

const call = (action, options) => handler.fetch(new Request('https://tawelstyle.com/api/paystack/' + action, options));

test('reads the payment secrets from the Vercel environment', async t => {
  const { PAYSTACK_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  t.after(() => {
    for (const [name, value] of Object.entries({ PAYSTACK_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  delete process.env.PAYSTACK_SECRET_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  assert.equal((await call('webhook', { method: 'POST', body: '{}' })).status, 503);

  process.env.PAYSTACK_SECRET_KEY = 'sk_test_fixture';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'database-fixture-secret';
  // Reaching the signature check shows both secrets were found.
  assert.equal((await call('webhook', { method: 'POST', body: '{}' })).status, 401);
});

test('answers unknown payment routes with 404', async () => {
  assert.equal((await call('unknown')).status, 404);
});
