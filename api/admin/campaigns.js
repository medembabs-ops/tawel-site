// Emails the guest list from the admin. Sent as a Resend Broadcast, which has
// its own allowance (so a campaign never uses up the order emails' daily limit)
// and looks after unsubscribing. Needs a Full access Resend key.
import { createHash } from 'node:crypto';
import { SUPABASE_URL, auth, json, signedInUser } from '../../worker/admin-auth.js';
import { CAMPAIGN_FROM, REPLY_TO, SITE, campaignEmail } from '../../worker/email.js';

const SEGMENT = 'Tawel Style guest list';
const PHOTOS = SUPABASE_URL + '/storage/v1/object/public/site-images/';
const EMAIL = /^[^\s@",;<>]+@[^\s@",;<>]+\.[^\s@",;<>]+$/;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A problem the admin can act on, shown to them as written.
class Problem extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

async function resend(path, { method = 'GET', body, form } = {}) {
  const response = await fetch('https://api.resend.com' + path, {
    method,
    signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, ...(body && { 'Content-Type': 'application/json' }) },
    body: form || (body && JSON.stringify(body)),
  });
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  console.error('Campaign request was refused', method, path.split('/')[1], response.status, data?.name);
  if (data?.name === 'restricted_api_key') throw new Problem('The Resend key can only send order emails. Campaigns need a key with Full access.', 409);
  if (response.status === 429) throw new Problem('Resend is busy or its limit has been reached. Try again later.', 429);
  if (response.status < 500 && data?.message) throw new Problem('Resend said: ' + String(data.message).slice(0, 300), 409);
  throw new Error('resend ' + response.status);
}

// Email apps trust photos more when they come from the address that sent the
// email. vercel.json passes /email-photos/ on to where they are stored.
const ownPhoto = (photo) => (photo && /^campaign-[\w-]+\.(jpg|png)$/.test(photo.slice(PHOTOS.length)) ? `${SITE}/email-photos/${photo.slice(PHOTOS.length)}` : photo);
const buildEmail = (campaign, unsubscribe) => campaignEmail({ ...campaign, photo: ownPhoto(campaign.photo), photo2: ownPhoto(campaign.photo2) }, unsubscribe);

