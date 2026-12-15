# Deploying www.ioxet.com

Every push to `main` builds the site (`npm run build` → `dist/`) and copies `dist/` to the Oracle VM over SSH with rsync.
The workflow is `.github/workflows/deploy.yml`. It can also be started by hand: GitHub → Actions → "Deploy to Oracle server" → Run workflow.

It does nothing until the four repository secrets below exist; until then the run stops with a "Deploy secrets missing" message.

## One-time server setup (Ubuntu VM)

1. See which web server runs and where the live site sits now:

   ```bash
   systemctl is-active nginx apache2
   sudo grep -R "root\|DocumentRoot" /etc/nginx/sites-enabled/ /etc/apache2/sites-enabled/ 2>/dev/null
   ```

2. Make a deploy user, a site folder, and install rsync:

   ```bash
   sudo apt update && sudo apt install -y rsync
   sudo adduser --disabled-password --gecos "" deploy
   sudo mkdir -p /var/www/ioxet.com
   sudo chown -R deploy:deploy /var/www/ioxet.com
   ```

3. Make a key that only GitHub uses, and let it log in as `deploy`:

   ```bash
   sudo -u deploy mkdir -p /home/deploy/.ssh
   sudo -u deploy ssh-keygen -t ed25519 -N "" -C "github-actions-ioxet" -f /home/deploy/.ssh/github_deploy
   sudo -u deploy sh -c 'cat /home/deploy/.ssh/github_deploy.pub >> /home/deploy/.ssh/authorized_keys'
   sudo chmod 700 /home/deploy/.ssh && sudo chmod 600 /home/deploy/.ssh/authorized_keys
   sudo cat /home/deploy/.ssh/github_deploy      # copy this whole block into the SSH_PRIVATE_KEY secret
   sudo rm /home/deploy/.ssh/github_deploy       # then delete the private key from the server
   ```

4. Add the secrets in GitHub → this repo → Settings → Secrets and variables → Actions → New repository secret:

   | Secret | Value |
   |---|---|
   | `SSH_PRIVATE_KEY` | the private key printed in step 3 (all lines, BEGIN to END) |
   | `SSH_HOST` | the VM's public IP address |
   | `SSH_USER` | `deploy` |
   | `DEPLOY_PATH` | `/var/www/ioxet.com` |

   Optional: `SSH_PORT` if SSH is not on 22, and `SSH_KNOWN_HOSTS` (output of `ssh-keyscan <ip>`) to pin the server's host key.

5. Run the workflow once by hand (Actions → Run workflow). It fills `/var/www/ioxet.com`; the live site is unchanged until step 6.

6. Point nginx at the new folder. The lines to use, including the security headers, are in `deploy/nginx-ioxet.conf`. Back up the current server block first, keep its `listen`, `server_name` and SSL lines and any extra `location` blocks you still need (such as /shikhar-preview), then:

   ```bash
   sudo nginx -t && sudo systemctl reload nginx
   ```

## Building locally

```bash
npm run build:preview   # dist-preview/, shows missing facts as highlighted placeholders
npm run build           # dist/, stops if a required fact in src/facts.mjs is still empty
```

The production build stopping on a missing fact is deliberate: nothing marked as a placeholder can go live.
