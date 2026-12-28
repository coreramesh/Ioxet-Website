# Hosting www.ioxet.com on Cloudflare

The site is static (`npm run build` → `dist/`). On Cloudflare it runs as a Worker with static assets:
`wrangler.jsonc` says what to serve and `cloudflare/worker.mjs` does what nginx on the Oracle VM did:

- `ioxet.com` → `https://www.ioxet.com` (301), `/new-preview/…` → `/…` (301)
- `/about` → `/about/` and unknown addresses get `404.html`
- the security headers and the one-year cache on fingerprinted files
- the contact form (`/api/contact`): the Worker checks it (same rules and spam traps as the old admin,
  `backend/lib/contact.mjs`), and emails it to hello@ioxet.com from website@notify.ioxet.com with the
  sender's address as Reply-To. Max 5 posts a minute per visitor. If the email can't be sent, people see
  `/contact/busy/`, which offers email. Nothing is stored and the Oracle VM isn't needed.

## One-time setup (Cloudflare dashboard)

1. Workers & Pages → Create → Import a repository → GitHub → `coreramesh/Ioxet-website`.
2. Project name `ioxet-website`. Build command `npm run build`. Deploy command `npx wrangler deploy`.
   Non-production branch deploy command `npx wrangler versions upload` (gives each branch a preview address).
3. Production branch: `main`. Save and deploy.
4. The site is then on `https://ioxet-website.<your-subdomain>.workers.dev` (marked noindex).
5. Going live: Worker → Settings → Domains & Routes → Add → Custom domain → `www.ioxet.com`, then again for `ioxet.com`.
   If Cloudflare says a DNS record already exists for the name, delete that A/CNAME record in DNS first.

## Contact form email (one-time, Cloudflare dashboard)

1. Compute > Email Service > Email Routing > Destination addresses > Add: `hello@ioxet.com`.
   Open the email Cloudflare sends to hello@ioxet.com and click Verify.
   (Adding a destination address doesn't change ioxet.com's MX records. Don't onboard ioxet.com itself
   to Email Routing: that would take over the mail for hello@ioxet.com.)
2. Compute > Email Service > Email Sending > Onboard Domain: choose the subdomain `notify.ioxet.com`.
   This only adds records under `cf-bounce.notify.ioxet.com` and `_dmarc.notify.ioxet.com`; ioxet.com's own mail records stay as they are.
3. Send a test from the contact page. Email Service > Email Sending > Activity log shows each send.

On the Workers Free plan Cloudflare only sends to verified destination addresses, which is all this form needs.

From then on every push to `main` (including content published from the admin) builds and deploys on Cloudflare.
The Oracle deploy in `.github/workflows/deploy.yml` still runs too; it only matters while nginx serves the site.
