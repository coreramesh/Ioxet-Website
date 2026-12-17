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

  // 2: client pages, their access codes, and a log of each time a code is used.
  `CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE pages (
     id INTEGER PRIMARY KEY,
     slug TEXT NOT NULL UNIQUE COLLATE NOCASE,
     title TEXT NOT NULL,
     html TEXT NOT NULL DEFAULT '',
     css TEXT NOT NULL DEFAULT '',
     js TEXT NOT NULL DEFAULT '',
     published INTEGER NOT NULL DEFAULT 0,
     needs_code INTEGER NOT NULL DEFAULT 0,
     source TEXT NOT NULL DEFAULT '',
     views INTEGER NOT NULL DEFAULT 0,
     last_viewed_at INTEGER,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
   );
   CREATE TABLE page_codes (
     id INTEGER PRIMARY KEY,
     page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
     code_hash TEXT NOT NULL UNIQUE,
     ends_with TEXT NOT NULL DEFAULT '',
     label TEXT NOT NULL DEFAULT '',
     max_uses INTEGER,
     uses INTEGER NOT NULL DEFAULT 0,
     expires_at INTEGER,
     revoked INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
   );
   CREATE INDEX page_codes_page ON page_codes(page_id);
   CREATE TABLE page_code_uses (
     id INTEGER PRIMARY KEY,
     code_id INTEGER NOT NULL REFERENCES page_codes(id) ON DELETE CASCADE,
     at INTEGER NOT NULL,
     ip TEXT NOT NULL DEFAULT '',
     agent TEXT NOT NULL DEFAULT ''
   );
   CREATE INDEX page_code_uses_code ON page_code_uses(code_id, at);`,

  // 3: site content. One draft of content/site.json, the live version it was made from,
  // team photos waiting to be published, and a record of each Publish.
  `CREATE TABLE content_state (
     id INTEGER PRIMARY KEY CHECK (id = 1),
     base TEXT NOT NULL,
     base_sha TEXT NOT NULL,
     repo_photos TEXT NOT NULL DEFAULT '[]',
     draft TEXT NOT NULL,
     loaded_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
   );
   CREATE TABLE content_photos (
     name TEXT PRIMARY KEY,
     type TEXT NOT NULL,
     data BLOB NOT NULL,
     created_at INTEGER NOT NULL,
     created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
   );
   CREATE TABLE content_publishes (
     id INTEGER PRIMARY KEY,
     at INTEGER NOT NULL,
     user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     username TEXT NOT NULL DEFAULT '',
     commit_sha TEXT NOT NULL,
     summary TEXT NOT NULL DEFAULT ''
   );`,

  // 4: posts (posts.mjs). The draft of each post, the version that is live (null until it is
  // published), and the pictures uploaded to it.
  `CREATE TABLE posts (
     id INTEGER PRIMARY KEY,
     slug TEXT NOT NULL UNIQUE,
     category TEXT NOT NULL,
     title TEXT NOT NULL,
     summary TEXT NOT NULL DEFAULT '',
     body TEXT NOT NULL DEFAULT '[]',
     cover TEXT,
     cover_alt TEXT NOT NULL DEFAULT '',
     related TEXT NOT NULL DEFAULT '',
     seo_title TEXT NOT NULL DEFAULT '',
     seo_description TEXT NOT NULL DEFAULT '',
     author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
     author_name TEXT NOT NULL DEFAULT '',
     status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review')),
     live TEXT,
     published_at INTEGER,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL
   );
   CREATE INDEX posts_updated ON posts(updated_at);
   CREATE TABLE post_images (
     name TEXT PRIMARY KEY,
     post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
     type TEXT NOT NULL,
     data BLOB NOT NULL,
     width INTEGER,
     height INTEGER,
     in_repo INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
   );
   CREATE INDEX post_images_post ON post_images(post_id);`,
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
