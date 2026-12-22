// Sends both order emails, with a made-up order, to the address given:
//   node scripts/send-test-emails.mjs you@example.com
// Asks for the Resend API key without showing or saving it.
import { sendOrderEmail } from '../worker/email.js';

const to = process.argv[2];
if (!to?.includes('@')) { console.error('Usage: node scripts/send-test-emails.mjs you@example.com'); process.exit(1); }

function askKey() {
  return new Promise((resolve) => {
    let key = '';
    process.stdout.write('Paste your Resend API key and press Enter (it stays hidden): ');
    process.stdin.setRawMode?.(true);
    process.stdin.setEncoding('utf8').on('data', (text) => {
      if (text.includes('\u0003')) process.exit(1);
      key += text;
      if (/[\r\n]/.test(key)) { process.stdin.setRawMode?.(false); process.stdin.pause(); console.log(); resolve(key.replace(/\x1b\[20[01]~/g, '').trim()); }
    });
  });
}

const env = { RESEND_API_KEY: process.env.RESEND_API_KEY || await askKey() };
const order = {
  reference: 'TS-PAY-TEST-ORDER', customer_name: 'Arnold Test', customer_email: to, currency: 'NGN', amount: 195000,
  shipping_address: { address: '12 Allen Avenue', city: 'Ikeja', postcode: '100271', country: 'Nigeria' },
  items: [
    { name: 'Well Beloved Rugby Polo — Green', size: 'M', qty: 1, price: 65000 },
    { name: 'Well Beloved Rugby Polo — Burgundy', size: 'L', qty: 2, price: 65000 },
  ],
};
for (const kind of ['paid', 'shipped']) {
  const sent = await sendOrderEmail(env, kind, order, { key: `test-${kind}-${Date.now()}` });
  console.log(sent ? `Sent the "${kind}" email to ${to}.` : `The "${kind}" email was not sent. See the line above.`);
  if (!sent) process.exitCode = 1;
}
