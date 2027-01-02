import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildBundle } from '../scripts/bundle-static.mjs'

test('lib/static-bundle.mjs matches backend/static (run: node backend/scripts/bundle-static.mjs)', () => {
  assert.equal(readFileSync(new URL('../lib/static-bundle.mjs', import.meta.url), 'utf8'), buildBundle())
})
