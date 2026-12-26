// Visitor numbers for the admin, read from Vercel Web Analytics. Needs a
// Vercel token limited to this project (VERCEL_ANALYTICS_TOKEN). Vercel counts
// a person once a day, in UTC, and the free plan keeps about a month.
import { json, signedInUser } from '../../worker/admin-auth.js';

const PROJECT = 'prj_4mOQ2pHUIaxQuub6DbjEslqC5cr6';
const TEAM = 'team_2WmzJ2BOHKbr7goTAnfhKLdt';
const DAYS = 30;
const DAY = 864e5;

async function visits(by, limit) {
  const today = Math.floor(Date.now() / DAY) * DAY;
  const query = new URLSearchParams({ projectId: PROJECT, teamId: TEAM, by, since: today - (DAYS - 1) * DAY, until: Date.now(), limit });
  const response = await fetch('https://api.vercel.com/v1/query/web-analytics/visits/aggregate?' + query, {
    signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + process.env.VERCEL_ANALYTICS_TOKEN },
  });
  if (!response.ok) throw Object.assign(new Error(`vercel ${by} ${response.status}`), { status: response.status });
  const { data } = await response.json();
  if (by !== 'day') return data.map((row) => ({ name: String(row[by] ?? ''), visitors: row.visitors, views: row.pageviews }));

  const counted = new Map(data.map((row) => [new Date(row.timestamp).toISOString().slice(0, 10), row]));
  return Array.from({ length: DAYS }, (_, i) => {
    const date = new Date(today - (DAYS - 1 - i) * DAY).toISOString().slice(0, 10);
    return { date, visitors: counted.get(date)?.visitors || 0, views: counted.get(date)?.pageviews || 0 };
  });
}

export default {
  async fetch(request) {
    try {
      if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.VERCEL_ANALYTICS_TOKEN) return json({ error: 'Visitor numbers are not connected yet.' }, 503);
      if (!await signedInUser(request)) return json({ error: 'Log in again first.' }, 401);
      const [days, pages, sources, countries, devices] = await Promise.all([
        visits('day', 100), visits('requestPath', 10), visits('referrerHostname', 8), visits('country', 8), visits('deviceType', 5),
      ]);
      return json({ days, pages, sources, countries, devices });
    } catch (error) {
      console.error('Visitor numbers failed', error.message);
      if ([401, 403].includes(error.status)) return json({ error: 'The Vercel key has expired or was removed. Add a new one to see visitor numbers.' }, 503);
      return json({ error: 'Could not load visitor numbers. Please try again.' }, 503);
    }
  },
};
