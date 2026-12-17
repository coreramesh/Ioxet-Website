// Admin screens for posts (posts.mjs). The list and the new-post form need no script. The editor
// page loads the admin's own /static/editor.js, which turns the text box into a formatting editor
// and sends the text back as checked blocks, never as HTML.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { esc } from './http.mjs'
import { shell, csrfField, noteHtml, formatTime as fmt } from './views.mjs'
import { CATEGORIES, CATEGORY_KEYS, STATUS_NAMES, postPath, renderDoc, wordCount } from './posts.mjs'

const JS_V = createHash('sha256').update(readFileSync(new URL('../static/editor.js', import.meta.url))).digest('hex').slice(0, 10)
const wrap = (o, body) => shell({ ...o, active: 'posts', body })
const errOf = (errors) => (k) => (errors?.[k] ? `<span class="err">${esc(errors[k])}</span>` : '')
const PILL = { draft: 'grey', review: 'amber', live: 'green', changed: 'green' }
const pill = (state) => `<span class="pill ${PILL[state]}">${esc(state === 'changed' ? 'Live' : STATUS_NAMES[state])}</span>${state === 'changed' ? '<span class="muted small sub">Unpublished changes</span>' : ''}`

export function postsPage({ user, session, counts, rows, filters: f, authors, total, canPublish, configured, note }) {
  const opt = (v, label, cur) => `<option value="${esc(v)}"${String(cur) === String(v) ? ' selected' : ''}>${esc(label)}</option>`
  const filterForm = `<form class="filters" method="get" action="/posts">
  <div class="fld"><label for="f-q">Title</label><input id="f-q" name="q" type="text" maxlength="80" value="${esc(f.q)}" placeholder="Search titles"></div>
  <div class="fld"><label for="f-cat">Category</label><select id="f-cat" name="category">${opt('', 'All categories', f.category)}${CATEGORY_KEYS.map((k) => opt(k, CATEGORIES[k].admin, f.category)).join('')}</select></div>
  <div class="fld"><label for="f-st">Status</label><select id="f-st" name="status">${opt('', 'Any status', f.status)}${Object.entries(STATUS_NAMES).map(([k, l]) => opt(k, l, f.status)).join('')}</select></div>
  <div class="fld"><label for="f-au">Author</label><select id="f-au" name="author">${opt('', 'Anyone', f.author)}${authors.map((a) => opt(a.id, a.name, f.author)).join('')}</select></div>
  <div class="fld"><label for="f-so">Sort by</label><select id="f-so" name="sort">${opt('updated', 'Last changed', f.sort)}${opt('published', 'First published', f.sort)}${opt('title', 'Title', f.sort)}${opt('category', 'Category', f.sort)}</select></div>
  <div class="fld"><button class="btn ghost" type="submit">Show</button></div>
</form>`
  const filtered = f.q || f.category || f.status || f.author
  const table = rows.length
    ? `<table class="table"><thead><tr><th>Post</th><th class="hide-s">Category</th><th class="hide-s">Author</th><th>Status</th><th class="hide-s">Last changed</th></tr></thead><tbody>
${rows.map((r) => `<tr><td><a class="row" href="/posts/${r.id}">${esc(r.title)}</a><span class="muted small sub">/${esc(postPath(r))}</span></td>
<td class="hide-s">${esc(CATEGORIES[r.category]?.admin || r.category)}</td>
<td class="hide-s">${esc(r.author_name || r.author_user || '')}</td>
<td>${pill(r.state)}</td>
<td class="hide-s small">${fmt(r.updated_at)}</td></tr>`).join('\n')}
</tbody></table>`
    : `<p class="empty">${total ? 'No post matches these choices.' : 'No posts yet. Start the first one.'}${filtered ? ' <a href="/posts">Show all posts</a>' : ''}</p>`
  const who = canPublish
    ? 'Anyone signed in can write a post. Admins and editors publish them, one at a time.'
    : 'Write a post and mark it ready for review. An admin or editor publishes it.'
  return wrap({ title: 'Posts', user, session, counts }, `<div class="head"><div><h1>Posts</h1><p class="muted">Use cases, case studies, guides, FAQs and articles for ioxet.com/resources/. ${who}</p></div><a class="btn" href="/posts/new">New post</a></div>
${noteHtml(note)}
${configured ? '' : '<p class="note warn">Publishing isn\'t set up yet: the admin needs its GitHub key. Drafts can still be written.</p>'}
<section class="box">${filterForm}
<p class="small muted">${rows.length} of ${total} post${total === 1 ? '' : 's'}</p>
${table}</section>`)
}

