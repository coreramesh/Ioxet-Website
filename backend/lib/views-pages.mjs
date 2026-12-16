// Admin screens for client pages, and the two plain pages visitors see on pages.ioxet.com
// (the access-code form and "not found"). No scripts anywhere; every value goes through esc().
import { esc } from './http.mjs'
import { shell, csrfField, noteHtml, formatTime as fmt } from './views.mjs'
import { codeState } from './clientpages.mjs'

const STATE = {
  active: '<span class="pill green">Active</span>',
  used: '<span class="pill grey">Used up</span>',
  expired: '<span class="pill grey">Expired</span>',
  revoked: '<span class="pill grey">Turned off</span>',
}
const address = (origin, slug) => `${origin}/${slug}/`

export function pagesListPage({ user, session, counts, pages, origin, note, canImport, now }) {
  return shell({
    title: 'Client pages',
    active: 'pages',
    user,
    session,
    counts,
    body: `<div class="head"><div><h1>Client pages</h1><p class="muted">Stand-alone pages for a client or a pitch, at ${esc(origin.replace(/^https?:\/\//, ''))}/name. Each can be open to anyone with the link, or need an access code.</p></div><a class="btn" href="/pages/new">Add a page</a></div>
${noteHtml(note)}
<section class="box">${pages.length ? `<table class="table">
<thead><tr><th>Page</th><th>Status</th><th>Access</th><th class="hide-s">Views</th><th class="hide-s">Updated</th></tr></thead>
<tbody>${pages
      .map((p) => `<tr>
<td><a class="row" href="/pages/${p.id}">${esc(p.title)}</a><span class="muted small sub">/${esc(p.slug)}/</span></td>
<td>${p.published ? '<span class="pill green">Live</span>' : '<span class="pill grey">Draft</span>'}</td>
<td>${p.needs_code ? `Code <span class="muted small">· ${p.active_codes} active</span>` : 'Anyone with the link'}</td>
<td class="hide-s">${p.views}</td>
<td class="hide-s">${esc(fmt(p.updated_at))}</td>
</tr>`)
      .join('')}</tbody></table>` : '<p class="empty">No client pages yet. Add one, or copy the pages from the old site below.</p>'}</section>
${canImport ? `<section class="box"><h2>Copy pages from the old site</h2>
<p class="muted">Copies the published pages from api.ioxet.com into this list, with the same addresses. The old site isn't changed, and its links keep working. Pages already here are skipped. Old access codes don't carry over: make new ones per page.</p>
<form method="post" action="/pages/import">${csrfField(session)}<button class="btn ghost sm" type="submit">Copy the old pages</button></form></section>` : ''}`,
  })
}

const boxField = (id, label, value, rows, hint) =>
  `<div class="fld"><label for="${id}">${label}</label><textarea class="mono" id="${id}" name="${id}" rows="${rows}" spellcheck="false">${esc(value || '')}</textarea>${hint ? `<small>${hint}</small>` : ''}</div>`

function pageForm({ session, page, values, errors, origin }) {
  const v = values || page || {}
  const err = (k) => (errors?.[k] ? `<span class="err">${esc(errors[k])}</span>` : '')
  const action = page ? `/pages/${page.id}` : '/pages'
  return `<form class="stack wide" method="post" action="${action}">${csrfField(session)}<input type="hidden" name="action" value="save">
  <div class="fld"><label for="title">Title</label><input id="title" name="title" type="text" required maxlength="200" value="${esc(v.title || '')}"><small>Shown in the browser tab, and in this list.</small>${err('title')}</div>
  <div class="fld"><label for="slug">Address</label><div class="addr"><span>${esc(origin.replace(/^https?:\/\//, ''))}/</span><input id="slug" name="slug" type="text" maxlength="60" autocapitalize="none" spellcheck="false" value="${esc(v.slug || '')}" placeholder="made from the title"><span>/</span></div>${err('slug')}</div>
  ${boxField('html', 'HTML', v.html, 14, 'A whole page (with &lt;html&gt;) is served as it is. Anything else is put inside a plain page.')}
  ${err('html')}
  ${boxField('css', 'CSS <span class="opt">optional</span>', v.css, 6)}
  ${boxField('js', 'JavaScript <span class="opt">optional</span>', v.js, 6)}
  <fieldset class="choice"><legend>Who can open it</legend>
    <label><input type="radio" name="needs_code" value="0"${!Number(v.needs_code) ? ' checked' : ''}> Anyone with the link</label>
    <label><input type="radio" name="needs_code" value="1"${Number(v.needs_code) ? ' checked' : ''}> Only people with an access code</label>
  </fieldset>
  <label class="check"><input type="checkbox" name="published" value="1"${Number(v.published) ? ' checked' : ''}> Live: the page can be opened at its address</label>
  <div class="actions"><button class="btn" type="submit">${page ? 'Save changes' : 'Add page'}</button><a class="btn ghost" href="${page ? `/pages/${page.id}` : '/pages'}">Cancel</a></div>
</form>`
}

