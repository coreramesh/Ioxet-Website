// Posts (admin.ioxet.com > Posts): articles in five categories, written by any signed-in member
// in a formatting editor and published one at a time by an admin or an editor.
//
// The editor sends the text as a list of blocks (paragraphs, headings, lists, quotes, code,
// pictures, tables, dividers), never as HTML. This file checks that list and turns it into HTML,
// escaping every piece of text, so nothing a writer types or pastes can add a script or a style.
// The admin and the website build (src/pages.mjs) both use it.
//
// Drafts live in the admin's database. Publish copies a post into content/posts.json in the
// website repository, with its pictures in src/img/posts/, and the usual deploy rebuilds the site.

export const CATEGORIES = {
  'use-cases': { label: 'Use cases', admin: 'Use Cases', one: 'Use case', intro: 'How businesses use our products, step by step.' },
  'case-studies': { label: 'Case studies', admin: 'Case Studies', one: 'Case study', intro: 'Results our customers have seen.' },
  docs: { label: 'Docs', admin: 'Wiki/Docs', one: 'Guide', intro: 'Guides and reference for our products.' },
  faqs: { label: 'FAQs', admin: 'FAQs', one: 'FAQ', intro: 'Longer answers to common questions.' },
  general: { label: 'Articles', admin: 'General', one: 'Article', intro: 'News and articles from IOXET Labs.' },
}
export const CATEGORY_KEYS = Object.keys(CATEGORIES)

export const POSTS_PATH = 'content/posts.json'
export const POST_IMAGE_DIR = 'src/img/posts'
export const IMAGE_MAX = 900 * 1024
export const MAX_BLOCKS = 600
export const MAX_TEXT = 150000

// Where a post and a category list live on the site, without the first slash.
export const postPath = (p) => `resources/${p.category}/${p.slug}/`
export const categoryPath = (c) => `resources/${c}/`

export const slugify = (s) =>
  String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70).replace(/-+$/, '')

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const str = (v, max) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').slice(0, max) : '')
const clean = (v, max) => {
  const s = str(v, max * 2).replace(/\s+/g, ' ').trim().slice(0, max)
  return s || null
}

export const IMAGE_NAME = /^[a-z0-9][a-z0-9-]{0,60}\.(?:webp|jpg|png)$/