export function newPostPage({ user, session, counts, values = {}, errors, note }) {
  const err = errOf(errors)
  return wrap({ title: 'New post', user, session, counts }, `<div class="head"><div><p class="small"><a href="/posts">← Posts</a></p><h1>New post</h1><p class="muted">Give it a title and a category. The editor opens next.</p></div></div>
${noteHtml(note)}
<section class="box"><form class="stack" method="post" action="/posts/new">${csrfField(session)}
  <div class="fld"><label for="title">Title</label><input id="title" name="title" type="text" maxlength="140" required value="${esc(values.title || '')}">${err('title')}</div>
  <fieldset class="choice"><legend>Category</legend>
    <div class="marks">${CATEGORY_KEYS.map((k) => `<label class="check"><input type="radio" name="category" value="${k}"${values.category === k ? ' checked' : ''} required> ${esc(CATEGORIES[k].admin)}</label>`).join('')}</div>
    ${err('category')}
  </fieldset>
  <button class="btn" type="submit">Start writing</button>
</form></section>`)
}

const TOOLS = [
  ['p', 'Text', 'Normal text'],
  ['h2', 'H2', 'Heading'],
  ['h3', 'H3', 'Smaller heading'],
  ['|'],
  ['bold', 'B', 'Bold (Ctrl+B)'],
  ['italic', 'I', 'Italic (Ctrl+I)'],
  ['underline', 'U', 'Underline (Ctrl+U)'],
  ['strike', 'S', 'Strikethrough'],
  ['code', '</>', 'Code in a line'],
  ['|'],
  ['ul', '• List', 'Bulleted list'],
  ['ol', '1. List', 'Numbered list'],
  ['quote', '“ Quote', 'Quote'],
  ['pre', 'Code block', 'Block of code'],
  ['|'],
  ['link', 'Link', 'Add a link (Ctrl+K)'],
  ['unlink', 'Unlink', 'Remove a link'],
  ['image', 'Picture', 'Add a picture'],
  ['alt', 'Picture text', 'Describe the selected picture for screen readers'],
  ['table', 'Table', 'Add a table'],
  ['hr', 'Divider', 'Add a dividing line'],
  ['|'],
  ['clear', 'Clear', 'Remove formatting'],
  ['undo', 'Undo', 'Undo (Ctrl+Z)'],
  ['redo', 'Redo', 'Redo'],
]