export function newPagePage({ user, session, counts, values, errors, origin }) {
  return shell({
    title: 'Add a client page',
    active: 'pages',
    user,
    session,
    counts,
    body: `<div class="head"><div><p class="small"><a href="/pages">← Client pages</a></p><h1>Add a client page</h1><p class="muted">Paste the page's HTML. New pages start as a draft until you tick Live.</p></div></div>
<section class="box">${pageForm({ session, values: values || { needs_code: 0, published: 0 }, errors, origin })}</section>`,
  })
}

export function pageDetailPage({ user, session, counts, page, codes, uses, origin, previewUrl, note, shownCode, values, errors, now }) {
  const link = address(origin, page.slug)
  const codeRows = codes.length
    ? `<table class="table"><thead><tr><th>Code</th><th>For</th><th>Uses</th><th class="hide-s">Ends</th><th>Status</th><th></th></tr></thead><tbody>${codes
      .map((c) => {
        const st = codeState(c, now)
        return `<tr><td class="mono">····-····-${esc(c.ends_with)}</td><td>${esc(c.label || '—')}</td><td>${c.uses}${c.max_uses != null ? ` of ${c.max_uses}` : ''}</td><td class="hide-s">${c.expires_at ? esc(fmt(c.expires_at)) : 'Never'}</td><td>${STATE[st]}</td>
<td>${st === 'active' ? `<form class="inline" method="post" action="/pages/${page.id}/codes/${c.id}/revoke">${csrfField(session)}<button class="btn danger sm" type="submit">Turn off</button></form>` : ''}</td></tr>`
      })
      .join('')}</tbody></table>`
    : '<p class="empty">No codes yet.</p>'
  const useRows = uses.length
    ? `<table class="table"><thead><tr><th>When</th><th>Code</th><th class="hide-s">From</th></tr></thead><tbody>${uses
      .map((u) => `<tr><td>${esc(fmt(u.at))}</td><td>${esc(u.label || `····${u.ends_with}`)}</td><td class="hide-s">${esc(u.ip)}</td></tr>`)
      .join('')}</tbody></table>`
    : '<p class="muted">Nobody has used a code yet.</p>'
  return shell({
    title: page.title,
    active: 'pages',
    user,
    session,
    counts,
    body: `<div class="head"><div><p class="small"><a href="/pages">← Client pages</a></p><h1>${esc(page.title)}</h1>
<p class="muted">${page.published ? '<span class="pill green">Live</span>' : '<span class="pill grey">Draft</span>'} · ${page.needs_code ? 'Needs an access code' : 'Anyone with the link'} · ${page.views} views${page.last_viewed_at ? `, last ${esc(fmt(page.last_viewed_at))}` : ''}</p></div>
<div class="actions"><a class="btn ghost" href="${esc(previewUrl)}" target="_blank" rel="noopener">Preview</a></div></div>
${noteHtml(note)}
${shownCode ? `<section class="box codebox"><h2>New access code</h2><p>Send this code to the client together with the address. It's shown only once.</p><p class="secret">${esc(shownCode)}</p><p class="muted small">Address: ${esc(link)}</p></section>` : ''}
<section class="box"><dl class="facts">
  <dt>Address</dt><dd>${page.published ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(link)}</a>` : `${esc(link)} <span class="muted small">(works once it's Live)</span>`}</dd>
  ${page.source ? `<dt>Copied from</dt><dd>${esc(page.source)}</dd>` : ''}
  <dt>Updated</dt><dd>${esc(fmt(page.updated_at))}</dd>
</dl><p class="muted small">Preview works for 15 minutes, for drafts and coded pages too, without a code.</p></section>
${page.needs_code ? `<section class="box"><h2>Access codes</h2>
<p class="muted">A code opens this page only. After a correct code, that browser can open the page for 12 hours. Turning a code off closes the page for everyone who used it.</p>
${codeRows}
<h3>Make a code</h3>
<form class="row-form" method="post" action="/pages/${page.id}/codes">${csrfField(session)}
  <div class="fld"><label for="label">For whom <span class="opt">optional</span></label><input id="label" name="label" type="text" maxlength="100" placeholder="e.g. Prabhu Bank, IT team"></div>
  <div class="fld"><label for="uses">Can be used</label><select id="uses" name="max_uses"><option value="1">Once</option><option value="5">5 times</option><option value="20">20 times</option><option value="">Any number of times</option></select></div>
  <div class="fld"><label for="days">Ends after</label><select id="days" name="days"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="30">30 days</option><option value="90">90 days</option><option value="0">Never</option></select></div>
  <div class="fld"><button class="btn" type="submit">Make code</button></div>
</form></section>
<section class="box"><h2>Code log</h2><p class="muted">The latest 50 times a code opened this page.</p>${useRows}</section>` : ''}
<section class="box"><h2>Edit</h2>${pageForm({ session, page, values, errors, origin })}</section>
<section class="box"><h2>Delete</h2><p class="muted">Removes the page and its codes. Its address stops working. This can't be undone.</p>
<form method="post" action="/pages/${page.id}">${csrfField(session)}<input type="hidden" name="action" value="delete"><div class="actions"><label class="small"><input type="checkbox" name="confirm" value="yes" required> I want to delete this page</label><button class="btn danger sm" type="submit">Delete page</button></div></form></section>`,
  })
}

export function importResultPage({ user, session, counts, results, error }) {
  return shell({
    title: 'Copy from the old site',
    active: 'pages',
    user,
    session,
    counts,
    body: `<div class="head"><div><p class="small"><a href="/pages">← Client pages</a></p><h1>Copy from the old site</h1></div></div>
<section class="box">${error ? `<p class="note bad">${esc(error)}</p>` : results.length ? `<table class="table"><thead><tr><th>Page</th><th>Result</th></tr></thead><tbody>${results
      .map((r) => `<tr><td>${esc(r.title || r.slug)}<span class="muted small sub">/${esc(r.slug)}/</span></td><td>${esc(r.result)}</td></tr>`)
      .join('')}</tbody></table>` : '<p class="empty">The old site listed no pages.</p>'}
<div class="actions"><a class="btn" href="/pages">Back to client pages</a></div></section>`,
  })
}

// ---------- what visitors see on pages.ioxet.com ----------

const plain = (title, inner) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(title)}</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px 16px;background:#f5f8fc;color:#0d1b2a;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.card{width:100%;max-width:400px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:30px 28px;box-shadow:0 20px 50px -30px rgba(13,27,42,.25)}
h1{font-size:1.35rem;margin:0 0 .4rem}p{margin:0 0 1rem;color:#4b5a6b}label{display:block;font-weight:600;font-size:.9rem;margin-bottom:6px;color:#0d1b2a}
input{font:600 1.15rem/1.3 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.12em;text-transform:uppercase;width:100%;padding:11px 12px;border:1px solid #cbd5e1;border-radius:9px;margin-bottom:14px}
input:focus,button:focus-visible{outline:3px solid rgba(27,117,187,.3);border-color:#1b75bb}
button{font:inherit;font-weight:650;width:100%;padding:11px 16px;border-radius:9px;border:1px solid #1b75bb;background:#1b75bb;color:#fff;cursor:pointer}button:hover{background:#135a91}
.bad{background:#fdecea;color:#b42318;border-radius:10px;padding:10px 12px}.foot{margin:18px 0 0;font-size:.8rem;text-align:center}
</style>
</head>
<body><main class="card">${inner}<p class="foot">Shared by IOXET Labs</p></main></body>
</html>`

export const unlockPage = ({ title, error, action }) =>
  plain(title, `<h1>${esc(title)}</h1>
<p>This page is private. Enter the access code you were given.</p>
${error ? `<p class="bad" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="${esc(action)}">
<label for="code">Access code</label>
<input id="code" name="code" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" required maxlength="40" autofocus>
<button type="submit">Open page</button>
</form>`)

export const missingPage = () =>
  plain('Page not found', '<h1>Page not found</h1><p>This link doesn\'t lead to a page. Check the address you were sent, or ask the person who shared it.</p>')
