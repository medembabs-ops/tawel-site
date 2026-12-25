import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/admin/campaigns.js';
import { UNSUBSCRIBE, campaignEmail } from '../worker/email.js';

const draft = { subject: 'The new polo', title: 'It is <here>', message: 'First line\nsecond {{{contact.email}}}\n\nLast', photo: '', buttonLabel: 'Shop now', buttonLink: 'https://www.tawelstyle.com/shop' };

const PHOTO = 'https://swncfkwtfhbiqxfgbaff.supabase.co/storage/v1/object/public/site-images/a.jpg';

test('the second photo goes after the chosen paragraph', () => {
  const order = (photo2After, message = 'One.\n\nTwo.\n\nThree.') => campaignEmail({ ...draft, message, photo2: PHOTO, photo2After }).html.match(/One\.|Two\.|Three\.|a\.jpg|Shop now/g).slice(1).join(' ');
  assert.equal(order(1), 'One. a.jpg Two. Three. Shop now');
  assert.equal(order(2), 'One. Two. a.jpg Three. Shop now');
  assert.equal(order(9), 'One. Two. Three. a.jpg Shop now');
  assert.ok(!campaignEmail(draft).html.includes('a.jpg'));
});

function setup(t, { restricted = false, guests = [{ id: 1, email: 'Ada@Example.com' }, { id: 2, email: 'ada@example.com ' }, { id: 5, email: 'x@y.z,evil' }] } = {}) {
  const before = { ...process.env };
  t.after(() => { for (const name of ['SUPABASE_SERVICE_ROLE_KEY', 'RESEND_API_KEY']) { if (before[name] === undefined) delete process.env[name]; else process.env[name] = before[name]; } });
  Object.assign(process.env, { SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_fixture', RESEND_API_KEY: 're_fixture' });
  t.mock.method(console, 'error', () => {});
  const state = { broadcasts: [], segments: [], imports: [], sends: 0, emails: [], failSend: false, recipients: {} };
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input);
    const { method = 'GET' } = options;
    if (url.pathname === '/auth/v1/user') return options.headers.Authorization === 'Bearer owner' ? Response.json({ id: 'me' }) : Response.json({}, { status: 403 });
    if (url.pathname === '/rest/v1/guest_list') return Response.json(guests.filter(({ id }) => id > Number(url.searchParams.get('id').slice(3))));
    assert.equal(url.host, 'api.resend.com');
    if (restricted) return Response.json({ name: 'restricted_api_key', message: 'no' }, { status: 401 });
    if (url.pathname === '/emails') { state.emails.push(JSON.parse(options.body)); return Response.json({ id: 'e' }); }
    if (url.pathname === '/segments') {
      if (method === 'GET') return Response.json({ data: state.segments });
      const segment = { id: 'seg', ...JSON.parse(options.body) };
      state.segments.push(segment);
      return Response.json(segment);
    }
    if (url.pathname === '/contacts/imports') { state.imports.push({ csv: await options.body.get('file').text(), conflict: options.body.get('on_conflict'), segments: options.body.get('segments') }); return Response.json({ id: 'imp' }); }
    if (url.pathname === '/contacts/imports/imp') return Response.json({ status: 'completed' });
    if (url.pathname === '/broadcasts') {
      if (method === 'GET') return Response.json({ data: state.broadcasts });
      const broadcast = { id: 'b' + state.broadcasts.length, status: 'draft', created_at: '2026-12-23', ...JSON.parse(options.body) };
      state.broadcasts.push(broadcast);
      return Response.json({ id: broadcast.id });
    }
    const one = /^\/broadcasts\/(\w+)$/.exec(url.pathname);
    if (one) { const found = state.broadcasts.find((entry) => entry.id === one[1]); return found ? Response.json(found) : Response.json({ message: 'Broadcast not found' }, { status: 404 }); }
    if (url.pathname.endsWith('/recipients')) {
      const all = state.recipients[url.searchParams.get('type')] || [];
      const start = Number(url.searchParams.get('after') || 0);
      return Response.json({ has_more: all.length > start + 100, data: all.slice(start, start + 100).map((email, i) => ({ id: String(start + i + 1), email })) });
    }
    const id = /^\/broadcasts\/(\w+)\/send$/.exec(url.pathname)[1];
    if (state.failSend) return Response.json({}, { status: 500 });
    state.sends += 1;
    state.broadcasts.find((entry) => entry.id === id).status = 'queued';
    return Response.json({ id });
  });
  const call = (token, body, query = '') => handler.fetch(new Request('https://www.tawelstyle.com/api/admin/campaigns' + query, { method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + token }, body: body && JSON.stringify(body) }));
  return { state, call };
}