// A link is kept only if it is a web or mail address, a phone number, or a path on this site.
export function safeHref(v) {
  const s = String(v || '').trim()
  if (!s || s.length > 500) return null
  if (/^\/(?!\/)[^\s<>"]*$/.test(s)) return s
  if (/^(mailto|tel):[^\s<>"]+$/i.test(s)) return s
  try {
    const u = new URL(s)
    if ((u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password) return u.href
  } catch {}
  return null
}

const MARKS = ['b', 'i', 'u', 's', 'k']

// Text with its formatting: [{ x: 'text', b, i, u, s, k (code), a: 'link' }]. Pieces with the
// same formatting are joined, empty ones dropped.
function readRuns(list, count, notes) {
  const out = []
  if (!Array.isArray(list)) return out
  for (const r of list.slice(0, 2000)) {
    if (!r || typeof r !== 'object') continue
    const x = str(r.x, 20000).replace(/\u00a0/g, ' ')
    if (!x) continue
    const run = { x }
    for (const m of MARKS) if (r[m] === true) run[m] = true
    if (r.a != null) {
      const a = safeHref(r.a)
      if (a) run.a = a
      else notes.add(`A link to "${String(r.a).slice(0, 60)}" was left out: use an address starting with https://.`)
    }
    const prev = out[out.length - 1]
    if (prev && MARKS.every((m) => !!prev[m] === !!run[m]) && prev.a === run.a) prev.x += x
    else out.push(run)
    count.n += x.length
  }
  // Trim spaces and line breaks at the ends of the block.
  if (out.length) {
    out[0].x = out[0].x.replace(/^[\s]+/, '')
    out[out.length - 1].x = out[out.length - 1].x.replace(/[\s]+$/, '')
  }
  return out.filter((r) => r.x)
}

// Checks the editor's blocks. `images` are the picture names this post may use.
// Returns { doc, notes, errors }: notes are things that were left out, errors stop the save.
export function readDoc(raw, images = new Set()) {
  const notes = new Set()
  const errors = []
  let list
  try {
    list = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw
  } catch {
    return { doc: [], notes: [], errors: ["The text couldn't be read. Reload the page and try again."] }
  }
  if (!Array.isArray(list)) return { doc: [], notes: [], errors: ["The text couldn't be read. Reload the page and try again."] }
  if (list.length > MAX_BLOCKS) errors.push(`The text has more than ${MAX_BLOCKS} paragraphs. Split it into two posts.`)
  const count = { n: 0 }
  const doc = []
  for (const b of list.slice(0, MAX_BLOCKS)) {
    if (!b || typeof b !== 'object') continue
    const t = b.t
    if (['p', 'h2', 'h3', 'h4', 'quote'].includes(t)) {
      const c = readRuns(b.c, count, notes)
      if (c.length) doc.push({ t, c })
    } else if (t === 'ul' || t === 'ol') {
      const items = (Array.isArray(b.items) ? b.items.slice(0, 300) : []).map((i) => readRuns(i, count, notes)).filter((i) => i.length)
      if (items.length) doc.push({ t, items })
    } else if (t === 'code') {
      const text = str(b.text, 30000).replace(/^\n+|\s+$/g, '')
      count.n += text.length
      if (text) doc.push({ t, text })
    } else if (t === 'img') {
      const name = String(b.name || '')
      if (!IMAGE_NAME.test(name) || !images.has(name)) {
        notes.add('A picture that was not uploaded to this post was left out. Use the Picture button to add it.')
        continue
      }
      const img = { t, name, alt: clean(b.alt, 200) || '' }
      const caption = clean(b.caption, 300)
      if (caption) img.caption = caption
      doc.push(img)
    } else if (t === 'hr') {
      if (doc.length && doc[doc.length - 1].t !== 'hr') doc.push({ t })
    } else if (t === 'table') {
      const rows = (Array.isArray(b.rows) ? b.rows.slice(0, 60) : [])
        .map((r) => (Array.isArray(r) ? r.slice(0, 8).map((cell) => readRuns(cell, count, notes)) : []))
        .filter((r) => r.length)
      const width = Math.max(0, ...rows.map((r) => r.length))
      if (rows.length && rows.some((r) => r.some((cell) => cell.length))) {
        doc.push({ t, head: b.head === true, rows: rows.map((r) => [...r, ...Array(width - r.length).fill([])]) })
      }
    }
  }
  while (doc.length && doc[doc.length - 1].t === 'hr') doc.pop()
  if (count.n > MAX_TEXT) errors.push(`The text is longer than ${MAX_TEXT.toLocaleString('en')} characters. Split it into two posts.`)
  return { doc, notes: [...notes], errors }
}

// ---------- HTML ----------

function runsHtml(runs, link) {
  return runs.map((r) => {
    let h = esc(r.x).replace(/\n/g, '<br>')
    if (r.k) h = `<code>${h}</code>`
    if (r.s) h = `<s>${h}</s>`
    if (r.u) h = `<u>${h}</u>`
    if (r.i) h = `<em>${h}</em>`
    if (r.b) h = `<strong>${h}</strong>`
    if (r.a) {
      const outside = /^https?:/i.test(r.a)
      h = `<a href="${esc(link(r.a))}"${outside ? ' rel="noopener noreferrer"' : ''}>${h}</a>`
    }
    return h
  }).join('')
}

// opts.img(name) gives a picture's address, opts.size(name) its [width, height] if known,
// opts.link(href) can rewrite site paths (the build makes them relative).
export function renderDoc(doc, opts = {}) {
  const img = opts.img || ((n) => n)
  const size = opts.size || (() => null)
  const link = opts.link || ((h) => h)
  const tag = { p: 'p', h2: 'h2', h3: 'h3', h4: 'h4' }
  return (doc || []).map((b) => {
    if (tag[b.t]) return `<${tag[b.t]}>${runsHtml(b.c, link)}</${tag[b.t]}>`
    if (b.t === 'quote') return `<blockquote><p>${runsHtml(b.c, link)}</p></blockquote>`
    if (b.t === 'ul' || b.t === 'ol') return `<${b.t}>${b.items.map((i) => `<li>${runsHtml(i, link)}</li>`).join('')}</${b.t}>`
    if (b.t === 'code') return `<pre><code>${esc(b.text)}</code></pre>`
    if (b.t === 'hr') return '<hr>'
    if (b.t === 'img') {
      const wh = size(b.name)
      const dims = wh ? ` width="${wh[0]}" height="${wh[1]}"` : ''
      return `<figure><img src="${esc(img(b.name))}" alt="${esc(b.alt)}"${dims} loading="lazy" data-name="${esc(b.name)}">${b.caption ? `<figcaption>${esc(b.caption)}</figcaption>` : ''}</figure>`
    }
    if (b.t === 'table') {
      const rows = b.rows.map((r, i) => {
        const cell = b.head && i === 0 ? 'th' : 'td'
        return `<tr>${r.map((c) => `<${cell}>${runsHtml(c, link)}</${cell}>`).join('')}</tr>`
      })
      const head = b.head ? `<thead>${rows[0]}</thead>` : ''
      return `<div class="table-wrap"><table>${head}<tbody>${rows.slice(b.head ? 1 : 0).join('')}</tbody></table></div>`
    }
    return ''
  }).join('\n')
}

// The words of a post, for its summary when none was written and for the word count.
export function docText(doc) {
  const parts = []
  for (const b of doc || []) {
    if (b.c) parts.push(b.c.map((r) => r.x).join(''))
    if (b.items) for (const i of b.items) parts.push(i.map((r) => r.x).join(''))
    if (b.text) parts.push(b.text)
    if (b.rows) for (const r of b.rows) for (const c of r) parts.push(c.map((x) => x.x).join(''))
    if (b.caption) parts.push(b.caption)
  }
  return parts.join('\n')
}
export const wordCount = (doc) => (docText(doc).match(/\S+/g) || []).length
export const minutesToRead = (doc) => Math.max(1, Math.round(wordCount(doc) / 220))

// The first sentence or two of the text, for lists and search results.
export function autoSummary(doc, max = 200) {
  const first = (doc || []).find((b) => b.t === 'p')
  const text = first ? first.c.map((r) => r.x).join('').replace(/\s+/g, ' ').trim() : ''
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max - 20)).replace(/[,;:.\s]+$/, '') + '…'
}

export const imagesOf = (doc) => (doc || []).filter((b) => b.t === 'img').map((b) => b.name)

// ---------- pictures ----------

// Width and height from a picture's own bytes (PNG, JPEG or WebP), or null.
export function imageSize(buf) {
  try {
    if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return [buf.readUInt32BE(16), buf.readUInt32BE(20)]
    if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
      const kind = buf.toString('ascii', 12, 16)
      if (kind === 'VP8X') return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)]
      if (kind === 'VP8 ') return [buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff]
      if (kind === 'VP8L') {
        const b = buf.readUInt32LE(21)
        return [1 + (b & 0x3fff), 1 + ((b >> 14) & 0x3fff)]
      }
    }
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2
      while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) return null
        const marker = buf[i + 1]
        const len = buf.readUInt16BE(i + 2)
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)]
        i += 2 + len
      }
    }
  } catch {}
  return null
}

