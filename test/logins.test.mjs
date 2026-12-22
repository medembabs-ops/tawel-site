import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/admin/logins.js';

const OWNER = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

function setUp(t) {
  const before = process.env.SUPABASE_SERVICE_ROLE_KEY;
  t.after(() => { if (before === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = before; });
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_fixture';
  const state = { created: [], admin: 0 };
  t.mock.method(console, 'error', () => {});
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const { pathname } = new URL(input);
    assert.equal(options.headers.apikey, 'sb_secret_fixture');
    if (pathname === '/auth/v1/user') {
      return options.headers.Authorization === 'Bearer owner-token' ? Response.json({ id: OWNER }) : Response.json({}, { status: 403 });
    }
    assert.ok(['/auth/v1/admin/users', '/auth/v1/admin/users/' + OTHER].includes(pathname), pathname);
    assert.equal(options.headers.Authorization, undefined, 'the caller token must not reach the admin API');
    state.admin++;
    if (options.method === 'PUT') { state.reset = [pathname, JSON.parse(options.body)]; return Response.json({ email: 'other@example.com' }); }
    if (options.method !== 'POST') return Response.json({ users: [{ id: OWNER, email: 'owner@example.com', last_sign_in_at: null, phone: 'private' }] });
    if (state.fail) return Response.json({ error_code: state.fail }, { status: 422 });
    state.created.push(JSON.parse(options.body));
    return Response.json({ id: 'new' });
  });
  return state;
}
const call = (method, body, token = 'owner-token') => handler.fetch(new Request('https://www.tawelstyle.com/api/admin/logins', {
  method, headers: token ? { Authorization: 'Bearer ' + token } : {}, body: body && JSON.stringify(body),
}));
const login = { email: ' New@Example.com ', password: 'temporary-1' };

test('refuses anyone who is not signed in', async t => {
  const state = setUp(t);
  for (const token of ['', 'stranger-token']) {
    assert.equal((await call('GET', undefined, token)).status, 401);
    assert.equal((await call('POST', login, token)).status, 401);
  }
  assert.equal(state.admin, 0);
});

test('lets a signed-in owner create and list logins', async t => {
  const state = setUp(t);
  assert.equal((await call('POST', login)).status, 201);
  assert.deepEqual(state.created, [{ email: 'new@example.com', password: 'temporary-1', email_confirm: true }]);
  assert.deepEqual(await (await call('GET')).json(), { logins: [{ id: OWNER, email: 'owner@example.com', last_sign_in_at: null, you: true }] });
});

test('sets a new password for another login only', async t => {
  const state = setUp(t);
  const change = id => ({ id, email: 'other@example.com', password: 'temporary-2' });
  assert.equal((await call('PUT', change(OTHER), 'stranger-token')).status, 401);
  assert.equal((await call('PUT', change(OWNER))).status, 400);
  assert.equal((await call('PUT', change('../settings'))).status, 400);
  assert.equal(state.admin, 0);
  assert.deepEqual(await (await call('PUT', change(OTHER))).json(), { email: 'other@example.com' });
  assert.deepEqual(state.reset, ['/auth/v1/admin/users/' + OTHER, { password: 'temporary-2' }]);
});

test('explains bad details, duplicates and failures', async t => {
  const state = setUp(t);
  assert.equal((await call('POST', { ...login, email: 'nope' })).status, 400);
  assert.equal((await call('POST', { ...login, password: 'short' })).status, 400);
  assert.equal(state.admin, 0);
  state.fail = 'email_exists';
  assert.equal((await call('POST', login)).status, 409);
  state.fail = 'unexpected';
  assert.equal((await call('POST', login)).status, 503);
});
