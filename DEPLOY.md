# Tawel Style deployment

## Storefront and Paystack on Vercel

The storefront runs on the `tawel-site` Vercel project, configured in
`vercel.json`. Vercel serves the public pages from `dist`, and
`api/paystack/[action].js` runs the checkout code in `worker/index.js`.
The same code can still be deployed to Cloudflare with `wrangler.jsonc`.
`tawelstyle.com` stays on Cloudflare until the domain is moved, as described below.

Checkout uses the USD prices in the product catalogue. Confirm that Paystack
has enabled USD payments for the business before going live.
[Paystack USD requirements](https://support.paystack.com/en/articles/2130690)

### Release

1. Check for any outstanding payments created by the old checkout and reconcile
   them in Paystack before switching versions. The new Worker accepts payments
   created by its own checkout.
2. In the Tawel Supabase project, open **SQL Editor** and run
   [the Paystack checkout migration](supabase/migrations/20261209_paystack_checkout.sql).
   Run the migration immediately before deploying the updated Worker, as it
   removes browser access to create orders.
3. In the same editor, run
   [the paid order stock migration](supabase/migrations/20261215_paid_order_stock.sql).
   It must be in place before the updated Worker is deployed. Without it, the
   Worker cannot mark orders paid, and Paystack keeps retrying the webhook.
4. From the repository root, run `vercel deploy --prod` while signed in to the
   Vercel account that owns the project. Run `vercel deploy` for a preview, which
   only people with access to the Vercel project can open.

### Move tawelstyle.com to Vercel

1. Finish the release, secrets and test steps on `tawel-site.vercel.app` first.
2. In Vercel, open **tawel-site → Settings → Domains** and add `tawelstyle.com`
   and `www.tawelstyle.com`. Note the DNS records Vercel asks for.
3. In Cloudflare, remove both domains from the `tawel-site` Worker under
   **Settings → Domains & Routes**. Then add Vercel's records under **DNS**, set
   to **DNS only**.
4. When Vercel shows both domains as valid, check the site and make one payment.
   To go back, remove the records and add the domains to the Worker again.

### Secrets and webhook

1. In Paystack, select the right business and open **Developers → API
   configuration** (called **Settings → API Keys & Webhooks** on the old
   dashboard). Copy the **Secret Key** for the mode you are setting up.
   [Paystack API keys](https://paystack.com/docs/developer-tools/api-keys/)
2. In Vercel, open **tawel-site → Settings → Environment Variables**. For the
   **Production** environment, add `PAYSTACK_SECRET_KEY` and
   `SUPABASE_SERVICE_ROLE_KEY`, the existing Supabase project’s `service_role`
   key. Mark both as **Sensitive**, then deploy again, as changes only apply to new
   deployments. Keep secret values out of GitHub and chat.
   [Vercel environment variables](https://vercel.com/docs/environment-variables)
3. In the same Paystack mode, set the **Webhook URL** to
   `https://www.tawelstyle.com/api/paystack/webhook` for live checkout. Keep the
   `www`, as the address without it redirects. Use
   `https://tawel-site.vercel.app/api/paystack/webhook` for testing. Preview
   addresses need a Vercel login, so Paystack cannot reach them.
   The checkout supplies the customer return URL automatically.
4. If you generate a webhook signing secret in Paystack, add its `whsec_`
   value as `PAYSTACK_WEBHOOK_SECRET` in Vercel for the matching
   mode. The Worker uses signed events from the API secret until you configure
   the dedicated webhook secret. [Paystack webhooks](https://paystack.com/docs/payments/webhooks/)

### Stock

A paid order lowers the stock of each piece in it, once per order. Pieces with
an empty stock field are untracked and stay that way. If a piece sells out
while a customer is paying, the order is still marked paid, stock stops at 0,
and the order shows **Oversold** in the admin with the pieces that are short.
Restock the piece or refund the customer in Paystack.

### Test and verify

Before moving the domain, use the `sk_test_` key in Vercel with the test webhook
URL above, and test on `tawel-site.vercel.app`. Test orders are labelled
`Paystack test` in the Tawel admin and excluded from analytics.

Use Paystack's test payment details at checkout. Confirm the displayed USD amount,
the return-page confirmation, and a `PAID` test order in admin. Make a second
test payment and close the Paystack tab before returning to confirm that webhook
delivery alone can mark it paid. Test payments use the same products as the live
shop and lower their stock too. Give the test piece a stock number first, confirm
that each paid order lowers it once, then set the stock back. Verify successful
webhook delivery in Paystack.
Then change the Vercel key to `sk_live_`, deploy again, and save the live webhook URL.
[Paystack test payments](https://paystack.com/docs/payments/test-payments/)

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
