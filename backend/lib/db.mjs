// SQLite through Node's built-in node:sqlite. One file, opened once per process.
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'

// Each entry runs once, in order; the number reached is kept in PRAGMA user_version.
const MIGRATIONS = [
  `CREATE TABLE users (
     id INTEGER PRIMARY KEY,
     username TEXT NOT NULL UNIQUE COLLATE NOCASE,
     name TEXT NOT NULL DEFAULT '',
     email TEXT NOT NULL DEFAULT '',
     role TEXT NOT NULL CHECK (role IN ('admin', 'editor', 'hr')),
     pw_hash TEXT NOT NULL,
     must_change_pw INTEGER NOT NULL DEFAULT 1,
     totp_secret TEXT,
     totp_enabled INTEGER NOT NULL DEFAULT 0,
     totp_last_step INTEGER NOT NULL DEFAULT -1,
     disabled INTEGER NOT NULL DEFAULT 0,
     failed_count INTEGER NOT NULL DEFAULT 0,
     locked_until INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     last_login_at INTEGER
   );
   CREATE TABLE sessions (
     id_hash TEXT PRIMARY KEY,
     user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     stage TEXT NOT NULL CHECK (stage IN ('code', 'full')),
     csrf TEXT NOT NULL,
     created_at INTEGER NOT NULL,
     last_seen INTEGER NOT NULL,
     expires_at INTEGER NOT NULL,
     ip TEXT NOT NULL DEFAULT '',
     agent TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX sessions_user ON sessions(user_id);
   CREATE TABLE messages (
     id INTEGER PRIMARY KEY,
     created_at INTEGER NOT NULL,
     name TEXT NOT NULL,
     email TEXT NOT NULL,
     company TEXT NOT NULL DEFAULT '',
     phone TEXT NOT NULL DEFAULT '',
     topic TEXT NOT NULL DEFAULT '',
     reply_by TEXT NOT NULL DEFAULT '',
     body TEXT NOT NULL,
     ip TEXT NOT NULL DEFAULT '',
     agent TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'handled')),
     handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
     handled_at INTEGER,
     notified INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX messages_status ON messages(status, created_at);
   CREATE TABLE audit (
     id INTEGER PRIMARY KEY,
     at INTEGER NOT NULL,
     user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     username TEXT NOT NULL DEFAULT '',
     action TEXT NOT NULL,
     detail TEXT NOT NULL DEFAULT '',
     ip TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX audit_at ON audit(at);`,
]

export function openDb(file) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;')
  const { user_version: v } = db.prepare('PRAGMA user_version').get()
  for (let i = v; i < MIGRATIONS.length; i++) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[i])
      db.exec(`PRAGMA user_version = ${i + 1}`)
      db.exec('COMMIT')
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  return db
}

export function audit(db, { user, action, detail = '', ip = '' }) {
  db.prepare('INSERT INTO audit (at, user_id, username, action, detail, ip) VALUES (?, ?, ?, ?, ?, ?)')
    .run(Date.now(), user?.id ?? null, user?.username ?? '', action, String(detail).slice(0, 500), ip)
}
