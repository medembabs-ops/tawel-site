// Lists and creates admin logins, and sets a new password for one. Every login has full access to the shop, so
// only someone already signed in may use this. The secret key stays here.
import { auth, json, signedInUser } from '../../worker/admin-auth.js';

async function handle(request) {
  if (!['GET', 'POST', 'PUT'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405);
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: 'Admin logins are not connected yet.' }, 503);

  const me = await signedInUser(request);
  if (!me) return json({ error: 'Log in again first.' }, 401);

  if (request.method === 'GET') {
    const response = await auth('/auth/v1/admin/users?per_page=100');
    if (!response.ok) throw new Error('list ' + response.status);
    const { users } = await response.json();
    return json({ logins: users.map(({ id, email, last_sign_in_at }) => ({ id, email, last_sign_in_at: last_sign_in_at || null, you: id === me })) });
  }

  const body = await request.json().catch(() => null);
  const id = request.method === 'PUT' ? String(body?.id) : null;
  if (id && !/^[0-9a-f-]{36}$/.test(id)) return json({ error: 'That login was not found.' }, 400);
  // Your own password needs the current one, under Change password.
  if (id === me) return json({ error: 'Use Change password for your own login.' }, 400);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid email address.' }, 400);
  if (typeof body.password !== 'string' || body.password.length < 10 || body.password.length > 72) {
    return json({ error: 'Use a password of 10 to 72 characters.' }, 400);
  }
  const response = id
    ? await auth('/auth/v1/admin/users/' + id, '', { method: 'PUT', body: JSON.stringify({ password: body.password }) })
    : await auth('/auth/v1/admin/users', '', { method: 'POST', body: JSON.stringify({ email, password: body.password, email_confirm: true }) });
  if (response.ok) return json({ email: (await response.json()).email || email }, id ? 200 : 201);
  if (response.status === 404) return json({ error: 'That login was not found.' }, 404);
  const problem = await response.json().catch(() => null);
  if (problem?.error_code === 'email_exists') return json({ error: 'That email already has a login.' }, 409);
  if (problem?.error_code === 'weak_password') return json({ error: 'That password is too easy to guess. Try another.' }, 400);
  throw new Error('create ' + response.status);
}

export default {
  async fetch(request) {
    try {
      return await handle(request);
    } catch (error) {
      console.error('Admin logins failed', error.message);
      return json({ error: 'Could not reach the login service. Please try again.' }, 503);
    }
  },
};
