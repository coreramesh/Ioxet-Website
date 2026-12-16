# IOXET admin: setup on the server

The admin runs at **admin.ioxet.com** and takes the **ioxet.com contact form**. It is one small Node
program with no outside packages, a SQLite database file, and its own copy of Node. It runs as its own
user on `127.0.0.1:8360`, behind nginx. It changes nothing for the other sites on the server, and the
old Django admin (api.ioxet.com) stays as it is.

Do these steps once, in order. Nothing here asks you to paste a password or key into a chat or into
this repository.

## What it does today (steps 1 to 3)

- **Sign-in:** user name, password and a 6-digit code from an authenticator app (Google
  Authenticator, Microsoft Authenticator, 1Password and the like). The first sign-in makes you pick
  your own password and set up the app.
- **Messages:** every contact form message, with new / handled / delete.
- **Users:** add people as Admin, Editor (messages and later content) or HR (careers, later). Reset a
  password or authenticator, turn someone off.
- **Sign-in log:** who signed in, failed sign-ins, and every change to users.
- **Email notice** for each new message, if you give it a mailbox to send from (optional).
- **Client pages** (step 2): stand-alone pages for a client or a pitch, served at
  `pages.ioxet.com/name/`. Each page is open to anyone with the link, or needs an access code.
  Codes can be one-time or reusable, end after a set number of days, and can be turned off; every
  use is logged. A button copies the published pages from the old site (api.ioxet.com) without
  changing anything there. Admins and Editors manage pages; only Admins copy the old ones.
- **Site content** (step 3): contact details, Amigaa and OneERP facts and prices, use cases and the
  team (with photos). Admins and Editors save drafts; an Admin's Publish commits them to the
  website repository (`content/site.json` and `src/img/team/`) in one commit on `main`, and the
  usual GitHub deploy rebuilds ioxet.com in about 2 minutes. If someone changed the content on
  GitHub meanwhile, Publish refuses rather than overwrite it.

Protections: 5 wrong tries lock an account for 15 minutes; sign-in is rate-limited per address;
sessions end after 60 minutes idle or 12 hours; every form is protected against cross-site
requests; the pages run no scripts at all. The contact form has a spam trap, a limit of 5 messages
an hour per address, and 300 a day in all.

## 1. DNS

Add an **A record** for `admin.ioxet.com` pointing to the server's public IP (the same address as
ioxet.com). Wait until `dig +short admin.ioxet.com` shows it.

## 2. User and folders

```bash
sudo useradd --system --home /nonexistent --shell /usr/sbin/nologin ioxet-admin
sudo mkdir -p /opt/ioxet-admin/app /etc/ioxet-admin
sudo chown deploy:deploy /opt/ioxet-admin/app
sudo chmod 700 /etc/ioxet-admin
```

The deploy user owns only the code folder. It can't read the settings or the database.

## 3. Node, just for the admin

The admin needs Node 22.13 or newer. This puts a separate copy in `/opt/ioxet-admin/node`, so the
Node that other sites use is not touched.

```bash
cd /tmp
case "$(uname -m)" in aarch64) A=arm64 ;; x86_64) A=x64 ;; *) echo "unknown CPU: $(uname -m)" ;; esac
curl -fsSLO https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt
F=$(grep "linux-$A.tar.xz" SHASUMS256.txt | awk '{print $2}')
curl -fsSLO "https://nodejs.org/dist/latest-v22.x/$F"
grep " $F\$" SHASUMS256.txt | sha256sum -c -      # must say OK
sudo mkdir -p /opt/ioxet-admin/node
sudo tar -xJf "$F" -C /opt/ioxet-admin/node --strip-components=1
/opt/ioxet-admin/node/bin/node -v                  # v22.x
rm -f "$F" SHASUMS256.txt
```

## 4. Get the code onto the server

Once `/opt/ioxet-admin/app` exists, every deploy from GitHub also copies the admin code there.
Run the deploy once: GitHub > Actions > "Deploy to Oracle server" > Run workflow (on `main`).
Check it arrived:

```bash
ls /opt/ioxet-admin/app        # server.mjs, lib, deploy, ...
```

## 5. Settings

```bash
sudo cp /opt/ioxet-admin/app/deploy/ioxet-admin.env.example /etc/ioxet-admin/env
sudo chmod 600 /etc/ioxet-admin/env
sudo nano /etc/ioxet-admin/env
```

The defaults are right for ioxet.com. For email notices, fill in `SMTP_HOST`, `SMTP_PORT`,
`SMTP_USER`, `SMTP_PASS` and `NOTIFY_FROM` for the mailbox that sends them. Leave `SMTP_HOST`
empty to skip notices for now; messages are still saved in the admin.

## 6. Start it

```bash
sudo cp /opt/ioxet-admin/app/deploy/ioxet-admin.service \
        /opt/ioxet-admin/app/deploy/ioxet-admin-restart.path \
        /opt/ioxet-admin/app/deploy/ioxet-admin-restart.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now ioxet-admin.service ioxet-admin-restart.path
curl -s http://127.0.0.1:8360/healthz           # ok
sudo journalctl -u ioxet-admin -n 20 --no-pager # any errors show here
```

