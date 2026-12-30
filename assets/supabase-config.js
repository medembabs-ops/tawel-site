// Tawel Style — which Supabase project the site uses.
// Fill these in from Supabase Dashboard → Project Settings → API.
// The anon key is safe to expose publicly — Row Level Security (see
// supabase/schema.sql) is what actually restricts writes to logged-in users.
const SUPABASE_URL = 'https://swncfkwtfhbiqxfgbaff.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_MrzpmZetFXsRgAwfCM0k8Q_K4b_EQkh';

// Shop pages ask for the products and site copy here, in <head>, so they are
// on their way before the rest of the page has loaded. loadProducts() and
// loadSiteContent() pick these up. The key goes in the address because a
// header would make the browser send an extra request first.
const EARLY = {};
if (document.currentScript.hasAttribute('data-early')) {
  const get = (path) => fetch(`${SUPABASE_URL}/rest/v1/${path}&apikey=${SUPABASE_ANON_KEY}`)
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);
  EARLY.products = get('products?select=*&order=created_at.asc');
  EARLY.content = get('site_content?select=key,value');
}
