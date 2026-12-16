// Admin screens for the site's content (step 3). No scripts; every value goes through esc().
import { esc } from './http.mjs'
import { shell, csrfField, noteHtml, formatTime as fmt } from './views.mjs'
import { SECTIONS, PRODUCTS, MAX_USE_CASES } from './content.mjs'

const back = '<p class="small"><a href="/content">← Site content</a></p>'
const wrap = (o, body) => shell({ ...o, active: 'content', body })
const errOf = (errors) => (k) => (errors?.[k] ? `<span class="err">${esc(errors[k])}</span>` : '')

export function contentHome({ user, session, counts, configured, state, changes, problems, canPublish, last, deploy, note }) {
  if (!configured) {
    return wrap({ title: 'Site content', user, session, counts }, `<div class="head"><div><h1>Site content</h1><p class="muted">Edit what ioxet.com says: contact details, products, prices, use cases and the team.</p></div></div>
${noteHtml(note)}
<section class="box"><h2>Publishing isn't set up yet</h2>
<p>The admin needs a GitHub key that can update the website's repository. It goes in the server's settings file, never here. The steps are in BACKEND.md under "Step 3".</p></section>`)
  }
  if (!state) {
    return wrap({ title: 'Site content', user, session, counts }, `<div class="head"><div><h1>Site content</h1><p class="muted">Edit what ioxet.com says: contact details, products, prices, use cases and the team.</p></div></div>
${noteHtml(note)}
<section class="box"><h2>Start editing</h2><p>This reads the content that is live on ioxet.com now, so your changes start from it.</p>
<form method="post" action="/content/load">${csrfField(session)}<button class="btn" type="submit">Load the live content</button></form></section>`)
  }
  const draft = JSON.parse(state.draft)
  const filledCases = (draft.useCases || []).filter((u) => u.automated && u.result).length
  const tiles = [
    ['company', SECTIONS.company.title, draft.email || 'No email yet'],
    ['amigaa', 'Amigaa', draft.amigaaPricing || 'No price yet'],
    ['oneerp', 'OneERP', draft.oneErpPricing || 'No price yet'],
    ['use-cases', 'Use cases', filledCases ? `${filledCases} shown on the site` : 'None yet: the section is hidden'],
    ['team', 'Team', `${(draft.team || []).length} people`],
  ]
  const deployLine = !last ? '' : `<p class="muted small">Last published ${esc(fmt(last.at))} by ${esc(last.username || '—')}. ${
    deploy == null ? '' : deploy.error ? esc(deploy.error)
      : !deploy.run ? 'The site update hasn\'t started yet.'
      : deploy.run.status !== 'completed' ? 'The site is updating now (about 2 minutes).'
      : deploy.run.conclusion === 'success' ? 'ioxet.com is updated.'
      : 'The site update failed. Nothing changed on ioxet.com; ask your developer to look at the deploy.'
  } <a href="/content">Check again</a></p>`
  return wrap({ title: 'Site content', user, session, counts }, `<div class="head"><div><h1>Site content</h1><p class="muted">Changes are saved as a draft. Nothing changes on ioxet.com until an admin presses Publish.</p></div></div>
${noteHtml(note)}
<div class="tiles">${tiles.map(([k, t, s]) => `<a class="tile" href="/content/${k}"><b>${esc(t)}</b><span>${esc(s)}</span></a>`).join('')}</div>
<section class="box"><h2>${changes.length ? `${changes.length} unpublished change${changes.length === 1 ? '' : 's'}` : 'No unpublished changes'}</h2>
${changes.length ? `<ul class="changes">${changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '<p class="muted">The draft matches what is live.</p>'}
${problems.length ? `<p class="note bad" role="status">Fix these before publishing:</p><ul class="changes">${problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
${changes.length && canPublish && !problems.length ? `<form method="post" action="/content/publish">${csrfField(session)}
<p class="small muted">Publishing updates ioxet.com in about 2 minutes. The change is saved on GitHub, so it can be undone there.</p>
<button class="btn" type="submit">Publish to ioxet.com</button></form>` : ''}
${changes.length && !canPublish ? '<p class="muted small">An admin can publish these changes.</p>' : ''}
${deployLine}
</section>
<section class="box"><h2>Start over</h2><p class="muted small">Loads what is live on ioxet.com again${changes.length ? ' and throws away the unpublished changes above' : ''}. Use it if someone changed the site on GitHub.</p>
<form method="post" action="/content/load">${csrfField(session)}${changes.length ? '<label class="check"><input type="checkbox" name="confirm" value="yes" required> Throw away my unpublished changes</label>' : ''}<button class="btn ghost sm" type="submit">Load the live content again</button></form></section>`)
}

const input = (f, v, err) => {
  const val = v == null ? '' : String(v)
  const box = f.type === 'long'
    ? `<textarea id="${f.k}" name="${f.k}" rows="3" maxlength="1000">${esc(val)}</textarea>`
    : `<input id="${f.k}" name="${f.k}" type="${f.type === 'email' ? 'email' : f.type === 'url' ? 'url' : 'text'}"${f.type === 'number' ? ' inputmode="numeric"' : ''} maxlength="300"${f.required ? ' required' : ''} value="${esc(val)}">`
  return `<div class="fld"><label for="${f.k}">${esc(f.label)}${f.required ? '' : ' <span class="opt">optional</span>'}</label>${box}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}${err(f.k)}</div>`
}

export function sectionPage({ user, session, counts, key, values, errors, note }) {
  const s = SECTIONS[key]
  const err = errOf(errors)
  return wrap({ title: s.title, user, session, counts }, `<div class="head"><div>${back}<h1>${esc(s.title)}</h1><p class="muted">${esc(s.intro)}</p></div></div>
${noteHtml(note)}
<section class="box"><form class="stack" method="post" action="/content/${key}">${csrfField(session)}
${s.fields.map((f) => input(f, values[f.k], err)).join('\n')}
<div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content">Cancel</a></div>
</form></section>`)
}

export function useCasesPage({ user, session, counts, list, errors, note }) {
  const rows = []
  for (let i = 0; i < MAX_USE_CASES; i++) {
    const u = list[i] || {}
    rows.push(`<fieldset class="choice case"><legend>Use case ${i + 1}</legend>
  <div class="fld"><label for="product${i}">Product</label><select id="product${i}" name="product${i}">${PRODUCTS.map((p) => `<option${u.product === p ? ' selected' : ''}>${p}</option>`).join('')}</select></div>
  <div class="fld"><label for="who${i}">Who <span class="opt">optional</span></label><input id="who${i}" name="who${i}" type="text" maxlength="120" value="${esc(u.who || '')}"><small>A name, or "A distributor in Lalitpur" if they'd rather stay unnamed.</small></div>
  <div class="fld"><label for="automated${i}">What was automated</label><textarea id="automated${i}" name="automated${i}" rows="2" maxlength="400">${esc(u.automated || '')}</textarea></div>
  <div class="fld"><label for="result${i}">The result</label><input id="result${i}" name="result${i}" type="text" maxlength="300" value="${esc(u.result || '')}"><small>A number you can stand behind, e.g. "Replies in under a minute, 24 hours a day".</small></div>
  ${errors?.[i] ? `<span class="err">${esc(errors[i])}</span>` : ''}
</fieldset>`)
  }
  return wrap({ title: 'Use cases', user, session, counts }, `<div class="head"><div>${back}<h1>Use cases</h1><p class="muted">Shown on the home page. The section stays hidden until at least one case has what was automated and a result. Leave a row empty to skip it.</p></div></div>
${noteHtml(note)}
<section class="box"><form class="stack wide" method="post" action="/content/use-cases">${csrfField(session)}
${rows.join('\n')}
<div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content">Cancel</a></div>
</form></section>`)
}

const photoCell = (m, pending) =>
  !m.photo ? '<span class="muted small">No photo</span>'
    : pending.has(m.photo) ? `<img class="face" src="/content/photo/${encodeURIComponent(m.photo)}" alt="" width="48" height="48"><span class="muted small sub">New</span>`
      : '<span class="muted small">Has a photo</span>'

export function teamPage({ user, session, counts, team, pending, note }) {
  const n = team.length
  const btn = (i, action, label, disabled) =>
    `<form class="inline" method="post" action="/content/team/${i}/${action}">${csrfField(session)}<button class="btn ghost sm" type="submit"${disabled ? ' disabled' : ''}>${label}</button></form>`
  return wrap({ title: 'Team', user, session, counts }, `<div class="head"><div>${back}<h1>Team</h1><p class="muted">Shown on the About page, in this order.</p></div><a class="btn" href="/content/team/new">Add a person</a></div>
${noteHtml(note)}
<section class="box">${n ? `<table class="table"><thead><tr><th>Photo</th><th>Person</th><th>Order</th></tr></thead><tbody>
${team.map((m, i) => `<tr><td>${photoCell(m, pending)}</td><td><a class="row" href="/content/team/${i}">${esc(m.name)}</a><span class="muted small sub">${esc(m.position)}</span></td>
<td><div class="actions">${btn(i, 'up', 'Up', i === 0)}${btn(i, 'down', 'Down', i === n - 1)}</div></td></tr>`).join('\n')}
</tbody></table>` : '<p class="empty">No one yet. The About page shows no team section while this is empty.</p>'}</section>`)
}

export function memberPage({ user, session, counts, index, member, errors, pending, note }) {
  const err = errOf(errors)
  const m = member || {}
  const isNew = index == null
  const action = isNew ? '/content/team/new' : `/content/team/${index}`
  return wrap({ title: isNew ? 'Add a person' : m.name || 'Team member', user, session, counts }, `<div class="head"><div><p class="small"><a href="/content/team">← Team</a></p><h1>${isNew ? 'Add a person' : esc(m.name || 'Team member')}</h1></div></div>
${noteHtml(note)}
<section class="box"><form class="stack" method="post" action="${action}" enctype="multipart/form-data">${csrfField(session)}
  <div class="fld"><label for="name">Name</label><input id="name" name="name" type="text" required maxlength="100" value="${esc(m.name || '')}">${err('name')}</div>
  <div class="fld"><label for="position">Position</label><input id="position" name="position" type="text" required maxlength="100" value="${esc(m.position || '')}">${err('position')}</div>
  <div class="fld"><label for="bio">Short bio <span class="opt">optional</span></label><textarea id="bio" name="bio" rows="5" maxlength="900">${esc(m.bio || '')}</textarea><small>Two or three sentences.</small></div>
  <div class="fld"><label for="links">Links <span class="opt">optional</span></label><textarea id="links" name="links" rows="2" maxlength="1000" spellcheck="false">${esc((m.links || []).join('\n'))}</textarea><small>One per line, e.g. their LinkedIn profile.</small>${err('links')}</div>
  <div class="fld"><label for="photo">Photo <span class="opt">optional</span></label>
    ${m.photo ? `<p class="small">${pending.has(m.photo) ? `<img class="face" src="/content/photo/${encodeURIComponent(m.photo)}" alt="" width="48" height="48"> New photo, not published yet.` : 'Has a photo on the site. Choose a new one below to replace it.'}</p>` : ''}
    <input id="photo" name="photo" type="file" accept="image/webp,image/jpeg,image/png">
    <small>Square, at least 240 by 240 pixels. WebP, JPEG or PNG, up to 600 KB.</small>${err('photo')}</div>
  ${m.photo ? '<label class="check"><input type="checkbox" name="no_photo" value="1"> Remove the photo</label>' : ''}
  <div class="actions"><button class="btn" type="submit">${isNew ? 'Add to the team' : 'Save draft'}</button><a class="btn ghost" href="/content/team">Cancel</a></div>
</form></section>
${isNew ? '' : `<section class="box"><h2>Remove</h2><p class="muted small">Takes ${esc(m.name || 'them')} off the About page when the change is published.</p>
<form method="post" action="/content/team/${index}/remove">${csrfField(session)}<button class="btn danger sm" type="submit">Remove from the team</button></form></section>`}`)
}
