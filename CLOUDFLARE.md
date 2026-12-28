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
5. Live since Dec 28, 2026: `ioxet.com` is a Custom domain on the Worker (it redirects to www), and
   `www.ioxet.com/*` is a Route to the Worker (the www custom domain wouldn't add).

## Contact form email (one-time, Cloudflare dashboard)

Mail for ioxet.com stays on Zoho (its MX records). Never onboard or enable ioxet.com in Email Routing:
that would replace the Zoho MX records.

1. Compute > Email Service > Email Sending > Onboard Domain: the subdomain `notify.ioxet.com`
   (done Dec 28, 2026). Its records are all under notify.ioxet.com (cf-bounce MX/SPF, DKIM, _dmarc).
2. Email Routing > Destination Addresses (account-wide list, no domain onboarding): `hello@ioxet.com`,
   verified from the email Cloudflare sent to it (done Dec 28, 2026).
3. Send a test from the contact page. Email Service > Email Sending > Activity log shows each send.

On the Workers Free plan Cloudflare only sends to verified destination addresses, which is all this form needs.

From then on every push to `main` (including content published from the admin) builds and deploys on Cloudflare.
The Oracle deploy in `.github/workflows/deploy.yml` still runs too; it only matters while nginx serves the site.
