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

# The admin on Cloudflare (admin.ioxet.com, pages.ioxet.com)

A second Worker, `ioxet-admin` (`wrangler.admin.jsonc`, `cloudflare/admin-worker.mjs`), runs the same
admin code as `backend/` (which still runs on Node). Its SQLite database lives in one Durable Object
(`AdminApp`), through `cloudflare/admin-sqlite.mjs`; `cloudflare/node-adapter.mjs` turns fetch
requests into the Node-style requests the admin expects. It also:

- sends the contact notice to hello@ioxet.com with Cloudflare Email Service (from website@notify.ioxet.com);
- takes the ioxet.com contact form through its `SiteContact` entrypoint (service binding `ADMIN`);
- on its workers.dev address, shows the admin (for trying it before admin.ioxet.com points to it);
- has `/setup`, which works only while there are no users and the `SETUP_CODE` secret is set, to
  make the first admin (it shows a temporary password once).

Passwords: new hashes use scrypt N=`PW_SCRYPT_N` (8192), so a sign-in stays near the Workers Free
CPU limit (10 ms). On Workers Paid, set it back to 32768.

## One-time setup (Cloudflare dashboard)

1. Workers & Pages > Create > Import a repository > `coreramesh/Ioxet-website`. Project name
   `ioxet-admin`. Build command: leave empty. Deploy command: `npx wrangler deploy --config wrangler.admin.jsonc`.
   Production branch: the branch being tried, then `main` once merged.
2. ioxet-admin > Settings > Variables and Secrets > Add: type Secret, name `SETUP_CODE`, a long random
   value you keep. Later, `GITHUB_TOKEN` (fine-grained, Contents read/write on this repository) to publish site content.
3. Open `https://ioxet-admin.<subdomain>.workers.dev/setup`, enter the setup code, make the first admin,
   sign in, set a password and an authenticator. Then delete `SETUP_CODE`.
4. Going live: ioxet-admin > Settings > Domains & Routes > Add > Custom domain `admin.ioxet.com`, then
   `pages.ioxet.com`. (If a custom domain won't add, use a Route `admin.ioxet.com/*` and a proxied
   `AAAA admin 100::` DNS record, and the same for pages.)
5. Merge the branch into `main` so the ioxet.com Worker sends the contact form to the admin.
   The `ADMIN` service binding needs `ioxet-admin` deployed first, or the ioxet.com deploy fails.
