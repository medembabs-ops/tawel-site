# Tawel Style deployment

## Storefront and Bachs on Vercel

The storefront runs on the `tawel-site` Vercel project, configured in
`vercel.json`. Vercel serves the public pages from `dist`, and
`api/bachs/[action].js` runs the checkout code in `worker/index.js`.
The same code can still be deployed to Cloudflare with `wrangler.jsonc`.
`www.tawelstyle.com` is served by Vercel.

Prices are in Nigerian naira: the number in each product's price field is what
customers pay. Checkout charges naira through Bachs hosted checkout. Bachs limits
the size of a payment by method.
[Bachs limits](https://docs.bachs.io/guides/payments/deposit-limits)

### Release

For a new Supabase project, follow [the connection steps](connection-file.md)
instead of steps 1 and 2.

1. In the Tawel Supabase project, open **SQL Editor** and run
   [the checkout migration](supabase/migrations/20261209_paystack_checkout.sql).
   It is named after the earlier Paystack checkout and is still needed: Bachs
   orders keep their test or live mode in the same `paystack_mode` column. It
   also removes browser access to create orders.
2. In the same editor, run
   [the paid order stock migration](supabase/migrations/20261215_paid_order_stock.sql).
   Without it, the Worker cannot mark orders paid, and Bachs retries the webhook
   about five times before giving up.
3. In the same editor, run
   [the order shipping migration](supabase/migrations/20261222_order_shipping.sql).
   Without it, the admin works but has no **Mark as shipped** button.
4. In the same editor, run
   [the discount codes migration](supabase/migrations/20261222_discount_codes.sql).
   Without it, checkout works but no code can be created or used.
5. From the repository root, run `vercel deploy --prod` while signed in to the
   Vercel account that owns the project. Run `vercel deploy` for a preview, which
   only people with access to the Vercel project can open.

### Secrets and webhook

Bachs keeps its sandbox and live environments apart. Each has its own secret key,
webhook destination and signing secret, so do these steps once for each.

1. In the Bachs **Developer Portal → API keys**, create a secret key. It starts
   with `sk_sandbox_` or `sk_live_` and is shown once. It needs permission to
   read and write payments.
2. In **Developer Portal → Webhooks**, choose **Add destination** and enter
   `https://www.tawelstyle.com/api/bachs/webhook`. Keep the `www`, as Bachs does
   not follow redirects. Select the `collection.succeeded` event. Save it, then
   copy the signing secret from its detail page.
   [Bachs webhooks](https://docs.bachs.io/guides/webhooks/overview)
3. In Vercel, open **tawel-site → Settings → Environment Variables**. For the
   **Production** environment, add these, marked as **Sensitive**:
   - `BACHS_SECRET_KEY`, the secret key.
   - `BACHS_WEBHOOK_SECRET`, the signing secret, exactly as Bachs shows it.
   - `SUPABASE_SERVICE_ROLE_KEY`, the Supabase project’s secret key (`sb_secret_…`),
     or its `service_role` key in an older project.
4. Deploy again, as changes only apply to new deployments. Keep secret values out
   of GitHub and chat.
   [Vercel environment variables](https://vercel.com/docs/environment-variables)

The checkout gives Bachs the customer return addresses, so there is nothing to
set for those.

### Order emails

`worker/email.js` holds the emails customers get when an order is paid and when
it is marked shipped in the admin. They are sent through Resend from
`orders@tawelstyle.com`, so `tawelstyle.com` must be verified there. Add a
sending key to Vercel as `RESEND_API_KEY`. Without it, orders work and no email
is sent. To see both emails, run
`node scripts/send-test-emails.mjs you@example.com`.

**Campaigns** in the admin emails the guest list as a Resend Broadcast, from
`hello@tawelstyle.com`. This needs `RESEND_API_KEY` to be a **Full access** key.
Guests are copied to a Resend segment called "Tawel Style guest list" on each
send, and Resend handles unsubscribing. The free plan covers 1,000 contacts.

### Stock

A paid order lowers the stock of each piece in it, once per order. Pieces with
an empty stock field are untracked and stay that way. If a piece sells out
while a customer is paying, the order is still marked paid, stock stops at 0,
and the order shows **Oversold** in the admin with the pieces that are short.
Restock the piece or refund the customer in Bachs.

### Test and verify

Before opening the shop, use the sandbox key and sandbox signing secret in Vercel
and test on `www.tawelstyle.com`. Test orders are labelled `Test payment` in the
Tawel admin and excluded from analytics.

Pay with a Bachs sandbox card. Confirm the displayed naira amount, the return-page
confirmation, and a `PAID` test order in admin. Make a second test payment and
close the Bachs tab before returning to confirm that webhook delivery alone can
mark it paid. Test payments use the same products as the live shop and lower
their stock too. Give the test piece a stock number first, confirm that each paid
order lowers it once, then set the stock back.
[Bachs sandbox](https://docs.bachs.io/integrate/sandbox)

Then replace both Bachs values in Vercel with the live ones and deploy again.

Run the local integration tests with `npm test`.

---

# DEPLOY.md — Landing Pages Deployment System

## Architecture Overview

```
GitHub repo → Cloudflare Pages (auto-deploy on push)
Serving root: /pages/

pages/balance-logic/index.html  →  yoursite.pages.dev/balance-logic/
pages/new-client/index.html     →  yoursite.pages.dev/new-client/
pages/index.html                →  yoursite.pages.dev/
```

**Stack:** GitHub (source) + Cloudflare Pages (hosting, CDN, SSL — free tier supports unlimited sites and 500 deploys/month)

---

## PART 1 — First-Time Setup (Do Once)

### Step 1: Create the GitHub Repository

1. Go to [github.com/new](https://github.com/new)
2. Repository name: `landing-pages` (or similar)
3. Set to **Private**
4. Do NOT initialize with README, .gitignore, or license (repo already has these)
5. Click **Create repository**
6. Copy the repo URL — looks like: `https://github.com/YOUR_USERNAME/landing-pages.git`

### Step 2: Connect Local Repo to GitHub

Run these commands (replace URL with your actual repo URL):

```bash
git remote add origin https://github.com/YOUR_USERNAME/landing-pages.git
git branch -M main
git push -u origin main
```

If you have uncommitted files first commit them:

```bash
git add .gitignore pages/
git commit -m "Initial commit — Balance Logic landing page"
git push -u origin main
```

### Step 3: Connect to Cloudflare Pages

1. Log in to [dash.cloudflare.com](https://dash.cloudflare.com)
2. Go to **Workers & Pages** → **Create application** → **Pages** tab
3. Click **Connect to Git**
4. Authorize Cloudflare to access your GitHub account
5. Select the `landing-pages` repository
6. Click **Begin setup**

**Configure build settings — this is critical:**

| Setting | Value |
|---|---|
| Project name | `landing-pages` (or your preferred name) |
| Production branch | `main` |
| Framework preset | None |
| Build command | *(leave empty)* |
| Deploy command | *(leave empty — Cloudflare fills this automatically)* |
| Build output directory | *(leave empty)* |

> **Note:** The repo includes a `wrangler.jsonc` file that tells Cloudflare to serve the `pages/` directory as static assets. No build output directory config needed — `wrangler.jsonc` handles it.

7. Click **Save and Deploy**

Cloudflare will deploy and give you a URL like:
`https://landing-pages.workers.dev`

Your first page is now live at:
`https://landing-pages.workers.dev/balance-logic/`

### Step 4 (Optional): Add a Custom Domain

1. In Cloudflare Pages → your project → **Custom domains** tab
2. Click **Set up a custom domain**
3. Enter your domain, e.g. `pages.yourdomain.com` or `yourdomain.com`
4. Follow the DNS setup instructions (add a CNAME record)
5. SSL is provisioned automatically — no config needed

Once set up, pages are at:
`https://yourdomain.com/balance-logic/`

---

## PART 2 — Deploying a New Page (Every Time)

### Standard Workflow

1. **Create the page folder and file:**
   ```
   pages/
   └── client-name/
       ├── index.html    ← the landing page
       └── logo.png      ← client logo (if any)
   ```
   Folder name = the URL slug. Use lowercase kebab-case: `client-name`

2. **Stage and commit:**
   ```bash
   git add pages/client-name/
   git commit -m "Add [Client Name] landing page"
   git push
   ```

3. **Update the internal dashboard** — open `pages/index.html` and add an entry to the `PAGES` array:
   ```js
   { name: 'Client Name', slug: '/client-name/', date: 'YYYY-MM-DD' },
   ```
   Commit this change together with the new page (or in the same push).

4. **Cloudflare auto-deploys** — typically live within 60 seconds.

5. **Verify the dashboard** — after deployment, open the internal dashboard and confirm the new page appears in the list. If it's missing, you forgot step 3.

6. **Live URL:**
   `https://landing-pages-abc.pages.dev/client-name/`
   or with custom domain:
   `https://yourdomain.com/client-name/`

### Updating an Existing Page

1. Edit `pages/client-name/index.html`
2. Commit and push:
   ```bash
   git add pages/client-name/index.html
   git commit -m "Update [Client Name] — [brief description of change]"
   git push
   ```
3. Live within ~60 seconds.

---

## PART 3 — URL Reference

| Client / Page | Folder | Live URL |
|---|---|---|
| Balance Logic | `pages/balance-logic/` | `yourdomain.com/balance-logic/` |
| Logical.net | `pages/logical-net/` | `yourdomain.com/logical-net/` |
| Kauzer Capital Management | `pages/kauzer-capital/` | `yourdomain.com/kauzer-capital/` |
| *(next page)* | `pages/[slug]/` | `yourdomain.com/[slug]/` |

> Keep this table updated as pages are added.

---

## PART 4 — Naming Convention

| Item | Convention | Example |
|---|---|---|
| Folder name | lowercase kebab-case | `balance-logic` |
| Logo file | `logo.png` in the page folder | `pages/balance-logic/logo.png` |
| Commit message | `Add [Client] landing page` | `Add Balance Logic landing page` |
| Update commit | `Update [Client] — [what changed]` | `Update Balance Logic — new FAQ` |

---

## PART 5 — Cloudflare Pages Free Tier Limits

| Limit | Amount |
|---|---|
| Sites | Unlimited |
| Deploys per month | 500 |
| Requests per month | Unlimited |
| Bandwidth | Unlimited |
| Custom domains | Unlimited |
| SSL certificates | Automatic (free) |

500 deploys/month = ~16 pushes/day. More than enough.

---

## PART 6 — Troubleshooting

**Page not found after push:**
- Check Cloudflare Pages → Deployments tab to confirm the deploy succeeded
- Verify the folder name in `pages/` matches the URL slug exactly
- Make sure the file is named `index.html` (not `Index.html`)

**Build failed:**
- Build output directory must be `pages` (no leading slash)
- Build command must be empty — this is a static site, no build needed

**Old version still showing:**
- Cloudflare CDN caches aggressively. Hard refresh: `Ctrl + Shift + R`
- Or purge cache: Cloudflare Dashboard → Caching → Purge Everything

**Logo not loading:**
- Logo must be in the same folder as `index.html`
- Reference it as `src="logo.png"` (relative path, no leading slash)

---

## PART 7 — Quick Reference Card

```
NEW PAGE:
  1. Create pages/[slug]/index.html
  2. Add entry to PAGES array in pages/index.html (dashboard)
  3. git add pages/[slug]/ pages/index.html
  4. git commit -m "Add [Client] landing page"
  5. git push
  6. Verify new page shows in internal dashboard
  7. Live at: yourdomain.com/[slug]/

UPDATE PAGE:
  1. Edit pages/[slug]/index.html
  2. git add pages/[slug]/index.html
  3. git commit -m "Update [Client] — [what changed]"
  4. git push
  5. Live in ~60 seconds
```
