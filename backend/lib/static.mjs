// The admin's static files (admin.css, editor.js, logo, fonts), from lib/static-bundle.mjs.
import { createHash } from 'node:crypto'
import bundle from './static-bundle.mjs'

export const STATIC_TYPES = { '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.js': 'text/javascript; charset=utf-8' }

const cache = new Map()

// { body: Buffer, type } for a file name such as "admin.css" or "fonts/x.woff2", or null.
export function staticFile(name) {
  if (!Object.hasOwn(bundle, name)) return null
  if (!cache.has(name)) cache.set(name, Buffer.from(bundle[name], 'base64'))
  return { body: cache.get(name), type: STATIC_TYPES[name.slice(name.lastIndexOf('.'))] }
}

// A short hash of a file, used as ?v= so browsers fetch a changed file straight away.
export const staticVersion = (name) => createHash('sha256').update(staticFile(name)?.body ?? '').digest('hex').slice(0, 10)
