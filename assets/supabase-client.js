// Tawel Style — Supabase client.
// The project's address and key are in supabase-config.js, loaded before this.

const supabaseClient = (SUPABASE_URL.startsWith('http') && window.supabase)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;
