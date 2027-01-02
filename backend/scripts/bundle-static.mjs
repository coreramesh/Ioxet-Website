// Writes lib/static-bundle.mjs: the admin's own static files (backend/static) as base64, so the
// admin can serve them where there is no file system (the Cloudflare Worker). The Node server uses
// the same bundle. Run after changing anything in backend/static:
//   node backend/scripts/bundle-static.mjs
// test/static.test.mjs fails while the bundle is out of date.
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = new URL('../static/', import.meta.url).pathname
const out = new URL('../lib/static-bundle.mjs', import.meta.url).pathname

export function buildBundle() {
  const files = {}
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) walk(full)
      else if (/\.(css|svg|woff2|js)$/.test(name)) files[relative(root, full)] = readFileSync(full).toString('base64')
    }
  }
  walk(root)
  const lines = Object.entries(files).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
  return `// Made by scripts/bundle-static.mjs from backend/static. Don't edit by hand.\nexport default {\n${lines.join('\n')}\n}\n`
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file://').href) {
  writeFileSync(out, buildBundle())
  console.log(`Wrote ${relative(process.cwd(), out)}`)
}
