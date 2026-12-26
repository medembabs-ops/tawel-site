import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/admin/visitors.js';

function setUp(t, status = 200) {
  const keys = { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', VERCEL_ANALYTICS_TOKEN: 'vercel_fixture' };
  const before = Object.fromEntries(Object.keys(keys).map((key) => [key, process.env[key]]));
  Object.assign(process.env, keys);
  t.after(() => Object.entries(before).forEach(([key, value]) => { if (value === undefined) delete process.env[key]; else process.env[key] = value; }));
  const state = { queries: [] };
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.pathname === '/auth/v1/user') return Response.json({ id: 'owner' }, { status: options.headers.Authorization === 'Bearer owner-token' ? 200 : 403 });
    assert.equal(url.hostname, 'api.vercel.com');
    assert.equal(options.headers.Authorization, 'Bearer vercel_fixture');
    const by = url.searchParams.get('by');
    state.queries.push(by);
    if (status !== 200) return Response.json({}, { status });
    if (by === 'day') return Response.json({ data: [{ timestamp: new Date(Math.floor(Date.now() / 864e5) * 864e5).toISOString(), visitors: 3, pageviews: 9 }] });
    return Response.json({ data: [{ [by]: 'x', visitors: 2, pageviews: 4 }] });
  });
  return state;
}
const call = (token = 'owner-token') => handler.fetch(new Request('https://www.tawelstyle.com/api/admin/visitors', { headers: token ? { Authorization: 'Bearer ' + token } : {} }));

test('visitor numbers need an admin login', async (t) => {
  const state = setUp(t);
  for (const token of ['', 'stranger']) assert.equal((await call(token)).status, 401);
  assert.deepEqual(state.queries, []);
});

test('returns 30 days with quiet days as zero, and the breakdowns', async (t) => {
  setUp(t);
  const body = await (await call()).json();
  assert.equal(body.days.length, 30);
  assert.deepEqual([body.days.at(-1).visitors, body.days.at(-1).views, body.days[0].visitors], [3, 9, 0]);
  for (const key of ['pages', 'sources', 'countries', 'devices']) assert.deepEqual(body[key], [{ name: 'x', visitors: 2, views: 4 }]);
});

test('says when the key is missing or has expired', async (t) => {
  setUp(t, 403);
  assert.match((await (await call()).json()).error, /key has expired/);
  delete process.env.VERCEL_ANALYTICS_TOKEN;
  const missing = await call();
  assert.equal(missing.status, 503);
  assert.match((await missing.json()).error, /not connected/);
});
