# Connecting Tawel Style to Supabase

The site's code is already built to load products and site copy from Supabase (see `supabase/schema.sql`, `assets/supabase-client.js`, `assets/products.js`, `assets/site-content.js`, and `admin.html`). Nothing will show live data until the steps below are done — until then, pages just show empty/default content.

## Steps

1. **Create a Supabase project** at [supabase.com](https://supabase.com).

2. **Run the setup file** — open the project's SQL Editor and run the contents of `supabase/schema.sql`. It creates the tables, access rules and photo storage, and fills in the products and site content. A new project does not need the files in `supabase/migrations/`.

3. **Turn off public sign-ups** — Authentication → Sign In / Providers → switch off "Allow new users to sign up". Do not skip this: the access rules treat every signed-in user as the owner, who can change the shop and read orders and the guest list.

4. **Create the owner's login** — Authentication → Users → Add user → enter the owner's email and a password. Further logins can be created in the admin under Admin logins.

5. **Point the site at the project** — put the Project URL and the publishable key (safe to expose) in `assets/supabase-client.js`, the same URL in `worker/index.js` and `api/admin/logins.js`, and in the `preconnect` lines of the HTML pages. Put the secret key only in Vercel, as `SUPABASE_SERVICE_ROLE_KEY`.

6. **Push and redeploy.** From then on, edits made by the owner in `/admin.html` go live immediately — no rebuild or redeploy needed, since pages fetch content from Supabase at load time.
