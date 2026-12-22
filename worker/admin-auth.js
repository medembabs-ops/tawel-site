// Shared by the admin endpoints: the secret key, and who is asking.
export const SUPABASE_URL = 'https://swncfkwtfhbiqxfgbaff.supabase.co';

export const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export function auth(path, token, options = {}) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  // Older service_role keys are tokens and also go in Authorization.
  const bearer = token || (key.startsWith('eyJ') ? key : '');
  return fetch(SUPABASE_URL + path, {
    ...options,
    headers: { apikey: key, 'Content-Type': 'application/json', ...(bearer && { Authorization: 'Bearer ' + bearer }) },
  });
}

// The id of the signed-in admin making the request, or null.
export async function signedInUser(request) {
  const token = /^Bearer (\S+)$/.exec(request.headers.get('authorization') || '')?.[1];
  if (!token) return null;
  const caller = await auth('/auth/v1/user', token);
  if (caller.status >= 500) throw new Error('auth unavailable');
  return caller.ok ? (await caller.json()).id || null : null;
}
