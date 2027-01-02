// Starts the admin on 127.0.0.1 (nginx in front handles HTTPS). Settings come from the environment;
// on the server they live in /etc/ioxet-admin/env, which only root can read. See BACKEND.md.
import http from 'node:http'
import { openDb } from './lib/db.mjs'
import { createApp, readConfig } from './lib/app.mjs'
import { sendMail } from './lib/mailer.mjs'

const config = readConfig()
const db = openDb(config.dbFile)
const app = createApp({ db, config, mail: sendMail })

// Clear out expired sign-ins once an hour.
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 60 * 60 * 1000).unref()

const server = http.createServer({ requestTimeout: 20000, headersTimeout: 10000 }, app)
server.listen(config.port, config.host, () => {
  console.log(`IOXET admin listening on http://${config.host}:${config.port}`)
  if (!config.smtp) console.log('Email notices are off: SMTP_HOST is not set. Messages are still saved.')
})

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    server.close(() => {
      db.close()
      process.exit(0)
    })
    setTimeout(() => process.exit(0), 5000).unref()
  })
}
