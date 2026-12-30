// The emails customers get about an order, sent through Resend. Email apps
// ignore stylesheets, so the design is tables with inline styles, and every
// image is a full address on the live site.
const SITE = 'https://www.tawelstyle.com';
const FROM = 'Tawel Style <orders@tawelstyle.com>';
const REPLY_TO = 'tawelstyle@gmail.com';

const BORDEAUX = '#63010F';
const INK = '#1A1315';
const SOFT = '#655B5D';
const RULE = '#E4DCD7';
const SERIF = "'Bodoni Moda','Bodoni MT',Didot,'Playfair Display',Georgia,serif";
const SANS = "Inter,'Helvetica Neue',Helvetica,Arial,sans-serif";

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const money = (order, amount) => (order.currency === 'NGN' ? '₦' : order.currency + ' ')
  + Number(amount).toLocaleString('en-US', { maximumFractionDigits: 2 });

function address(order) {
  const a = order.shipping_address || {};
  return [order.customer_name, a.address, a.landmark && `Near ${a.landmark}`, [a.city, a.postcode].filter(Boolean).join(' '), a.state, a.country, a.phone].filter(Boolean);
}

// Delivery and discount, for orders that recorded them.
function extras(order) {
  const fee = order.shipping_address?.delivery_fee;
  return [
    fee === undefined ? null : ['Delivery', fee ? money(order, fee) : 'Free'],
    order.discount_code ? [`Discount ${order.discount_code}`, '-' + money(order, order.discount)] : null,
  ].filter(Boolean);
}

const row = (content, style = '') => `<tr><td style="padding:0 40px;${style}" class="pad">${content}</td></tr>`;
const heading = (text) => `<h2 style="margin:0 0 12px;font:400 20px/1.3 ${SERIF};color:${INK}">${text}</h2>`;
// The block stripe of the rugby polo, as in the site's footer.
const stripe = [BORDEAUX, '#FFFFFF', BORDEAUX].map((colour) => `<tr><td height="14" bgcolor="${colour}" style="height:14px;font-size:0;line-height:0;background:${colour}">&nbsp;</td></tr>`).join('');