function readCampaign(body) {
  // Resend fills in {{{...}}} itself, so typed braces must not look like that.
  const read = (key) => String(body?.[key] ?? '').replace(/\{{2,}/g, '{').replace(/\r\n?/g, '\n').trim();
  const campaign = {
    subject: read('subject').replace(/\s+/g, ' '), title: read('title').replace(/\s+/g, ' '), message: read('message'),
    photo: read('photo'), buttonLabel: read('buttonLabel'), buttonLink: read('buttonLink'),
  };
  if (!campaign.subject || campaign.subject.length > 150) throw new Problem('Write a subject of up to 150 letters.');
  if (!campaign.title || campaign.title.length > 150) throw new Problem('Write a headline of up to 150 letters.');
  if (!campaign.message || campaign.message.length > 10000) throw new Problem('Write a message of up to 10,000 letters.');
  if (read('photo2')) {
    campaign.photo2 = read('photo2');
    campaign.photo2After = Number(read('photo2After'));
    if (!Number.isInteger(campaign.photo2After) || campaign.photo2After < 1) throw new Problem('Choose where the second photo goes.');
  }
  if ([campaign.photo, campaign.photo2].some((photo) => photo && !photo.startsWith(PHOTOS))) throw new Problem('Upload the photo again.');
  if (campaign.buttonLabel) {
    if (campaign.buttonLabel.length > 40) throw new Problem('Keep the button to 40 letters.');
    if (!URL.canParse(campaign.buttonLink) || new URL(campaign.buttonLink).protocol !== 'https:') throw new Problem('The button link must start with https://');
  }
  return campaign;
}

// Supabase returns at most 1,000 rows at a time.
async function guestEmails() {
  const emails = new Set();
  for (let last = 0; ;) {
    const response = await auth(`/rest/v1/guest_list?select=id,email&id=gt.${last}&order=id.asc&limit=1000`);
    if (!response.ok) throw new Error('guest list ' + response.status);
    const rows = await response.json();
    // Visitors type these, so anything that isn't a plain address is left out.
    rows.forEach(({ email }) => { const clean = String(email).trim().toLowerCase(); if (EMAIL.test(clean)) emails.add(clean); });
    if (!rows.length) return [...emails];
    last = rows.at(-1).id;
  }
}

// Copies new guests to Resend. People already there are skipped, never
// overwritten, so someone who unsubscribed stays unsubscribed.
async function syncGuests() {
  const emails = await guestEmails();
  if (!emails.length) throw new Problem('Nobody has joined the guest list yet.', 409);
  const { data: segments } = await resend('/segments?limit=100');
  const segment = segments.find(({ name }) => name === SEGMENT) || await resend('/segments', { method: 'POST', body: { name: SEGMENT } });
  const form = new FormData();
  form.set('file', new Blob(['Email\n' + emails.join('\n') + '\n'], { type: 'text/csv' }), 'guests.csv');
  form.set('column_map', JSON.stringify({ email: 'Email' }));
  form.set('on_conflict', 'skip');
  form.set('segments', JSON.stringify([{ id: segment.id }]));
  const { id } = await resend('/contacts/imports', { method: 'POST', form });
  for (let tries = 0; tries < 30; tries += 1) {
    const { status } = await resend('/contacts/imports/' + id);
    if (status === 'completed') return segment.id;
    if (status === 'failed') throw new Problem('Resend could not read the guest list. Nothing was sent.', 409);
    await wait(1500);
  }
  throw new Problem('Resend is still copying the guest list. Nothing was sent. Press Send again in a minute.', 409);
}

const isCampaign = ({ name }) => / \[[0-9a-f]{12}\]$/.test(name || '');

async function send(campaign) {
  // The same email can go to the list only once, however often Send is pressed.
  const name = `${campaign.subject} [${createHash('sha256').update(JSON.stringify(campaign)).digest('hex').slice(0, 12)}]`;
  const find = async () => (await resend('/broadcasts?limit=100')).data.find((entry) => entry.name === name);
  let broadcast = await find();
  if (broadcast && broadcast.status !== 'draft') throw new Problem('This email has already been sent. Change something to send it again.', 409);
  const segmentId = await syncGuests();
  broadcast ||= await resend('/broadcasts', { method: 'POST', body: { name, segment_id: segmentId, from: CAMPAIGN_FROM, reply_to: REPLY_TO, ...buildEmail(campaign) } });
  await resend(`/broadcasts/${broadcast.id}/send`, { method: 'POST', body: {} });
}

// Everyone a campaign did or didn't reach. Stops at 2,000 to stay quick.
async function recipients(id, type) {
  const emails = [];
  for (let after = '', pages = 0; pages < 20; pages += 1) {
    const { data, has_more: more } = await resend(`/broadcasts/${id}/recipients?type=${type}&limit=100${after && `&after=${encodeURIComponent(after)}`}`);
    emails.push(...data.map(({ email }) => email));
    if (!more || !data.length) return { emails, more: false };
    after = data.at(-1).id;
  }
  return { emails, more: true };
}

async function delivery(id) {
  if (!/^[\w-]+$/.test(id) || !isCampaign(await resend('/broadcasts/' + id))) throw new Problem('That campaign was not found.', 404);
  const delivered = await recipients(id, 'delivered');
  const bounced = await recipients(id, 'bounced');
  // People Resend skipped because an earlier email to them bounced.
  const suppressed = await recipients(id, 'suppressed');
  return { delivered: delivered.emails.length, more: delivered.more, failed: [...new Set([...bounced.emails, ...suppressed.emails])] };
}

async function handle(request) {
  if (!['GET', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) return json({ error: 'Email is not connected yet.' }, 503);
  if (!await signedInUser(request)) return json({ error: 'Log in again first.' }, 401);

  if (request.method === 'GET') {
    const id = new URL(request.url).searchParams.get('id');
    if (id) return json(await delivery(id));
    const { data } = await resend('/broadcasts?limit=100');
    return json({ campaigns: data.filter((entry) => isCampaign(entry) && entry.status !== 'draft').map(({ id, name, status, sent_at, created_at }) => ({ id, subject: name.slice(0, -15), status, at: sent_at || created_at })) });
  }

  const body = await request.json().catch(() => null);
  const campaign = readCampaign(body);
  if (body.action === 'preview') return json({ html: buildEmail(campaign, SITE).html });
  if (body.action === 'test') {
    const to = String(body.to ?? '').trim();
    if (!EMAIL.test(to)) throw new Problem('Enter the email address for the test.');
    const { subject, html, text } = buildEmail(campaign, SITE);
    await resend('/emails', { method: 'POST', body: { from: CAMPAIGN_FROM, to: [to], reply_to: REPLY_TO, subject: '[Test] ' + subject, html, text } });
    return json({ sent: true });
  }
  if (body.action !== 'send') throw new Problem('Unknown action.');
  await send(campaign);
  return json({ sent: true });
}

export default {
  async fetch(request) {
    try {
      return await handle(request);
    } catch (error) {
      if (error instanceof Problem) return json({ error: error.message }, error.status);
      console.error('Campaign failed', error.message);
      return json({ error: 'Could not reach the email service. Check Sent campaigns before trying again.' }, 503);
    }
  },
};
