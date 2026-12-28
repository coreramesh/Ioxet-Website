# Hosting www.ioxet.com on Cloudflare

The site is static (`npm run build` → `dist/`). On Cloudflare it runs as a Worker with static assets:
`wrangler.jsonc` says what to serve and `cloudflare/worker.mjs` does what nginx on the Oracle VM did:

- `ioxet.com` → `https://www.ioxet.com` (301), `/new-preview/…` → `/…` (301)
- `/about` → `/about/` and unknown addresses get `404.html`
- the security headers and the one-year cache on fingerprinted files
- `/api/contact` is passed to the admin at `https://admin.ioxet.com/api/contact`.
  If the admin can't be reached (the VM is down), people are sent to `/contact/busy/`, which offers email.

## One-time setup (Cloudflare dashboard)

1. Workers & Pages → Create → Import a repository → GitHub → `coreramesh/Ioxet-website`.
2. Project name `ioxet-website`. Build command `npm run build`. Deploy command `npx wrangler deploy`.
   Non-production branch deploy command `npx wrangler versions upload` (gives each branch a preview address).
3. Production branch: `main`. Save and deploy.
4. The site is then on `https://ioxet-website.<your-subdomain>.workers.dev` (marked noindex).
5. Going live: Worker → Settings → Domains & Routes → Add → Custom domain → `www.ioxet.com`, then again for `ioxet.com`.
   If Cloudflare says a DNS record already exists for the name, delete that A/CNAME record in DNS first.

From then on every push to `main` (including content published from the admin) builds and deploys on Cloudflare.
The Oracle deploy in `.github/workflows/deploy.yml` still runs too; it only matters while nginx serves the site.
