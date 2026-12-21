// Tawel Style — Supabase client.
// Fill these in from Supabase Dashboard → Project Settings → API.
// The anon key is safe to expose publicly — Row Level Security (see
// supabase/schema.sql) is what actually restricts writes to logged-in users.
const SUPABASE_URL = 'https://swncfkwtfhbiqxfgbaff.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_MrzpmZetFXsRgAwfCM0k8Q_K4b_EQkh';

const supabaseClient = (SUPABASE_URL.startsWith('http') && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;
