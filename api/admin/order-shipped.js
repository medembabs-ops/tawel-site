// Emails the customer once an order is marked shipped in the admin. The order
// is read here, so the page can only choose which shipped order it is about.
import { auth, json, signedInUser } from '../../worker/admin-auth.js';
import { sendOrderEmail } from '../../worker/email.js';

export default {
  async fetch(request) {
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    try {
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.RESEND_API_KEY) return json({ sent: false, reason: 'Email is not connected yet.' });
      if (!await signedInUser(request)) return json({ error: 'Log in again first.' }, 401);
      const id = (await request.json().catch(() => null))?.order_id;
      if (!Number.isSafeInteger(id)) return json({ error: 'That order was not found.' }, 400);
      const response = await auth(`/rest/v1/orders?id=eq.${id}&payment_status=eq.paid&shipped_at=not.is.null&select=*`);
      if (!response.ok) throw new Error('order ' + response.status);
      const [order] = await response.json();
      if (!order) return json({ error: 'That order is not marked as shipped.' }, 409);
      const sent = await sendOrderEmail(process.env, 'shipped', order);
      return json({ sent, reason: sent ? undefined : 'The email could not be sent.' });
    } catch (error) {
      console.error('Shipped email failed', error.message);
      return json({ error: 'The email could not be sent.' }, 503);
    }
  },
};