// ---------- the post form ----------

// Reads the post form (everything but the cover picture and the text).
// `others` are the other posts' { id, slug }, `offerings` the products and services.
export function readPostFields(form, { others = [], offerings = [] } = {}) {
  const errors = {}
  const title = clean(form.title, 140)
  if (!title) errors.title = 'Add a title.'
  const category = CATEGORY_KEYS.includes(form.category) ? form.category : null
  if (!category) errors.category = 'Choose a category.'
  const slug = slugify(form.slug) || slugify(title)
  if (title && !slug) errors.slug = 'Use letters or numbers in the address.'
  else if (slug && others.some((o) => o.slug === slug)) errors.slug = 'Another post already uses this address. Change it a little.'
  const related = offerings.some((o) => o.id === form.related) ? form.related : ''
  const post = {
    title: title || '',
    category: category || 'general',
    slug,
    summary: clean(form.summary, 240) || '',
    related,
    seo_title: clean(form.seo_title, 70) || '',
    seo_description: clean(form.seo_description, 160) || '',
    cover_alt: clean(form.cover_alt, 200) || '',
  }
  return { post, errors }
}

// What a post looks like on the site, as kept in content/posts.json.
export function liveShape(row, { author, sizes = {}, published, updated }) {
  const doc = JSON.parse(row.body || '[]')
  const used = [...new Set([...imagesOf(doc), ...(row.cover ? [row.cover] : [])])]
  return {
    id: row.id,
    slug: row.slug,
    category: row.category,
    title: row.title,
    summary: row.summary || autoSummary(doc),
    author: author || 'IOXET Labs',
    published,
    updated,
    cover: row.cover || null,
    coverAlt: row.cover_alt || '',
    related: row.related || '',
    seoTitle: row.seo_title || '',
    seoDescription: row.seo_description || '',
    images: Object.fromEntries(used.filter((n) => sizes[n]).map((n) => [n, sizes[n]])),
    body: doc,
  }
}

// Whether the draft differs from what is live (dates and the author's name aside).
const comparable = (p) => p && JSON.stringify([p.slug, p.category, p.title, p.summary, p.cover, p.coverAlt, p.related, p.seoTitle, p.seoDescription, p.body])
export function statusOf(row) {
  if (!row.live) return row.status === 'review' ? 'review' : 'draft'
  const live = JSON.parse(row.live)
  return comparable(live) === comparable(liveShape(row, { author: live.author })) ? 'live' : 'changed'
}
export const STATUS_NAMES = { draft: 'Draft', review: 'Ready for review', live: 'Live', changed: 'Live, with unpublished changes' }

// content/posts.json, read safely: a list of live posts, newest first.
export function postsOf(file) {
  const list = Array.isArray(file?.posts) ? file.posts : []
  return list
    .filter((p) => p && CATEGORY_KEYS.includes(p.category) && typeof p.slug === 'string' && /^[a-z0-9-]{1,70}$/.test(p.slug) && p.title)
    .map((p) => ({ ...p, body: readDoc(p.body, new Set(Object.keys(p.images || {}).concat(p.cover ? [p.cover] : []).concat(imagesOf(p.body)))).doc }))
    .sort((a, b) => String(b.published).localeCompare(String(a.published)) || b.id - a.id)
}

// Puts one post into the live file (or takes it out when `post` is null), keeping the rest.
export function withPost(file, id, post) {
  const list = (Array.isArray(file?.posts) ? file.posts : []).filter((p) => p.id !== id)
  if (post) list.push(post)
  list.sort((a, b) => String(b.published).localeCompare(String(a.published)) || b.id - a.id)
  return { posts: list }
}