export function postEditor({ user, session, counts, post: p, state, images, offerings, canPublish, configured, readOnly, errors, note }) {
  const err = errOf(errors)
  const doc = (() => {
    try {
      return JSON.parse(p.body || '[]')
    } catch {
      return []
    }
  })()
  const sizes = Object.fromEntries(images.filter((i) => i.width).map((i) => [i.name, [i.width, i.height]]))
  const bodyHtml = renderDoc(doc, { img: (n) => `/posts/image/${n}`, size: (n) => sizes[n] || null })
  const live = state === 'live' || state === 'changed'
  const where = `ioxet.com/${postPath(p)}`
  const head = `<div class="head"><div><p class="small"><a href="/posts">← Posts</a></p><h1>${esc(p.title || 'Post')}</h1>
<p class="muted">${pill(state)} ${esc(CATEGORIES[p.category]?.admin || '')} · by ${esc(p.author_name)} · ${live ? `on the site at ${esc(where)}` : `will be at ${esc(where)}`}</p></div></div>`
  if (readOnly) {
    return wrap({ title: p.title, user, session, counts }, `${head}${noteHtml(note)}
<p class="note">Only the writer, admins and editors can change this post.</p>
<section class="box"><div class="prose">${bodyHtml || '<p class="muted">No text yet.</p>'}</div></section>`)
  }
  const opt = (v, label, cur) => `<option value="${esc(v)}"${cur === v ? ' selected' : ''}>${esc(label)}</option>`
  const field = (id, label, value, { max = 300, opt: optional = true, hint = '' } = {}) =>
    `<div class="fld"><label for="${id}">${label}${optional ? ' <span class="opt">optional</span>' : ''}</label><input id="${id}" name="${id}" type="text" maxlength="${max}"${optional ? '' : ' required'} value="${esc(value || '')}">${hint ? `<small>${hint}</small>` : ''}${err(id)}</div>`
  const toolbar = TOOLS.map(([cmd, label, title]) => cmd === '|'
    ? '<span class="sep" aria-hidden="true"></span>'
    : `<button type="button" class="tool" data-cmd="${cmd}" title="${esc(title)}" aria-label="${esc(title)}">${esc(label)}</button>`).join('')
  const publishLabel = state === 'changed' ? 'Save and publish changes' : live ? 'Save and publish' : 'Save and publish'
  const buttons = [
    '<button class="btn ghost" type="submit" name="action" value="save">Save draft</button>',
    canPublish
      ? `<button class="btn" type="submit" name="action" value="publish"${configured ? '' : ' disabled'}>${publishLabel}</button>`
      : `<button class="btn" type="submit" name="action" value="review">Save and send for review</button>`,
  ].join('')
  const words = wordCount(doc)
  return wrap({ title: p.title || 'Post', user, session, counts }, `${head}
${noteHtml(note)}
<form class="post-form" method="post" action="/posts/${p.id}" enctype="multipart/form-data" id="post-form">${csrfField(session)}
<div class="post-grid">
  <section class="box post-main">
    <div class="fld"><label for="title">Title</label><input class="title-in" id="title" name="title" type="text" maxlength="140" required value="${esc(p.title)}">${err('title')}</div>
    <div class="fld"><span class="lbl" id="ed-label">Text</span>
      <div class="toolbar" role="toolbar" aria-label="Formatting" hidden>${toolbar}<input type="file" id="ed-file" accept="image/webp,image/jpeg,image/png" hidden></div>
      <div class="ed prose" id="ed" role="textbox" aria-multiline="true" aria-labelledby="ed-label" data-upload="/posts/${p.id}/images" data-csrf="${esc(session.csrf)}" hidden>${bodyHtml}</div>
      <noscript><p class="note warn">The text editor needs JavaScript. Turn it on for admin.ioxet.com to change the text. The other fields still save.</p></noscript>
      <textarea name="body" id="body" hidden>${esc(JSON.stringify(doc))}</textarea>
      <p class="small muted" id="ed-status" aria-live="polite">${words} word${words === 1 ? '' : 's'}</p>
      ${err('body')}
    </div>
    <div class="actions">${buttons}</div>
  </section>
  <aside class="post-side">
    <section class="box">
      <div class="fld"><label for="category">Category</label><select id="category" name="category">${CATEGORY_KEYS.map((k) => opt(k, CATEGORIES[k].admin, p.category)).join('')}</select>${err('category')}</div>
      ${field('slug', 'Web address', p.slug, { max: 70, opt: false, hint: 'Lowercase letters, numbers and hyphens. Changing it, or the category, after publishing breaks links people saved.' })}
      <div class="fld"><label for="summary">Summary <span class="opt">optional</span></label><textarea id="summary" name="summary" rows="3" maxlength="240">${esc(p.summary)}</textarea><small>One or two sentences for lists and search results. The first paragraph is used when this is empty.</small>${err('summary')}</div>
      <div class="fld"><label for="related">Related product or service <span class="opt">optional</span></label><select id="related" name="related">${opt('', 'None', p.related)}${offerings.map((o) => opt(o.id, o.name, p.related)).join('')}</select><small>The post is listed on that page.</small></div>
      ${field('author_name', 'Author shown on the site', p.author_name, { max: 80, opt: false })}
    </section>
    <section class="box">
      <div class="fld"><span class="lbl">Cover picture <span class="opt">optional</span></span>
        ${p.cover ? `<img class="cover-prev" src="/posts/image/${esc(p.cover)}" alt="">
        <label class="check"><input type="checkbox" name="no_cover" value="1"> Remove the cover picture</label>` : ''}
        <label for="cover" class="small">${p.cover ? 'Replace it' : 'Choose a picture'}</label><input id="cover" name="cover" type="file" accept="image/webp,image/jpeg,image/png">
        <small>Shown at the top of the post and in lists. WebP, JPEG or PNG up to 900 KB, about 1600 pixels wide.</small>${err('cover')}
      </div>
      ${field('cover_alt', 'What the cover shows', p.cover_alt, { max: 200, hint: 'For people using screen readers. Leave empty if it is only decoration.' })}
    </section>
    <details class="box"><summary>Search engines <span class="opt">optional</span></summary>
      ${field('seo_title', 'Search title', p.seo_title, { max: 70, hint: 'Up to 70 characters. The title is used when empty.' })}
      <div class="fld"><label for="seo_description">Search description <span class="opt">optional</span></label><textarea id="seo_description" name="seo_description" rows="3" maxlength="160">${esc(p.seo_description)}</textarea><small>Up to 160 characters. The summary is used when empty.</small></div>
    </details>
  </aside>
</div>
</form>
<div class="post-grid"><div>
${live && canPublish ? `<section class="box"><h2>Take it off the site</h2><p class="small muted">The post stays here as a draft, and you can publish it again later.</p>
<form method="post" action="/posts/${p.id}/unpublish">${csrfField(session)}<button class="btn ghost" type="submit">Take off the site</button></form></section>` : ''}
${live ? '' : `<section class="box"><h2>Delete this post</h2>
<form class="stack" method="post" action="/posts/${p.id}/delete">${csrfField(session)}<label class="check"><input type="checkbox" name="confirm" value="yes" required> Delete it and its pictures. This can't be undone.</label><button class="btn danger" type="submit">Delete</button></form></section>`}
</div></div>
<script src="/static/editor.js?v=${JS_V}" defer></script>`)
}