// The frame every email shares: masthead, optional photo, content, footer.
function frame({ title, preview, photo, photoAlt, content, footer = '' }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(title)}</title>
<style>@media (max-width:620px){.pad{padding-left:24px!important;padding-right:24px!important}.title{font-size:32px!important}}</style>
</head>
<body style="margin:0;padding:0;background:#F6F2EC">
<div style="display:none;max-height:0;overflow:hidden">${esc(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#F6F2EC"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="width:100%;max-width:600px;background:#FFFFFF">
<tr><td align="center" bgcolor="${BORDEAUX}" style="padding:30px 24px;background:${BORDEAUX}"><a href="${SITE}" style="color:#FFFFFF;text-decoration:none;font:400 28px/1 ${SERIF}"><img src="${SITE}/assets/img/email/wordmark-white.png" width="220" alt="Tawel Style" style="display:block;width:220px;height:auto;border:0;color:#FFFFFF"></a></td></tr>
${photo ? `<tr><td><img src="${esc(photo)}" width="600" alt="${esc(photoAlt)}" style="display:block;width:100%;height:auto;border:0"></td></tr>\n` : ''}${content}
${stripe}
<tr><td align="center" bgcolor="${BORDEAUX}" style="padding:22px 24px 30px;background:${BORDEAUX};font:400 13px/1.6 ${SANS};color:#F6F2EC"><a href="${SITE}" style="color:#F6F2EC">tawelstyle.com</a>${footer}</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

const headline = (title) => `<h1 class="title" style="margin:0 0 14px;font:400 38px/1.12 ${SERIF};letter-spacing:-0.02em;color:${BORDEAUX}">${esc(title)}</h1>`;

function layout({ order, preview, title, intro, photo, photoAlt, itemsTitle }) {
  const items = order.items.map((item) => `
    <tr>
      <td style="padding:14px 0;border-top:1px solid ${RULE};font:400 15px/1.5 ${SANS};color:${INK}">${esc(item.name)}<br><span style="font-size:13px;color:${SOFT}">${item.size ? `Size ${esc(item.size)}, ` : ''}quantity ${Number(item.qty)}</span></td>
      <td align="right" valign="top" style="padding:14px 0 14px 16px;border-top:1px solid ${RULE};font:400 15px/1.5 ${SANS};color:${INK};white-space:nowrap">${esc(money(order, item.price * item.qty))}</td>
    </tr>`).join('');

  return frame({ title, preview, photo: `${SITE}/assets/img/email/${photo}`, photoAlt, content: `${row(`${headline(title)}
<p style="margin:0;font:400 16px/1.65 ${SANS};color:${INK}">${esc(intro)}</p>`, 'padding-top:40px;padding-bottom:36px;')}
${row(`${heading(itemsTitle)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items}${extras(order).map(([label, value]) => `
    <tr><td style="padding:14px 0;border-top:1px solid ${RULE};font:400 15px/1.5 ${SANS};color:${INK}">${esc(label)}</td><td align="right" style="padding:14px 0;border-top:1px solid ${RULE};font:400 15px/1.5 ${SANS};color:${INK};white-space:nowrap">${esc(value)}</td></tr>`).join('')}
    <tr><td style="padding:16px 0 0;border-top:1px solid ${INK};font:600 16px/1.5 ${SANS};color:${INK}">Total paid</td><td align="right" style="padding:16px 0 0;border-top:1px solid ${INK};font:600 16px/1.5 ${SANS};color:${INK};white-space:nowrap">${esc(money(order, order.amount))}</td></tr></table>`, 'padding-bottom:36px;')}
${row(`${heading('Delivering to')}<p style="margin:0;font:400 15px/1.65 ${SANS};color:${INK}">${address(order).map(esc).join('<br>')}</p>`, 'padding-bottom:36px;')}
${row(`<p style="margin:0;font:400 14px/1.65 ${SANS};color:${SOFT}">Questions about your order? Reply to this email and we will help.<br>Order reference: <span style="word-break:break-all">${esc(order.reference)}</span></p>`, 'padding-bottom:40px;')}` });
}

function plainText({ order, title, intro, itemsTitle }) {
  return [title, '', intro, '', itemsTitle,
    ...order.items.map((item) => `- ${item.name}${item.size ? `, size ${item.size}` : ''}, quantity ${item.qty}: ${money(order, item.price * item.qty)}`),
    ...extras(order).map(([label, value]) => `${label}: ${value}`),
    `Total paid: ${money(order, order.amount)}`, '', 'Delivering to', ...address(order), '',
    'Questions about your order? Reply to this email.', `Order reference: ${order.reference}`, '', SITE].join('\n');
}

const EMAILS = {
  paid: (order) => ({
    subject: 'Your Tawel Style order is confirmed',
    preview: 'We have your payment and are getting your order ready.',
    title: `Thank you, ${firstName(order)}`,
    intro: order.shipping_address?.preorder_weeks
      ? `We have your payment. This is a preorder and ships in ${Number(order.shipping_address.preorder_weeks)} week${Number(order.shipping_address.preorder_weeks) === 1 ? '' : 's'}. We will reach out if anything changes, and email you again when it is on its way.`
      : 'We have your payment and are getting your order ready. We will email you again when it is on its way.',
    photo: 'confirmed.jpg',
    photoAlt: 'Two players in burgundy and white Tawel Style rugby polos',
    itemsTitle: 'Your order',
  }),
  shipped: (order) => ({
    subject: 'Your Tawel Style order is on its way',
    preview: 'Your order has been sent.',
    title: `On its way, ${firstName(order)}`,
    intro: 'Your order has been sent to the address below. If anything there looks wrong, reply to this email as soon as you can.',
    photo: 'shipped.jpg',
    photoAlt: 'Tawel Style rugby polo, worn',
    itemsTitle: 'In your parcel',
  }),
};

const firstName = (order) => String(order.customer_name || '').trim().split(/\s+/)[0] || 'friend';

export function orderEmail(kind, order) {
  const content = { order, ...EMAILS[kind](order) };
  return { subject: content.subject, html: layout(content), text: plainText(content) };
}

// Resend drops a repeat with the same key for 24 hours, so verify, the webhook
// and its retries send one email between them. Returns whether it was accepted:
// a failed email must never fail a payment.
export async function sendOrderEmail(env, kind, order, { to = order.customer_email, key = `${kind}-${order.reference}` } = {}) {
  if (!env.RESEND_API_KEY) return false;
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, ...orderEmail(kind, order) }),
    });
    if (!response.ok) console.error('Order email was refused', kind, response.status, (await response.json().catch(() => null))?.name);
    return response.ok;
  } catch (error) {
    console.error('Order email failed', kind, error.name);
    return false;
  }
}

