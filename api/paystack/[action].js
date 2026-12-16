// Runs the checkout Worker as a Vercel Function. Vercel serves the static pages.
import worker from '../../worker/index.js';

const ASSETS = { fetch: () => new Response('Not found', { status: 404 }) };

export default {
  fetch: request => worker.fetch(request, { ...process.env, ASSETS }),
};