`ioxet-admin-restart.path` restarts the admin after each deploy, so the deploy user needs no sudo.

## 7. admin.ioxet.com in nginx

```bash
sudo cp /opt/ioxet-admin/app/deploy/nginx-admin.ioxet.com.conf /etc/nginx/sites-available/admin.ioxet.com
sudo ln -s /etc/nginx/sites-available/admin.ioxet.com /etc/nginx/sites-enabled/admin.ioxet.com
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d admin.ioxet.com         # adds HTTPS and the http -> https redirect
```

## 8. The contact form on ioxet.com

The site's nginx snippet needs two changes so the form can post:
`form-action 'self'` in the Content-Security-Policy line, and the `location = /api/contact` block.
Both are in `deploy/nginx-ioxet-snippet.conf` in this repository. Copy that file's contents to
`/etc/nginx/snippets/ioxet-site.conf` (keep a backup first), then:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

If the admin is ever down, the form sends people to a page that offers the email address instead.

## 9. First admin user

```bash
cd /opt/ioxet-admin/app && sudo -u ioxet-admin /opt/ioxet-admin/node/bin/node \
  --disable-warning=ExperimentalWarning scripts/create-admin.mjs ramesh "Ramesh"
```

It prints a temporary password once. Sign in at https://admin.ioxet.com with it, choose your own
password, and type the setup key it shows into your authenticator app. Add everyone else from Users in the
admin.

## Step 2: client pages at pages.ioxet.com

Do this once the step 2 code is on the server (after "Publish", every deploy copies it there and
restarts the admin by itself).

**a. DNS.** Add an **A record** for `pages.ioxet.com` pointing to the same address as
admin.ioxet.com. Wait until `dig +short pages.ioxet.com` shows it.

**b. nginx for pages.ioxet.com.**

```bash
sudo cp /opt/ioxet-admin/app/deploy/nginx-pages.ioxet.com.conf /etc/nginx/sites-available/pages.ioxet.com
sudo ln -s /etc/nginx/sites-available/pages.ioxet.com /etc/nginx/sites-enabled/pages.ioxet.com
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d pages.ioxet.com         # adds HTTPS and the http -> https redirect
```

**c. Let the admin take whole pages.** Saving a page sends all of its HTML, so admin.ioxet.com
needs a larger upload limit than the 64k it started with:

```bash
sudo cp /etc/nginx/sites-available/admin.ioxet.com ~/admin.ioxet.com.backup
sudo sed -i 's/client_max_body_size 64k;/client_max_body_size 12m;/' /etc/nginx/sites-available/admin.ioxet.com
sudo nginx -t && sudo systemctl reload nginx
```

**d. Copy the old pages.** Sign in at admin.ioxet.com > Client pages > "Copy the old pages". It
reads the list from api.ioxet.com and copies each published page; api.ioxet.com and its links stay
as they are. Pictures and files those pages use keep loading from api.ioxet.com.

The settings `PAGES_ORIGIN` and `OLD_PAGES_BASE` in `/etc/ioxet-admin/env` default to
`https://pages.ioxet.com` and `https://api.ioxet.com`, so they need no change.

**Good to know:** pages are written by your team, so they may run their own scripts. They are
served from pages.ioxet.com, a different address from the admin, so a page's script can never reach
an admin's sign-in. All pages share that one address, so give it only pages you trust.

## Step 3: site content

Publishing needs a GitHub key that can update the website repository. You make it on GitHub and
put it only in the server's settings file; it is never typed into the admin or a chat.

**a. Make the key.** On GitHub: your picture > Settings > Developer settings > Personal access
tokens > Fine-grained tokens > Generate new token.

- Token name: `ioxet-admin site content`
- Expiration: 1 year (put a reminder in your calendar to renew it)
- Repository access: Only select repositories > `Ioxet-Website`
- Permissions > Repository permissions: **Contents: Read and write**, **Actions: Read-only**
  (Metadata: Read-only is added by itself). Nothing else.

Generate it and copy it.

**b. Give it to the admin.**

```bash
sudo nano /etc/ioxet-admin/env
```

Add this line at the end, pasting the key after the `=`, then save (Ctrl+O, Enter, Ctrl+X):

```
GITHUB_TOKEN=
```

```bash
sudo systemctl restart ioxet-admin
```

**c. Start.** Sign in at admin.ioxet.com > Site content > "Load the live content".

If the key ever leaks, delete it on GitHub (same page as in a.) and make a new one. The key can
only change this one repository.

## Backups

Everything is in one file, `/var/lib/ioxet-admin/admin.db`. A safe copy while it runs:

```bash
sudo -u ioxet-admin /opt/ioxet-admin/node/bin/node --disable-warning=ExperimentalWarning \
  -e "new (require('node:sqlite').DatabaseSync)('/var/lib/ioxet-admin/admin.db').exec(\"VACUUM INTO '/var/lib/ioxet-admin/backup.db'\")"
```

## Running it on your own computer

```bash
cd backend
npm test                                    # 12 tests, no install needed
COOKIE_SECURE=0 ADMIN_ORIGIN=http://localhost:8360 DB_FILE=./dev.db npm start
node --disable-warning=ExperimentalWarning scripts/create-admin.mjs you "Your name"   # with DB_FILE=./dev.db
```
