// Other pages: the Terms of Use, the Privacy Policy and the FAQs (question and answer pairs).
// Shared by the admin (admin.ioxet.com > Site content > Other pages) and the site's build.
// Admins and editors can change these and publish them; the pages themselves are public.
// While content/site.json has no `pages`, the site shows the texts copied from the old site
// (legal-text.mjs). The sitemap page is not edited: the build makes it from the site's pages.
import { TERMS, PRIVACY } from './legal-text.mjs'

export const LEGAL = {
  terms: { label: 'Terms of Use', path: 'terms/', standard: TERMS },
  privacy: { label: 'Privacy Policy', path: 'privacy/', standard: PRIVACY },
}
export const MAX_BODY = 60000
export const MAX_FAQS = 40

const blank = (v) => v == null || String(v).trim() === ''
const clean = (v, max) => (blank(v) ? null : String(v).replace(/\r\n?/g, '\n').trim().slice(0, max))
const line = (v, max) => (blank(v) ? null : String(v).replace(/\s+/g, ' ').trim().slice(0, max))

// What a legal page shows: the saved page, or the text copied from the old site.
export function legalOf(c, key) {
  const saved = c?.pages?.[key]
  if (saved) return saved
  const s = LEGAL[key].standard
  return { title: s.title, intro: s.intro, body: s.body, updated: null, seoTitle: null, seoDescription: null }
}
export const faqsOf = (c) => (Array.isArray(c?.faqs) ? c.faqs.filter((f) => f && f.q && f.a) : [])

// ---------- the text format ----------
// Paragraphs are separated by an empty line. A line starting "## " is a heading, "### " a smaller
// heading, "- " a list item. **bold** and [words](address) work inside any line. Addresses can be
// https:// links, mailto: links, or a page of this site starting with / (e.g. /contact/).
// Nothing else is read as code, so the text can never add scripts or styles to the page.

const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const LINK = /\[([^\]\n]{1,200})\]\(([^)\s]{1,500})\)/g

// Whether an address in [words](address) may be used. Site pages are paths like /privacy/.
export function linkOk(href) {
  if (/^\/(?!\/)[a-z0-9\-/#]*$/i.test(href)) return true
  if (/^mailto:[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(href)) return true
  try {
    const u = new URL(href)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}

function inline(text, link) {
  let out = ''
  let last = 0
  for (const m of text.matchAll(LINK)) {
    out += bold(escHtml(text.slice(last, m.index)))
    const [, words, href] = m
    if (linkOk(href)) {
      const site = href.startsWith('/')
      const to = site ? link(href.slice(1)) : href
      out += `<a href="${escHtml(to)}"${site || href.startsWith('mailto:') ? '' : ' rel="noopener"'}>${bold(escHtml(words))}</a>`
    } else out += bold(escHtml(m[0]))
    last = m.index + m[0].length
  }
  return out + bold(escHtml(text.slice(last)))
}
const bold = (html) => html.replace(/\*\*([^*\n]{1,300})\*\*/g, '<strong>$1</strong>')

// Turns the text into HTML. `link` turns a site path (without its first /) into an href.
export function renderBody(text, link = (p) => '/' + p) {
  const out = []
  let list = null
  let para = []
  const flushPara = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '), link)}</p>`)
    para = []
  }
  const flushList = () => {
    if (list) out.push(`<ul>${list.map((li) => `<li>${inline(li, link)}</li>`).join('')}</ul>`)
    list = null
  }
  for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const l = raw.trim()
    if (!l) {
      flushPara()
      flushList()
      continue
    }
    let m
    if ((m = l.match(/^(#{2,3})\s+(.+)$/))) {
      flushPara()
      flushList()
      const tag = m[1].length === 2 ? 'h2' : 'h3'
      out.push(`<${tag}>${inline(m[2], link)}</${tag}>`)
    } else if ((m = l.match(/^[-*]\s+(.+)$/))) {
      flushPara()
      ;(list ||= []).push(m[1])
    } else {
      flushList()
      para.push(l)
    }
  }
  flushPara()
  flushList()
  return out.join('\n')
}

// Links in the text that can't be used, to show next to the box.
export const badLinks = (text) => [...String(text || '').matchAll(LINK)].map((m) => m[2]).filter((h) => !linkOk(h))

// ---------- forms ----------

// Reads a legal page form. `today` (YYYY-MM-DD) becomes the "Last updated" date when the
// title, intro or text changed from `before`.
export function readLegal(form, before, today) {
  const page = {
    title: line(form.title, 100),
    intro: clean(form.intro, 500),
    body: clean(form.body, MAX_BODY),
    updated: before?.updated || null,
    seoTitle: line(form.seo_title, 70),
    seoDescription: line(form.seo_description, 160),
  }
  const errors = {}
  if (!page.title) errors.title = 'Add a title.'
  if (!page.body) errors.body = 'Add the text.'
  const bad = badLinks(page.body)
  if (bad.length) errors.body = `These links can't be used: ${bad.slice(0, 3).join(', ')}. Use a full https:// address, a mailto: address, or a page of this site starting with /.`
  if (String(form.body || '').length > MAX_BODY) errors.body = `The text is longer than ${MAX_BODY.toLocaleString('en')} characters.`
  const changed = ['title', 'intro', 'body'].some((k) => (before?.[k] ?? null) !== page[k])
  if (changed || !page.updated) page.updated = today
  return { page, errors }
}

// Reads the FAQ form: rows q0/a0, q1/a1 ... with an order number and a remove box each.
export function readFaqs(form, rows) {
  const list = []
  const errors = {}
  for (let i = 0; i < Math.min(rows, MAX_FAQS + 5); i++) {
    const q = line(form[`q${i}`], 300)
    const a = clean(form[`a${i}`], 3000)
    if (form[`rm${i}`] === '1' || (!q && !a)) continue
    if (!q || !a) errors[i] = 'Fill in both the question and the answer, or clear the row.'
    const bad = badLinks(a)
    if (bad.length) errors[i] = `This link can't be used: ${bad[0]}. Use a full https:// address, a mailto: address, or a page of this site starting with /.`
    const order = Number.parseInt(form[`o${i}`], 10)
    list.push({ q, a, order: Number.isFinite(order) ? order : i + 1, row: i })
  }
  if (list.length > MAX_FAQS) errors.all = `Keep it to ${MAX_FAQS} questions.`
  list.sort((x, y) => x.order - y.order || x.row - y.row)
  return { faqs: list.map(({ q, a }) => ({ q, a })), shown: list, errors }
}

// ---------- publishing ----------

export function otherChanges(base, draft) {
  const out = []
  for (const [k, p] of Object.entries(LEGAL)) {
    if (JSON.stringify(legalOf(base, k)) !== JSON.stringify(legalOf(draft, k))) out.push(`Other pages: ${p.label}`)
  }
  if (JSON.stringify(faqsOf(base)) !== JSON.stringify(faqsOf(draft))) out.push('Other pages: FAQs')
  return out
}

// The live content with only the Other pages taken from the draft, for an editor's Publish:
// it never carries anyone's unpublished changes to other sections.
export function withOtherPages(liveRaw, draft) {
  const next = { ...liveRaw }
  if (draft.pages) next.pages = draft.pages
  else delete next.pages
  if (Array.isArray(draft.faqs)) next.faqs = draft.faqs
  else delete next.faqs
  return next
}
