// Creates the first admin user. Run once on the server, after the service has started once:
//   cd /opt/ioxet-admin/app && sudo -u ioxet-admin /opt/ioxet-admin/node/bin/node \
//     --disable-warning=ExperimentalWarning scripts/create-admin.mjs <username> "<Full name>"
// It uses the default database file, /var/lib/ioxet-admin/admin.db (DB_FILE changes it).
// It prints a temporary password. Sign in with it at admin.ioxet.com, then choose your own password
// and set up an authenticator app. Nothing is sent anywhere.
import { openDb } from '../lib/db.mjs'
import { readConfig } from '../lib/app.mjs'
import { hashPassword, tempPassword } from '../lib/passwords.mjs'

const [username, ...nameParts] = process.argv.slice(2)
const name = nameParts.join(' ').trim()
if (!username || !/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username) || !name) {
  console.error('Usage: node scripts/create-admin.mjs <username> "<Full name>"')
  console.error('User name: 3 to 40 lower-case letters, numbers, dots or dashes.')
  process.exit(1)
}

const db = openDb(readConfig().dbFile)
if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
  console.error(`A user called ${username} already exists. Another admin can reset their password in the admin.`)
  process.exit(1)
}
const temp = tempPassword()
db.prepare('INSERT INTO users (username, name, role, pw_hash, must_change_pw, created_at) VALUES (?, ?, ?, ?, 1, ?)')
  .run(username, name, 'admin', await hashPassword(temp), Date.now())
db.prepare("INSERT INTO audit (at, username, action, detail) VALUES (?, ?, 'user-added', 'first admin, from the server')")
  .run(Date.now(), username)
db.close()

console.log(`Admin ${username} created.`)
console.log(`Temporary password (shown once): ${temp}`)
console.log('Sign in at https://admin.ioxet.com, then choose your own password and set up an authenticator app.')
