// The small part of node:sqlite's API that the admin uses (prepare().get/all/run, exec), on top of a
// SQLite-backed Durable Object's storage. Both are synchronous, so backend/lib runs unchanged.
import { MIGRATIONS } from '../backend/lib/schema.mjs'

const bindValue = (v) => {
  if (v === undefined) return null
  if (typeof v === 'boolean') return v ? 1 : 0
  if (ArrayBuffer.isView(v)) return v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)
  return v
}

// node:sqlite gives BLOBs as Uint8Array; Durable Objects give ArrayBuffer.
const rowOut = (r) => {
  for (const k of Object.keys(r)) if (r[k] instanceof ArrayBuffer) r[k] = Buffer.from(r[k])
  return r
}

export function openDoDb(storage) {
  const sql = storage.sql
  const exec = (q, args) => sql.exec(q, ...args.map(bindValue))
  const db = {
    prepare(q) {
      return {
        all: (...args) => exec(q, args).toArray().map(rowOut),
        get: (...args) => {
          for (const r of exec(q, args)) return rowOut(r)
          return undefined
        },
        run: (...args) => {
          const cursor = exec(q, args)
          for (const _ of cursor); // finish the statement
          const m = sql.exec('SELECT changes() AS changes, last_insert_rowid() AS id').one()
          return { changes: m.changes, lastInsertRowid: m.id }
        },
      }
    },
    exec(q) {
      for (const _ of sql.exec(q));
    },
    close() {},
  }

  try {
    sql.exec('PRAGMA foreign_keys = ON')
  } catch {
    // Durable Objects may not allow changing this; they enforce foreign keys already.
  }
  // PRAGMA user_version isn't available here, so the schema version lives in the key-value store.
  const have = Number(storage.kv.get('schema_version') ?? 0)
  for (let i = have; i < MIGRATIONS.length; i++) {
    storage.transactionSync(() => {
      sql.exec(MIGRATIONS[i])
      storage.kv.put('schema_version', i + 1)
    })
  }
  return db
}
