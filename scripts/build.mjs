// Static site build for www.ioxet.com. No runtime dependencies. Two small self-hosted scripts: the
// savings calculator (src/roi.js) on its one page, and the page motion (src/motion.js) on every page.
// Every page reads in full without either.
//   npm run build            production build into dist/ (fails if a required fact is missing)
//   npm run build:preview    preview build into dist-preview/ (relative links, gaps shown as marked placeholders)
import { mkdir, rm, writeFile, copyFile, readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { facts as F } from '../src/facts.mjs'
import { pages, footerLegal, menus } from '../src/pages.mjs'
import { footerContact } from '../src/contact-parts.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const PREVIEW = process.env.PREVIEW === '1'
// Where the site sits on the server: '/' for the live site, or a path such as '/new-preview/'
// to view a build at ioxet.com/new-preview/ before it replaces the live site.
const BASE = process.env.BASE_PATH || '/'
if (!/^\/([a-z0-9-]+\/)*$/.test(BASE)) {
  console.error(`BASE_PATH must look like /new-preview/ (got ${BASE})`)
  process.exit(1)
}
const SUBPATH = BASE !== '/'
const out = process.env.OUT_DIR || join(root, PREVIEW ? 'dist-preview' : 'dist')

const missing = new Map() // label -> required?

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// A fact that must be filled before going live.
function need(value, label) {
  if (value != null && value !== '') return esc(value)
  missing.set(label, true)
  return `<mark class="ph">${esc(label)}</mark>`
}
// A fact that is hidden on the live site when empty.
function maybe(value, label, render = esc) {
  if (value != null && value !== '') return render(value)
  if (!PREVIEW) return ''
  if (!missing.has(label)) missing.set(label, false)
  return `<mark class="ph">${esc(label)}</mark>`
}
const has = (v) => v != null && v !== ''

// Links and files are written relative to the page (./ or ../), so the same build works at
// ioxet.com/ and under any folder such as ioxet.com/new-preview/. The 404 page is the exception:
// it is shown at any address, so its links start from BASE.
function rel(fromPath, to) {
  const r = posix.relative('/' + fromPath, '/' + to)
  if (r === '') return './'
  const out = r.startsWith('..') ? r : './' + r
  return to === '' || to.endsWith('/') ? out.replace(/\/?$/, '/') : out
}

function linker(page) {
  return (to) => {
    const [p, hash] = to.split('#')
    const href = PREVIEW ? relative(page.path, p + 'index.html') || 'index.html' : page.file ? BASE + p : rel(page.path, p)
    return hash ? `${href}#${hash}` : href
  }
}

function asset(page, file) {
  return PREVIEW ? relative(page.path, file) : page.file ? BASE + file : rel(page.path, file)
}

// The use-cases section is left out of the live site until a case is filled in,
// so its menu link is left out too (it would point at nothing).
const hasUseCases = F.useCases.some((u) => has(u.automated) && has(u.result))
// Products and Services open a short menu of their live entries (CSS only: on hover, or when
// a link inside has keyboard focus). Their top links go to the Products and Services pages.
const nav = [
  ['products/', 'Products', menus.products],
  ...(menus.services.length ? [['services/', 'Services', menus.services]] : []),
  ...(PREVIEW || hasUseCases ? [['#use-cases', 'Use cases']] : []),
  ...(menus.resources.length ? [[menus.resourcesHome, 'Resources', menus.resources]] : []),
  ['#pricing', 'Pricing'],
  ['about/', 'About'],
]

function layout(page, css, js, motionJs) {
  const L = linker(page)
  const A = (f) => asset(page, f)
  const cur = (to) => (page.path === to ? ' aria-current="page"' : '')
  // Products opens a mega menu: logo (or name) and one line for each product, then All products.
  const mega = (to, label, sub) => `<div class="dd dd-mega${sub.some(([s]) => s === page.path) ? ' on' : ''}"><a href="${L(to)}"${cur(to)}>${esc(label)}</a><div class="dd-menu">${menus.productsMega.map((p) => `<a class="mega-item" href="${L(p.to)}"${cur(p.to)}>${p.logo ? `<img class="mega-logo" src="${A(p.logo.src)}" alt="${esc(p.name)}" width="${Math.round(28 * p.logo.ratio)}" height="28">` : `<span class="mega-name">${esc(p.name)}</span>`}<span class="mega-line">${esc(p.line)}</span></a>`).join('')}<a class="mega-all" href="${L(to)}">All products</a></div></div>`
  const navLinks = nav
    .map(([to, label, sub]) => label === 'Products' && sub?.length ? mega(to, label, sub) : !sub ? `<a href="${L(to)}"${cur(to)}>${label}</a>`
      : `<div class="dd${sub.some(([s]) => s === page.path) || (label === 'Resources' && (page.path.startsWith('resources/') || page.path === 'faq/')) ? ' on' : ''}"><a href="${L(to)}"${cur(to)}>${esc(label)}</a><div class="dd-menu">${sub.map(([s, l]) => `<a href="${L(s)}"${cur(s)}>${esc(l)}</a>`).join('')}</div></div>`)
    .join('')
  const mobLinks = nav
    .map(([to, label, sub]) => !sub ? `<a href="${L(to)}"${cur(to)}>${label}</a>`
      : `<a href="${L(to)}"${cur(to)}>${esc(label)}</a>${sub.map(([s, l]) => `<a class="sub" href="${L(s)}"${cur(s)}>${esc(l)}</a>`).join('')}`)
    .join('')
  const canonical = F.siteUrl + '/' + page.path
  const ctx = { L, A, F, need, maybe, has, esc, PREVIEW }
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(page.title)}</title>
${PREVIEW ? '<meta name="claude:search" content="Preview of the rebuilt IOXET Labs website. It presents Amigaa, a no-code AI teammate builder, and OneERP, an all-in-one ERP, with product, pricing, about and contact pages. Light, clean product-company design with blue accents.">\n' : ''}<meta name="description" content="${esc(page.description)}">${page.noindex || SUBPATH ? '\n<meta name="robots" content="noindex">' : ''}
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="${page.type === 'article' ? 'article' : 'website'}">
<meta property="og:site_name" content="IOXET Labs">
<meta property="og:title" content="${esc(page.title)}">
<meta property="og:description" content="${esc(page.description)}">
<meta property="og:url" content="${canonical}">
<meta name="twitter:card" content="summary">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="theme-color" content="#ffffff">
<link rel="icon" type="image/svg+xml" href="${A('img/favicon.svg')}">
<link rel="icon" type="image/png" sizes="500x500" href="${A('img/favicon.png')}">
<link rel="apple-touch-icon" href="${A('img/favicon.png')}">
<link rel="preload" href="${A('fonts/plus-jakarta-sans-latin-wght-normal.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${A(css)}">
<script src="${A(motionJs)}"></script>${page.script ? `\n<script src="${A(js)}" defer></script>` : ''}
</head>
<body>
${PREVIEW ? `<div class="preview-bar">Preview. Highlighted text marks facts still needed before this goes live. <a href="${A('admin-preview/index.html')}">See the new admin</a></div>` : ''}
<header class="top">
  <div class="wrap top-in">
    <a class="brand" href="${L('')}"><img src="${A('img/ioxet-labs.svg')}" alt="IOXET Labs home" width="199" height="36"></a>
    <nav class="main" aria-label="Main">${navLinks}</nav>
    <a class="btn btn-sm desk" href="${L('contact/#demo')}">Book a demo</a>
    <details class="mob">
      <summary aria-label="Menu"><span></span><span></span><span></span></summary>
      <nav aria-label="Mobile">${mobLinks}<a class="btn" href="${L('contact/#demo')}">Book a demo</a></nav>
    </details>
  </div>
</header>
<main id="main">
${page.body(ctx)}
</main>
<footer class="foot">
  <div class="wrap foot-in">
    <div class="foot-brand">
      <img src="${A('img/ioxet-labs.svg')}" alt="IOXET Labs" width="199" height="36">
      <p>${has(F.description) ? esc(F.description) : `${esc(F.company)} builds AI and business software in ${esc(F.city)}.`}</p>
    </div>
    <div>
      <h2>Products</h2>
      ${menus.products.map(([to, label]) => `<a href="${L(to)}">${esc(label)}</a>`).join('\n      ')}
    </div>
    <div>
      <h2>Company</h2>
      <a href="${L('about/')}">About</a>
      ${menus.services.length ? `<a href="${L('services/')}">Services</a>` : ''}
      ${menus.resources.length ? `<a href="${L(menus.resourcesHome)}">Resources</a>` : ''}
      <a href="${L('contact/')}">Contact</a>
    </div>
    <div>
      <h2>Get in touch</h2>
      ${has(F.email) ? footerContact(F, L) : `<span>${need(F.email, 'Contact email')}</span>`}
    </div>
  </div>
  <div class="wrap foot-base"><a class="to-top" href="#main">Back to the top</a><span>© ${new Date().getFullYear()} ${esc(F.company)}</span><nav class="foot-legal" aria-label="Legal">${footerLegal.map(([to, label]) => `<a href="${L(to)}"${page.path === to ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav></div>
</footer>
</body>
</html>
`
}

async function copyDir(from, to) {
  await mkdir(to, { recursive: true })
  for (const e of await readdir(from, { withFileTypes: true })) {
    const s = join(from, e.name), d = join(to, e.name)
    if (e.isDirectory()) await copyDir(s, d)
    else await copyFile(s, d)
  }
}

await rm(out, { recursive: true, force: true })
await mkdir(out, { recursive: true })
await copyDir(join(root, 'src/fonts'), join(out, 'fonts'))
await copyDir(join(root, 'src/img'), join(out, 'img'))
// Pictures for a sample posts file (POSTS_CONTENT), when trying one out.
if (process.env.POSTS_IMAGES) await copyDir(process.env.POSTS_IMAGES, join(out, 'img/posts'))

// Fingerprint the stylesheet so it can be cached for a year.
const css = await readFile(join(root, 'src/styles.css'))
const cssName = `styles.${createHash('sha256').update(css).digest('hex').slice(0, 10)}.css`
await writeFile(join(out, cssName), css)
const js = await readFile(join(root, 'src/roi.js'))
const jsName = `roi.${createHash('sha256').update(js).digest('hex').slice(0, 10)}.js`
await writeFile(join(out, jsName), js)
const motion = await readFile(join(root, 'src/motion.js'))
const motionName = `motion.${createHash('sha256').update(motion).digest('hex').slice(0, 10)}.js`
await writeFile(join(out, motionName), motion)

for (const page of pages) {
  const html = layout(page, cssName, jsName, motionName)
  const file = page.file ? join(out, page.file) : join(out, page.path, 'index.html')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, html)
}

const listed = pages.filter((p) => !p.file && !p.noindex)
await writeFile(join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${F.siteUrl}/sitemap.xml\n`)
const today = new Date().toISOString().slice(0, 10)
await writeFile(
  join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
    listed.map((p) => `  <url><loc>${F.siteUrl}/${p.path}</loc><lastmod>${today}</lastmod></url>`).join('\n') +
    `\n</urlset>\n`,
)

const required = [...missing].filter(([, r]) => r).map(([l]) => l)
const optional = [...missing].filter(([, r]) => !r).map(([l]) => l)
console.log(`Built ${pages.length} pages into ${relative(root, out)}/${SUBPATH ? ` for ${BASE}` : ''}`)
if (required.length) console.log(`\nStill needed before going live (${required.length}):\n- ` + required.join('\n- '))
if (optional.length) console.log(`\nOptional, hidden on the live site until filled (${optional.length}):\n- ` + optional.join('\n- '))
if (!PREVIEW && required.length) {
  console.error('\nProduction build stopped: fill the facts above in src/facts.mjs first.')
  process.exit(1)
}