// Campaign emails, written in the admin and sent by Resend as a Broadcast,
// which puts each person's own link in place of UNSUBSCRIBE.
export const CAMPAIGN_FROM = 'Tawel Style <info@tawelstyle.com>';
export { REPLY_TO, SITE };
export const UNSUBSCRIBE = '{{{RESEND_UNSUBSCRIBE_URL}}}';

export function campaignEmail({ subject, title, message, photo, photo2, photo2After, buttonLabel, buttonLink }, unsubscribe = UNSUBSCRIBE) {
  const paragraphs = message.split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean);
  // The second photo goes after the chosen paragraph, splitting the text in two.
  const split = photo2 ? Math.min(photo2After, paragraphs.length) : paragraphs.length;
  const copy = (list) => list.map((text, i) => `<p style="margin:${i ? 16 : 0}px 0 0;font:400 16px/1.65 ${SANS};color:${INK}">${esc(text).replaceAll('\n', '<br>')}</p>`).join('');
  const button = buttonLabel ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:${photo2 && split === paragraphs.length ? 0 : 28}px"><tr><td bgcolor="${BORDEAUX}" style="background:${BORDEAUX}"><a href="${esc(buttonLink)}" style="display:inline-block;padding:15px 30px;font:500 15px/1.2 ${SANS};color:#FFFFFF;text-decoration:none">${esc(buttonLabel)}</a></td></tr></table>` : '';
  return {
    subject,
    html: frame({
      title,
      preview: paragraphs[0].slice(0, 120),
      // The order emails' photo, unless the owner adds one.
      photo: photo || `${SITE}/assets/img/email/confirmed.jpg`,
      photoAlt: photo ? '' : 'Two players in burgundy and white Tawel Style rugby polos',
      content: (photo2
        ? row(headline(title) + copy(paragraphs.slice(0, split)), 'padding-top:40px;padding-bottom:32px;')
          + `<tr><td><img src="${esc(photo2)}" width="600" alt="" style="display:block;width:100%;height:auto;border:0"></td></tr>`
          + row(copy(paragraphs.slice(split)) + button, `padding-top:32px;padding-bottom:${button || split < paragraphs.length ? 36 : 0}px;`)
        : row(headline(title) + copy(paragraphs) + button, 'padding-top:40px;padding-bottom:36px;'))
        + row(`<p style="margin:0;font:400 14px/1.65 ${SANS};color:${SOFT}">Questions? Reply to this email and we will help.</p>`, 'padding-bottom:40px;'),
      footer: `<br><br>You joined the Tawel Style guest list.<br><a href="${unsubscribe}" style="color:#F6F2EC">Unsubscribe</a>`,
    }),
    text: [title, '', paragraphs.join('\n\n'), '', ...(buttonLabel ? [`${buttonLabel}: ${buttonLink}`, ''] : []), 'Questions? Reply to this email and we will help.', '', 'You joined the Tawel Style guest list.', `Unsubscribe: ${unsubscribe}`].join('\n'),
  };
}