test('escapes what is typed and carries an unsubscribe link', () => {
  const { html, text } = campaignEmail(draft);
  assert.match(html, /It is &#60;here&#62;/);
  assert.ok(html.includes(`href="${UNSUBSCRIBE}"`) && text.includes(UNSUBSCRIBE));
});

test('only a signed-in admin may send', async t => {
  const { state, call } = setup(t);
  assert.equal((await call('stranger')).status, 401);
  assert.equal((await call('stranger', { action: 'send', ...draft })).status, 401);
  assert.equal(state.sends, 0);
});

test('refuses unfinished emails, foreign photos and unsafe links', async t => {
  const { state, call } = setup(t);
  for (const change of [{ subject: ' ' }, { message: '' }, { photo: 'https://elsewhere.example/a.jpg' }, { photo2: 'https://elsewhere.example/a.jpg', photo2After: '1' }, { photo2: PHOTO }, { buttonLink: 'javascript:alert(1)' }, { buttonLink: '' }]) {
    assert.equal((await call('owner', { action: 'send', ...draft, ...change })).status, 400);
  }
  assert.equal(state.sends, 0);
});

test('sends once to clean, unrepeated addresses without re-subscribing anyone', async t => {
  const { state, call } = setup(t);
  assert.equal((await call('owner', { action: 'send', ...draft })).status, 200);
  assert.deepEqual(state.imports, [{ csv: 'Email\nada@example.com\n', conflict: 'skip', segments: '[{"id":"seg"}]' }]);
  assert.equal(state.broadcasts[0].segment_id, 'seg');
  assert.ok(!state.broadcasts[0].html.includes('{{{contact'));
  assert.equal((await call('owner', { action: 'send', ...draft })).status, 409);
  assert.equal(state.sends, 1);
  const { campaigns } = await (await call('owner')).json();
  assert.deepEqual(campaigns.map(({ subject, status }) => [subject, status]), [['The new polo', 'queued']]);
});

test('a failed send can be retried without making a second email', async t => {
  const { state, call } = setup(t);
  state.failSend = true;
  assert.equal((await call('owner', { action: 'send', ...draft })).status, 503);
  state.failSend = false;
  assert.equal((await call('owner', { action: 'send', ...draft })).status, 200);
  assert.equal(state.broadcasts.length, 1);
  assert.equal(state.sends, 1);
});

test('an empty guest list sends nothing', async t => {
  const { state, call } = setup(t, { guests: [] });
  assert.equal((await call('owner', { action: 'send', ...draft })).status, 409);
  assert.equal(state.broadcasts.length, 0);
});

test('a test goes to one address, and a sending-only key is explained', async t => {
  const { state, call } = setup(t);
  assert.equal((await call('owner', { action: 'test', to: 'me@example.com', ...draft })).status, 200);
  assert.deepEqual(state.emails[0].to, ['me@example.com']);
  assert.ok(!state.emails[0].html.includes(UNSUBSCRIBE));
  t.mock.restoreAll();
  const limited = setup(t, { restricted: true });
  const response = await limited.call('owner');
  assert.equal(response.status, 409);
  assert.match((await response.json()).error, /Full access/);
});

test('counts who a campaign reached and names who it did not', async t => {
  const { state, call } = setup(t);
  await call('owner', { action: 'send', ...draft });
  state.broadcasts.push({ id: 'other', name: 'Someone else', status: 'sent' });
  state.recipients = { delivered: Array.from({ length: 168 }, (_, i) => `g${i}@example.com`), bounced: ['typo@example.com'], suppressed: ['typo@example.com', 'old@example.com'] };
  assert.equal((await call('stranger', undefined, '?id=b0')).status, 401);
  assert.deepEqual(await (await call('owner', undefined, '?id=b0')).json(), { delivered: 168, more: false, failed: ['typo@example.com', 'old@example.com'] });
  assert.equal((await call('owner', undefined, '?id=other')).status, 404);
  assert.equal((await call('owner', undefined, '?id=../emails')).status, 404);
});

test('uploaded photos are served from the shop address', async t => {
  const { call } = setup(t);
  const photo = PHOTO.replace('a.jpg', 'campaign-photo-179.jpg');
  const { html } = await (await call('owner', { action: 'preview', ...draft, photo, photo2: photo.replace('photo', 'photo2'), photo2After: '1' })).json();
  assert.ok(html.includes('https://www.tawelstyle.com/email-photos/campaign-photo-179.jpg'));
  assert.ok(!html.includes('supabase.co'));
});
