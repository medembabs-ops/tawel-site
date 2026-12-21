import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/bachs/[action].js';

const call = (action, options) => handler.fetch(new Request('https://tawelstyle.com/api/bachs/' + action, options));

test('reads the Bachs and database secrets from the Vercel environment', async t => {
  const { BACHS_SECRET_KEY, BACHS_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY } = process.env;
  t.after(() => {
    for (const [name, value] of Object.entries({ BACHS_SECRET_KEY, BACHS_WEBHOOK_SECRET, SUPABASE_SERVICE_ROLE_KEY })) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  delete process.env.BACHS_SECRET_KEY;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  assert.equal((await call('webhook', { method: 'POST', body: '{}' })).status, 503);

  process.env.BACHS_SECRET_KEY = 'sk_sandbox_fixture';
  process.env.BACHS_WEBHOOK_SECRET = 'webhook-fixture-secret';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'database-fixture-secret';
  // Reaching the signature check shows both secrets were found.
  assert.equal((await call('webhook', { method: 'POST', body: '{}' })).status, 400);
});

test('answers unknown payment routes with 404', async () => {
  assert.equal((await call('unknown')).status, 404);
});
