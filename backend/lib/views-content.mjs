// Admin screens for the site's content (step 3). No scripts; every value goes through esc().
import { esc } from './http.mjs'
import { shell, csrfField, noteHtml, formatTime as fmt } from './views.mjs'
import { SECTIONS, PRODUCTS, MAX_USE_CASES } from './content.mjs'
import { COUNTRIES, STATES, GROUPS, TYPES, SOCIALS, MAX_LOCATIONS, placeOf, normalize } from './company.mjs'
import { ICONS, iconSvg } from './icons.mjs'
import { MAX_STATS, MAX_VALUES } from './about.mjs'
import { ROLES, roleOf, stationOf } from './team.mjs'
import { LEGAL, MAX_FAQS, legalOf, faqsOf } from './otherpages.mjs'
import { KINDS, STATUSES, MAX_ATTRS, MAX_LINES, offeringsOf, pathOf, isCore } from './offerings.mjs'

const back = '<p class="small"><a href="/content">← Site content</a></p>'
const wrap = (o, body) => shell({ ...o, active: 'content', body })
const errOf = (errors) => (k) => (errors?.[k] ? `<span class="err">${esc(errors[k])}</span>` : '')

export function contentHome({ user, session, counts, configured, state, changes, problems, canPublish, canAbout, canOther, last, deploy, note }) {
  if (!configured) {
    return wrap({ title: 'Site content', user, session, counts }, `<div class="head"><div><h1>Site content</h1><p class="muted">Edit what ioxet.com says: company, locations, contact details, products and services, use cases and the team.</p></div></div>
${noteHtml(note)}
<section class="box"><h2>Publishing isn't set up yet</h2>
<p>The admin needs a GitHub key that can update the website's repository. It goes in the server's settings file, never here. The steps are in BACKEND.md under "Step 3".</p></section>`)
  }
  if (!state) {
    return wrap({ title: 'Site content', user, session, counts }, `<div class="head"><div><h1>Site content</h1><p class="muted">Edit what ioxet.com says: company, locations, contact details, products and services, use cases and the team.</p></div></div>
${noteHtml(note)}
<section class="box"><h2>Start editing</h2><p>This reads the content that is live on ioxet.com now, so your changes start from it.</p>
<form method="post" action="/content/load">${csrfField(session)}<button class="btn" type="submit">Load the live content</button></form></section>`)
  }
  const draft = normalize(JSON.parse(state.draft))
  const nl = draft.locations.length, nc = draft.contacts.length, ns = draft.socials.length
  const filledCases = (draft.useCases || []).filter((u) => u.automated && u.result).length
  const tiles = [
    ['company', 'Company and locations', nl ? `${draft.generalName || 'No name'}: ${nl} location${nl === 1 ? '' : 's'}` : 'No location yet'],
    ['contacts', 'Emails and phones', nc ? `${nc} contact${nc === 1 ? '' : 's'}` : 'None yet'],
    ['social', 'Social media', ns ? `${ns} link${ns === 1 ? '' : 's'}` : 'None yet'],
    ...(canAbout ? [['about', 'About page', draft.about ? 'Edited here' : 'Shows the standard text']] : []),
    ['offerings', 'Products and Services', offeringsSummary(draft)],
    ['calculator', 'Savings calculator', draft.amigaaMonthlyPrice ? `Amigaa at NPR ${Number(draft.amigaaMonthlyPrice).toLocaleString('en-US')} a month` : 'No price yet'],
    ['use-cases', 'Use cases', filledCases ? `${filledCases} shown on the site` : 'None yet: the section is hidden'],
    ['team', 'Team', `${(draft.team || []).length} people`],
    ...(canOther ? [['other', 'Other pages', `Terms, Privacy, ${faqsOf(draft).length} FAQ${faqsOf(draft).length === 1 ? '' : 's'}`]] : []),
  ]
  const deployLine = !last ? '' : `<p class="muted small">Last published ${esc(fmt(last.at))} by ${esc(last.username || '—')}. ${
    deploy == null ? '' : deploy.error ? esc(deploy.error)
      : !deploy.run ? 'The site update hasn\'t started yet.'
      : deploy.run.status !== 'completed' ? 'The site is updating now (about 2 minutes).'
      : deploy.run.conclusion === 'success' ? 'ioxet.com is updated.'
      : 'The site update failed. Nothing changed on ioxet.com; ask your developer to look at the deploy.'
  } <a href="/content">Check again</a></p>`
  return wrap({ title: 'Site content', user, session, counts }, `<div class="head"><div><h1>Site content</h1><p class="muted">Changes are saved as a draft. Nothing changes on ioxet.com until an admin presses Publish. Other pages have their own Publish, for admins and editors.</p></div></div>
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

export function teamPage({ user, session, counts, team, locations = [], pending, note }) {
  const n = team.length
  const many = locations.length > 1
  const btn = (i, action, label, disabled) =>
    `<form class="inline" method="post" action="/content/team/${i}/${action}">${csrfField(session)}<button class="btn ghost sm" type="submit"${disabled ? ' disabled' : ''}>${label}</button></form>`
  return wrap({ title: 'Team', user, session, counts }, `<div class="head"><div>${back}<h1>Team</h1><p class="muted">Shown on the About page. Leaders come first, with photo, bio and links; everyone marked General is listed after them with name, position and location only. Each group keeps this order.</p></div><a class="btn" href="/content/team/new">Add a person</a></div>
${noteHtml(note)}
<section class="box">${n ? `<table class="table"><thead><tr><th>Photo</th><th>Person</th><th>Role</th>${many ? '<th>Station</th>' : ''}<th>Order</th></tr></thead><tbody>
${team.map((m, i) => {
    const st = stationOf({ locations }, m)
    return `<tr><td>${photoCell(m, pending)}</td><td><a class="row" href="/content/team/${i}">${esc(m.name)}</a><span class="muted small sub">${esc(m.position)}</span></td>
<td><span class="pill${roleOf(m) === 'leader' ? '' : ' grey'}">${ROLES[roleOf(m)]}</span></td>${many ? `<td class="small">${st ? esc(placeOf(st)) : ''}</td>` : ''}
<td><div class="actions">${btn(i, 'up', 'Up', i === 0)}${btn(i, 'down', 'Down', i === n - 1)}</div></td></tr>`
  }).join('\n')}
</tbody></table>` : '<p class="empty">No one yet. The About page shows no team section while this is empty.</p>'}</section>`)
}

export function memberPage({ user, session, counts, index, member, locations = [], errors, pending, note }) {
  const err = errOf(errors)
  const m = member || {}
  const isNew = index == null
  const action = isNew ? '/content/team/new' : `/content/team/${index}`
  return wrap({ title: isNew ? 'Add a person' : m.name || 'Team member', user, session, counts }, `<div class="head"><div><p class="small"><a href="/content/team">← Team</a></p><h1>${isNew ? 'Add a person' : esc(m.name || 'Team member')}</h1></div></div>
${noteHtml(note)}
<section class="box"><form class="stack" method="post" action="${action}" enctype="multipart/form-data">${csrfField(session)}
  <div class="fld"><label for="name">Name</label><input id="name" name="name" type="text" required maxlength="100" value="${esc(m.name || '')}">${err('name')}</div>
  <div class="fld"><label for="position">Position</label><input id="position" name="position" type="text" required maxlength="100" value="${esc(m.position || '')}">${err('position')}</div>
  <fieldset class="choice"><legend>Role</legend>
    <div class="marks">${Object.entries(ROLES).map(([k, label]) => `<label class="check"><input type="radio" name="role" value="${k}"${roleOf(m) === k ? ' checked' : ''}> ${label}</label>`).join('')}</div>
    <small>Leaders show with photo, bio and links. General shows name, position and location only.</small>
  </fieldset>
  ${stationField(m, locations)}
  <div class="fld"><label for="bio">Short bio <span class="opt">optional, Leaders only</span></label><textarea id="bio" name="bio" rows="5" maxlength="900">${esc(m.bio || '')}</textarea><small>Two or three sentences.</small></div>
  <div class="fld"><label for="links">Links <span class="opt">optional, Leaders only</span></label><textarea id="links" name="links" rows="2" maxlength="1000" spellcheck="false">${esc((m.links || []).join('\n'))}</textarea><small>One per line, e.g. their LinkedIn profile. LinkedIn, X, GitHub and other known sites show as icons.</small>${err('links')}</div>
  <div class="fld"><label for="photo">Photo <span class="opt">optional, Leaders only</span></label>
    ${m.photo ? `<p class="small">${pending.has(m.photo) ? `<img class="face" src="/content/photo/${encodeURIComponent(m.photo)}" alt="" width="48" height="48"> New photo, not published yet.` : 'Has a photo on the site. Choose a new one below to replace it.'}</p>` : ''}
    <input id="photo" name="photo" type="file" accept="image/webp,image/jpeg,image/png">
    <small>Square, at least 240 by 240 pixels. WebP, JPEG or PNG, up to 600 KB.</small>${err('photo')}</div>
  ${m.photo ? '<label class="check"><input type="checkbox" name="no_photo" value="1"> Remove the photo</label>' : ''}
  <div class="actions"><button class="btn" type="submit">${isNew ? 'Add to the team' : 'Save draft'}</button><a class="btn ghost" href="/content/team">Cancel</a></div>
</form></section>
${isNew ? '' : `<section class="box"><h2>Remove</h2><p class="muted small">Takes ${esc(m.name || 'them')} off the About page when the change is published.</p>
<form method="post" action="/content/team/${index}/remove">${csrfField(session)}<button class="btn danger sm" type="submit">Remove from the team</button></form></section>`}`)
}

// Which office the person works from. Shown only when there is more than one; the main one is
// chosen until someone picks another, and stays the default when new offices are added later.
function stationField(m, locations) {
  if (locations.length < 2) return ''
  const current = stationOf({ locations }, m)
  const sorted = [...locations].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0))
  return `<div class="fld"><label for="station">Station</label><select id="station" name="station">${sorted.map((l) =>
    `<option value="${esc(l.id)}"${current && current.id === l.id ? ' selected' : ''}>${esc(placeOf(l) || l.name || 'Office')}${l.main ? ' (main)' : ''}</option>`).join('')}</select><small>The office they work from. Shown with their name on the site.</small></div>`
}

// ---------- company and contact ----------

const opt = (value, label, current) => `<option value="${esc(value)}"${value === current ? ' selected' : ''}>${esc(label)}</option>`
const stateOptions = (current) => `<option value="">—</option>${Object.entries(STATES).map(([country, list]) =>
  `<optgroup label="${esc(country)}">${list.map((s) => opt(s, s, current)).join('')}</optgroup>`).join('')}`

function locationFieldset(l, i, isNew, errors) {
  const n = `loc${i}`
  const listed = l.country && STATES[l.country]
  return `<fieldset class="choice loc${l.main ? ' main' : ''}"><legend>${isNew ? 'Add a location' : esc(l.name || l.city || `Location ${i + 1}`)}</legend>
  <input type="hidden" name="${n}_id" value="${esc(l.id || '')}">
  ${isNew ? '<p class="small muted">Leave this empty unless you are adding a location.</p>' : ''}
  <div class="grid2">
    <div class="fld"><label for="${n}_legalName">Legal company name</label><input id="${n}_legalName" name="${n}_legalName" type="text" maxlength="120" value="${esc(l.legalName || '')}"><small>e.g. IOXET Labs Pvt. Ltd.</small></div>
    <div class="fld"><label for="${n}_name">Name <span class="opt">optional</span></label><input id="${n}_name" name="${n}_name" type="text" maxlength="80" value="${esc(l.name || '')}"><small>e.g. Corporate Office</small></div>
  </div>
  <div class="grid2">
    <div class="fld"><label for="${n}_country">Country</label><select id="${n}_country" name="${n}_country"><option value="">Choose a country</option>${COUNTRIES.map((c) => opt(c, c, l.country)).join('')}</select></div>
    <div class="fld"><label for="${n}_city">City</label><input id="${n}_city" name="${n}_city" type="text" maxlength="80" value="${esc(l.city || '')}"></div>
  </div>
  <div class="grid2">
    <div class="fld"><label for="${n}_state">State or province <span class="opt">Nepal and the US</span></label><select id="${n}_state" name="${n}_state">${stateOptions(listed ? l.state : null)}</select></div>
    <div class="fld"><label for="${n}_stateOther">State or region <span class="opt">other countries</span></label><input id="${n}_stateOther" name="${n}_stateOther" type="text" maxlength="80" value="${esc(listed ? (l.stateOther || '') : (l.state || l.stateOther || ''))}"></div>
  </div>
  <div class="grid2">
    <div class="fld"><label for="${n}_address">Address <span class="opt">optional</span></label><input id="${n}_address" name="${n}_address" type="text" maxlength="200" value="${esc(l.address || '')}"><small>Street and area, e.g. Hattiban, Lalitpur-15</small></div>
    <div class="fld"><label for="${n}_zip">Zip or postal code <span class="opt">optional</span></label><input id="${n}_zip" name="${n}_zip" type="text" maxlength="20" value="${esc(l.zip || '')}"></div>
  </div>
  <div class="marks">
    <label class="check"><input type="radio" name="main" value="${i}"${l.main ? ' checked' : ''}> Main location</label>
    ${isNew ? '' : `<label class="check"><input type="checkbox" name="${n}_remove" value="1"${l.remove ? ' checked' : ''}> Remove this location</label>`}
  </div>
  ${errors?.[n] ? `<span class="err">${esc(errors[n])}</span>` : ''}
</fieldset>`
}

export function companyPage({ user, session, counts, values, locations, errors, note }) {
  const err = errOf(errors)
  const v = values || {}
  const field = (k, label, hint, max = 80) => `<div class="fld"><label for="${k}">${esc(label)}</label><input id="${k}" name="${k}" type="text" maxlength="${max}" value="${esc(v[k] || '')}">${hint ? `<small>${esc(hint)}</small>` : ''}${err(k)}</div>`
  const n = locations.length
  return wrap({ title: 'Company and locations', user, session, counts }, `<div class="head"><div>${back}<h1>Company and locations</h1><p class="muted">Shown in the footer of every page, on About and on Contact.</p></div></div>
${noteHtml(note)}
<form class="stack wide" method="post" action="/content/company">${csrfField(session)}<input type="hidden" name="count" value="${n}">
<section class="box"><h2>General info</h2><div class="stack">
  <div class="grid2">${field('generalName', 'General name', 'e.g. IOXET. The footer shows it when there is more than one location.')}${field('founded', 'Year founded', '', 20)}</div>
  <div class="fld"><label for="description">Brief description <span class="opt">optional</span></label><textarea id="description" name="description" rows="3" maxlength="400">${esc(v.description || '')}</textarea><small>Shown in the footer under the logo. One or two sentences.</small></div>
  <div class="grid2">${field('teamSize', 'Team size', 'As shown on About, e.g. 13+', 20)}${field('hours', 'Office hours', 'e.g. Sunday to Friday, 9 AM to 6 PM', 120)}</div>
</div></section>
<section class="box"><h2>Locations</h2><p class="muted small">The main location comes first on the site. With one location the footer shows its legal name and city; with more, it shows the general name and each city, linked to the Contact page.</p>
${err('locations')}
<div class="stack wide">${locations.map((l, i) => locationFieldset(l, i, false, errors)).join('\n')}
${n < MAX_LOCATIONS ? locationFieldset({}, n, true, errors) : ''}</div></section>
<div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content">Cancel</a></div>
</form>`)
}

const BLANK_ROWS = 3

export function contactsPage({ user, session, counts, list, locations, errors, note }) {
  const rows = [...list, ...Array.from({ length: BLANK_ROWS }, () => ({}))]
  const many = locations.length > 1
  const row = (x, i) => `<div class="crow">
  <label class="vh" for="c${i}_type">Type</label><select id="c${i}_type" name="c${i}_type">${Object.entries(TYPES).map(([k, l]) => opt(k, l, x.type)).join('')}</select>
  <label class="vh" for="c${i}_group">Group</label><select id="c${i}_group" name="c${i}_group">${Object.entries(GROUPS).map(([k, l]) => opt(k, l, x.group)).join('')}</select>
  <label class="vh" for="c${i}_value">Email or phone</label><input id="c${i}_value" name="c${i}_value" type="text" maxlength="120" value="${esc(x.value || '')}"${x.value ? '' : ' placeholder="Add an email or phone"'}>
  ${many ? `<label class="vh" for="c${i}_at">Location</label><select id="c${i}_at" name="c${i}_at">${opt('', 'All locations', x.at || '')}${locations.map((l) => opt(l.id, l.name || placeOf(l), x.at)).join('')}</select>` : '<span class="muted small">All locations</span>'}
  ${x.value ? `<label class="check"><input type="checkbox" name="c${i}_remove" value="1"> Remove</label>` : '<span></span>'}
  ${errors?.[i] != null ? `<span class="err">${esc(errors[i])}</span>` : ''}
</div>`
  return wrap({ title: 'Emails and phones', user, session, counts }, `<div class="head"><div>${back}<h1>Emails and phones</h1><p class="muted">Shown on the Contact page next to the "Book a demo" form, grouped as below. The footer shows the general inquiries email and phone.</p></div></div>
${noteHtml(note)}
<section class="box"><form class="stack wide" method="post" action="/content/contacts">${csrfField(session)}<input type="hidden" name="rows" value="${rows.length}">
${errors?.all ? `<span class="err">${esc(errors.all)}</span>` : ''}
<div class="rowhead"><span>Type</span><span>Group</span><span>Email or phone</span><span>Location</span><span></span></div>
${rows.map(row).join('\n')}
<p class="small muted">Fill in an empty row to add one. Save, and new empty rows appear for more.</p>
<div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content">Cancel</a></div>
</form></section>`)
}

export function socialsPage({ user, session, counts, list, errors, note }) {
  const rows = [...list, ...Array.from({ length: BLANK_ROWS }, () => ({}))]
  const row = (s, i) => `<div class="srow">
  <label class="vh" for="s${i}_platform">Platform</label><select id="s${i}_platform" name="s${i}_platform">${SOCIALS.map((p) => opt(p.key, p.label, s.platform)).join('')}</select>
  <label class="vh" for="s${i}_url">Link</label><input id="s${i}_url" name="s${i}_url" type="url" maxlength="300" spellcheck="false" value="${esc(s.url || '')}"${s.url ? '' : ' placeholder="https://"'}>
  ${s.url ? `<label class="check"><input type="checkbox" name="s${i}_remove" value="1"> Remove</label>` : '<span></span>'}
  ${errors?.[i] != null ? `<span class="err">${esc(errors[i])}</span>` : ''}
</div>`
  return wrap({ title: 'Social media', user, session, counts }, `<div class="head"><div>${back}<h1>Social media</h1><p class="muted">Shown as icons, in this order, in the footer and on the Contact page.</p></div></div>
${noteHtml(note)}
<section class="box"><form class="stack wide" method="post" action="/content/social">${csrfField(session)}<input type="hidden" name="rows" value="${rows.length}">
${errors?.all ? `<span class="err">${esc(errors.all)}</span>` : ''}
<div class="rowhead s"><span>Platform</span><span>Link</span><span></span></div>
${rows.map(row).join('\n')}
<p class="small muted">Fill in an empty row to add one. Each link has to be on the platform's own site.</p>
<div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content">Cancel</a></div>
</form></section>`)
}

// ---------- About page (admins only) ----------

// A row's icon: the current one, and a grid of all icons to pick from (radio buttons, no script).
function iconPicker(name, current, label) {
  return `<details class="ipk"><summary><span class="ipk-cur">${current ? iconSvg(current) : '<span class="small muted">No icon</span>'}</span><span class="small">Change icon</span></summary>
<div class="ipick" role="radiogroup" aria-label="${esc(label)}">
<label title="No icon"><input type="radio" name="${name}" value=""${current ? '' : ' checked'}><span class="small muted">None</span></label>
${Object.entries(ICONS).map(([k, v]) => `<label title="${esc(v.label)}"><input type="radio" name="${name}" value="${k}"${k === current ? ' checked' : ''}>${v.svg}<span class="vh">${esc(v.label)}</span></label>`).join('')}
</div></details>`
}

function pictureField(k, label, image, pending, err) {
  return `<div class="fld"><label for="${k}_image">${esc(label)} <span class="opt">optional</span></label>
    ${image ? `<p class="small">${pending.has(image) ? `<img class="pic" src="/content/photo/${encodeURIComponent(image)}" alt="" width="160" height="100"> New picture, not published yet.` : 'Has a picture on the site. Choose a new one below to replace it.'}</p>` : ''}
    <input id="${k}_image" name="${k}_image" type="file" accept="image/webp,image/jpeg,image/png">
    <small>Landscape, about 1600 by 1000 pixels; the site shows it at 16:10. WebP, JPEG or PNG, up to 1 MB.</small>${err(`${k}_image`)}
    ${image ? `<label class="check"><input type="checkbox" name="${k}_no_image" value="1"> Remove the picture</label>` : ''}</div>`
}

export function aboutPage({ user, session, counts, about, edited, errors, pending, note }) {
  const err = errOf(errors)
  const a = about
  const text = (k, label, v, max, hint = '', opt = false) => `<div class="fld"><label for="${k}">${esc(label)}${opt ? ' <span class="opt">optional</span>' : ''}</label><input id="${k}" name="${k}" type="text" maxlength="${max}" value="${esc(v || '')}">${hint ? `<small>${esc(hint)}</small>` : ''}${err(k)}</div>`
  const long = (k, label, v, max, rows = 3, hint = '') => `<div class="fld"><label for="${k}">${esc(label)}</label><textarea id="${k}" name="${k}" rows="${rows}" maxlength="${max}">${esc(v || '')}</textarea>${hint ? `<small>${esc(hint)}</small>` : ''}${err(k)}</div>`

  const stats = Array.from({ length: MAX_STATS }, (_, i) => a.stats[i] || {})
  const statRow = (x, i) => `<fieldset class="choice arow"><legend>Stat ${i + 1}</legend>
  <div class="arow-in">${iconPicker(`st${i}_icon`, x.icon, `Icon for stat ${i + 1}`)}
  <div class="grid2">
    <div class="fld"><label for="st${i}_label">Header</label><input id="st${i}_label" name="st${i}_label" type="text" maxlength="40" value="${esc(x.label || '')}"><small>e.g. Founded</small></div>
    <div class="fld"><label for="st${i}_value">Content</label><input id="st${i}_value" name="st${i}_value" type="text" maxlength="24" value="${esc(x.value || '')}"><small>e.g. 2025</small></div>
  </div></div>
  ${x.label || x.value ? `<label class="check"><input type="checkbox" name="st${i}_remove" value="1"> Remove this stat</label>` : ''}
  ${err(`st${x.row ?? i}`)}
</fieldset>`

  const items = a.values.items || []
  const vrows = Math.min(items.length + 2, MAX_VALUES)
  const valueRows = Array.from({ length: vrows }, (_, i) => items[i] || {})
  const valueRow = (x, i) => `<fieldset class="choice arow"><legend>${x.title ? esc(x.title) : 'Add a value'}</legend>
  <div class="arow-in">${iconPicker(`va${i}_icon`, x.icon, `Icon for value ${i + 1}`)}
  <div class="stack">
    <div class="fld"><label for="va${i}_title">Title</label><input id="va${i}_title" name="va${i}_title" type="text" maxlength="60" value="${esc(x.title || '')}"></div>
    <div class="fld"><label for="va${i}_text">Text</label><textarea id="va${i}_text" name="va${i}_text" rows="2" maxlength="300">${esc(x.text || '')}</textarea></div>
  </div></div>
  ${x.title || x.text ? `<label class="check"><input type="checkbox" name="va${i}_remove" value="1"> Remove this value</label>` : ''}
  ${err(`va${x.row ?? i}`)}
</fieldset>`

  return wrap({ title: 'About page', user, session, counts }, `<div class="head"><div>${back}<h1>About page</h1><p class="muted">Only admins can change this page. ${edited === false ? 'It shows the standard text now; saving here makes this the page\'s own text.' : ''}</p></div></div>
${noteHtml(note)}
<form class="stack wide" method="post" action="/content/about" enctype="multipart/form-data">${csrfField(session)}<input type="hidden" name="vrows" value="${vrows}">
<section class="box"><h2>Top section</h2><div class="stack">
  ${text('hero_kicker', 'Small label above the heading', a.hero.kicker, 40, 'e.g. About', true)}
  ${text('hero_heading', 'Heading', a.hero.heading, 120)}
  ${long('hero_lead', 'Introduction', a.hero.lead, 500, 3)}
</div></section>
<section class="box"><h2>Stats</h2><p class="muted small">Up to ${MAX_STATS}, shown in this order under the top section. Leave a row empty to leave it out. These no longer follow "Year founded" and "Team size" from Company and locations once you save here.</p>
<div class="stack wide">${stats.map(statRow).join('\n')}</div></section>
<section class="box"><h2>Mission</h2><div class="stack">
  ${text('mission_heading', 'Heading', a.mission.heading, 120)}
  ${long('mission_text', 'Text', a.mission.text, 600, 3)}
  ${pictureField('mission', 'Picture', a.mission.image, pending, err)}
</div></section>
<section class="box"><h2>Vision</h2><div class="stack">
  ${text('vision_heading', 'Heading', a.vision.heading, 120)}
  ${long('vision_text', 'Text', a.vision.text, 600, 3)}
  ${pictureField('vision', 'Picture', a.vision.image, pending, err)}
</div></section>
<section class="box"><h2>Core values</h2><div class="stack">
  ${text('values_heading', 'Section heading', a.values.heading, 120)}
  ${long('values_intro', 'Section introduction', a.values.intro, 300, 2)}
  <p class="muted small">Up to ${MAX_VALUES} values. Fill in an empty one to add it; save, and more empty ones appear.</p>
  <div class="stack wide">${valueRows.map(valueRow).join('\n')}</div>
</div></section>
<div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content">Cancel</a></div>
</form>`)
}

// ---------- other pages: Terms, Privacy, FAQs ----------

const backOther = '<p class="small"><a href="/content/other">← Other pages</a></p>'

export function otherPagesPage({ user, session, counts, draft, changes, configured, note }) {
  const faqs = faqsOf(draft)
  const rows = [
    ...Object.entries(LEGAL).map(([k, p]) => {
      const page = legalOf(draft, k)
      return [`/content/other/${k}`, p.label, `ioxet.com/${p.path}`, draft.pages?.[k] ? (page.updated ? `Last updated ${page.updated}` : 'Edited here') : 'Text from the old site']
    }),
    ['/content/other/faqs', 'FAQs', faqs.length ? 'ioxet.com/faq/' : 'Hidden until there is a question', `${faqs.length} question${faqs.length === 1 ? '' : 's'}`],
  ]
  return wrap({ title: 'Other pages', user, session, counts }, `<div class="head"><div>${back}<h1>Other pages</h1><p class="muted">Linked at the bottom right of every page on ioxet.com, next to the copyright line, with the Sitemap. The Sitemap page lists the site's pages by itself, so it has nothing to edit. Admins and editors can change and publish these.</p></div></div>
${noteHtml(note)}
<section class="box"><table class="table"><thead><tr><th>Page</th><th>Address</th><th>Status</th></tr></thead><tbody>
${rows.map(([href, label, where, status]) => `<tr><td><a class="row" href="${href}">${esc(label)}</a></td><td class="small">${esc(where)}</td><td class="small">${esc(status)}</td></tr>`).join('\n')}
<tr><td>Sitemap</td><td class="small">ioxet.com/sitemap/</td><td class="small">Made on every publish</td></tr>
</tbody></table></section>
<section class="box"><h2>${changes.length ? `${changes.length} unpublished change${changes.length === 1 ? '' : 's'} here` : 'No unpublished changes here'}</h2>
${changes.length ? `<ul class="changes">${changes.map((c) => `<li>${esc(c.replace(/^Other pages: /, ''))}</li>`).join('')}</ul>` : '<p class="muted">These pages match what is live.</p>'}
${changes.length && configured ? `<form method="post" action="/content/other/publish">${csrfField(session)}
<p class="small muted">Publishes only these pages; other unpublished changes in Site content stay as drafts. ioxet.com updates in about 2 minutes.</p>
<button class="btn" type="submit">Publish other pages</button></form>` : ''}
</section>`)
}

const FORMAT_HELP = `<details class="small"><summary>How to format the text</summary>
<p>Leave an empty line between paragraphs.</p>
<ul class="changes"><li><code>## Heading</code> starts a heading, <code>### Smaller heading</code> a smaller one</li>
<li><code>- item</code> at the start of a line makes a list</li>
<li><code>**words**</code> shows the words in bold</li>
<li><code>[words](https://example.com)</code> makes a link. For a page of this site, write its path, e.g. <code>[Contact page](/contact/)</code></li></ul>
</details>`

export function legalPage({ user, session, counts, key, page, edited, errors, note }) {
  const err = errOf(errors)
  const p = page || {}
  const L = LEGAL[key]
  return wrap({ title: L.label, user, session, counts }, `<div class="head"><div>${backOther}<h1>${esc(L.label)}</h1><p class="muted">Shown at ioxet.com/${esc(L.path)}.${edited ? '' : ' This is the text from the old site; it stays as it is until you save a change.'} Saving a change to the title, intro or text sets "Last updated" to today.</p></div></div>
${noteHtml(note)}
<section class="box"><form class="stack wide" method="post" action="/content/other/${key}">${csrfField(session)}
  <div class="fld"><label for="title">Title</label><input id="title" name="title" type="text" required maxlength="100" value="${esc(p.title || '')}">${err('title')}</div>
  <div class="fld"><label for="intro">Intro <span class="opt">optional</span></label><textarea id="intro" name="intro" rows="2" maxlength="500">${esc(p.intro || '')}</textarea><small>One or two sentences under the title.</small></div>
  <div class="fld"><label for="body">Text</label><textarea id="body" name="body" class="mono" rows="28" maxlength="60000">${esc(p.body || '')}</textarea>${FORMAT_HELP}${err('body')}</div>
  <div class="grid2">
    <div class="fld"><label for="seo_title">Search title <span class="opt">optional</span></label><input id="seo_title" name="seo_title" type="text" maxlength="70" value="${esc(p.seoTitle || '')}"><small>What Google shows as the link. Leave empty for "${esc(p.title || L.label)} | IOXET Labs".</small></div>
    <div class="fld"><label for="seo_description">Search description <span class="opt">optional</span></label><input id="seo_description" name="seo_description" type="text" maxlength="160" value="${esc(p.seoDescription || '')}"><small>One sentence under the link in search results. Leave empty to use the intro.</small></div>
  </div>
  ${p.updated ? `<p class="small muted">Last updated ${esc(p.updated)}.</p>` : ''}
  <div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content/other">Cancel</a></div>
</form></section>`)
}

export function faqsPage({ user, session, counts, list, errors, note }) {
  const rows = Math.min(list.length + 3, MAX_FAQS + 3)
  const out = []
  for (let i = 0; i < rows; i++) {
    const f = list[i] || {}
    const isNew = i >= list.length
    out.push(`<fieldset class="choice case"><legend>${isNew ? 'Add a question' : `Question ${i + 1}`}</legend>
  <div class="fld"><label for="q${i}">Question</label><input id="q${i}" name="q${i}" type="text" maxlength="300" value="${esc(f.q || '')}"></div>
  <div class="fld"><label for="a${i}">Answer</label><textarea id="a${i}" name="a${i}" rows="3" maxlength="3000">${esc(f.a || '')}</textarea></div>
  <div class="marks"><label class="check">Order <input class="num" name="o${i}" type="text" inputmode="numeric" maxlength="3" size="3" value="${i + 1}"></label>${isNew ? '' : `<label class="check"><input type="checkbox" name="rm${i}" value="1"> Remove</label>`}</div>
  ${errors?.[f.row ?? i] ? `<span class="err">${esc(errors[f.row ?? i])}</span>` : ''}
</fieldset>`)
  }
  return wrap({ title: 'FAQs', user, session, counts }, `<div class="head"><div>${backOther}<h1>FAQs</h1><p class="muted">Questions and answers, shown at ioxet.com/faq/ in this order. The page and its link stay hidden while there are none. Change the order numbers to move a question. Answers use the same formatting as the Terms text: empty line between paragraphs, <code>- </code> for a list, <code>**bold**</code> and <code>[words](https://…)</code> links.</p></div></div>
${noteHtml(note)}
${errors?.all ? `<p class="note bad" role="status">${esc(errors.all)}</p>` : ''}
<section class="box"><form class="stack wide" method="post" action="/content/other/faqs">${csrfField(session)}<input type="hidden" name="rows" value="${rows}">
${out.join('\n')}
<div class="actions"><button class="btn" type="submit">Save draft</button><a class="btn ghost" href="/content/other">Cancel</a></div>
</form></section>`)
}

// ---------- Products and Services ----------

function offeringsSummary(draft) {
  const list = offeringsOf(draft)
  const n = (kind) => list.filter((o) => o.kind === kind && o.status === 'live').length
  const drafts = list.filter((o) => o.status !== 'live').length
  return `${n('product')} product${n('product') === 1 ? '' : 's'}, ${n('service')} service${n('service') === 1 ? '' : 's'} live${drafts ? `, ${drafts} draft${drafts === 1 ? '' : 's'}` : ''}`
}

export function offeringsPage({ user, session, counts, list, base = [], note }) {
  const btn = (o, action, label, disabled) =>
    `<form class="inline" method="post" action="/content/offerings/${esc(o.id)}/${action}">${csrfField(session)}<button class="btn ghost sm" type="submit"${disabled ? ' disabled' : ''}>${label}</button></form>`
  const table = (kind) => {
    const rows = list.filter((o) => o.kind === kind)
    if (!rows.length) return `<p class="empty">No ${kind === 'product' ? 'products' : 'services'} yet.</p>`
    return `<table class="table"><thead><tr><th>${KINDS[kind]}</th><th>Address</th><th>Status</th><th>Order</th></tr></thead><tbody>
${rows.map((o, i) => {
    const was = base.find((b) => b.id === o.id)
    const changed = !was || JSON.stringify(was) !== JSON.stringify(o)
    return `<tr><td><a class="row" href="/content/offerings/${esc(o.id)}">${esc(o.name)}</a><span class="muted small sub">${esc(o.oneLiner || '')}</span></td>
<td class="small">/${esc(pathOf(o))}</td>
<td>${o.status === 'live' ? '<span class="pill green">Live</span>' : '<span class="pill grey">Draft</span>'}${changed ? '<span class="muted small sub">Unpublished changes</span>' : ''}</td>
<td><div class="actions">${btn(o, 'up', 'Up', i === 0)}${btn(o, 'down', 'Down', i === rows.length - 1)}</div></td></tr>`
  }).join('\n')}
</tbody></table>`
  }
  return wrap({ title: 'Products and Services', user, session, counts }, `<div class="head"><div>${back}<h1>Products and Services</h1><p class="muted">Live products appear in the Products menu and each gets its own page. Live services appear in the Services menu and on the Services page. Drafts stay here until you set them to Live. Nothing changes on ioxet.com until an admin publishes.</p></div><a class="btn" href="/content/offerings/new">Add</a></div>
${noteHtml(note)}
<section class="box"><h2>Products</h2>${table('product')}</section>
<section class="box"><h2>Services</h2>${table('service')}</section>`)
}

const linesOf = (a) => (a || []).join('\n')

export function offeringPage({ user, session, counts, item, isNew, errors, note }) {
  const err = errOf(errors)
  const o = item || { kind: 'product', status: 'draft', attributes: [] }
  const core = isCore(o)
  const action = isNew ? '/content/offerings/new' : `/content/offerings/${esc(o.id)}`
  const field = (id, label, value, { max = 300, type = 'text', opt = true, hint = '' } = {}) =>
    `<div class="fld"><label for="${id}">${label}${opt ? ' <span class="opt">optional</span>' : ''}</label><input id="${id}" name="${id}" type="${type}" maxlength="${max}"${opt ? '' : ' required'} value="${esc(value || '')}">${hint ? `<small>${hint}</small>` : ''}${err(id)}</div>`
  const area = (id, label, value, rows, { max = 4000, hint = '', mono = false } = {}) =>
    `<div class="fld"><label for="${id}">${label} <span class="opt">optional</span></label><textarea id="${id}" name="${id}" rows="${rows}" maxlength="${max}"${mono ? ' class="mono"' : ''}>${esc(value || '')}</textarea>${hint ? `<small>${hint}</small>` : ''}${err(id)}</div>`
  const attrs = [...(o.attributes || [])]
  const shownRows = Math.min(Math.max(attrs.length + 2, 3), MAX_ATTRS + 2)
  const attrRows = []
  for (let i = 0; i < shownRows; i++) {
    const a = attrs[i] || {}
    attrRows.push(`<div class="grid2"><div class="fld"><label for="attr_label${i}">Name</label><input id="attr_label${i}" name="attr_label${i}" type="text" maxlength="40" value="${esc(a.label || '')}"></div>
<div class="fld"><label for="attr_value${i}">Value</label><input id="attr_value${i}" name="attr_value${i}" type="text" maxlength="300" value="${esc(a.value || '')}"></div></div>${errors?.[`attr${i}`] ? `<span class="err">${esc(errors[`attr${i}`])}</span>` : ''}`)
  }
  const title = isNew ? 'Add a product or service' : o.name || 'Product or service'
  return wrap({ title, user, session, counts }, `<div class="head"><div><p class="small"><a href="/content/offerings">← Products and Services</a></p><h1>${esc(title)}</h1>${isNew ? '' : `<p class="muted">Shown at ioxet.com/${esc(pathOf(o))}${o.status === 'live' ? '' : ' once it is Live and published'}.</p>`}</div></div>
${noteHtml(note)}
<section class="box"><form class="stack wide" method="post" action="${action}">${csrfField(session)}
  ${core ? `<p class="small muted">${esc(o.name)} stays live at its address, because the home page is built around it.</p>` : `<fieldset class="choice"><legend>Type</legend>
    <div class="marks">${Object.entries(KINDS).map(([k, label]) => `<label class="check"><input type="radio" name="kind" value="${k}"${o.kind === k ? ' checked' : ''}> ${label}</label>`).join('')}</div>
    <small>Products go in the Products menu, at ioxet.com/address/. Services go in the Services menu, at ioxet.com/services/address/.</small>
  </fieldset>
  <fieldset class="choice"><legend>Status</legend>
    <div class="marks">${Object.entries(STATUSES).map(([k, label]) => `<label class="check"><input type="radio" name="status" value="${k}"${(o.status || 'draft') === k ? ' checked' : ''}> ${label}</label>`).join('')}</div>
    <small>Draft keeps it off the site. Live shows it once an admin publishes.</small>
  </fieldset>`}
  ${field('name', 'Name', o.name, { max: 80, opt: false })}
  ${core ? '' : field('slug', 'Web address', o.slug, { max: 60, hint: 'Made from the name when left empty: lowercase letters, numbers and hyphens. Changing it later breaks links people saved.' })}
  ${field('one_liner', 'Single-line description', o.oneLiner, { max: 220, opt: false, hint: 'Shown under the name on its page and on the Products or Services page.' })}
  <div class="fld"><label for="details">Detailed description <span class="opt">optional</span></label><textarea id="details" name="details" class="mono" rows="10" maxlength="20000">${esc(o.details || '')}</textarea>${FORMAT_HELP}${err('details')}</div>
  ${area('audience', 'Who it is for', o.audience, 2, { max: 600 })}
  <div class="grid2">
    ${field('external_url', 'External website', o.externalUrl, { type: 'url', hint: 'e.g. https://www.amigaa.com' })}
    ${field('signup_url', 'Registration link', o.signupUrl, { type: 'url', hint: 'Where people sign up or start for free.' })}
  </div>
  ${field('signin_url', 'Customer sign-in link', o.signinUrl, { type: 'url', hint: 'Shown as "Already a customer? Sign in".' })}
  ${area('features', 'Features, one per line', linesOf(o.features), 7, { hint: `Up to ${MAX_LINES}. Start a line with a short heading and a colon to give it a title, e.g. "Captures leads: Chats become leads for your team."` })}
  ${area('benefits', 'Benefits, one per line', linesOf(o.benefits), 4, { hint: `Up to ${MAX_LINES}. The same heading and colon works here.` })}
  <div class="grid2">
    ${field('data_storage', 'Where customer data is stored', o.dataStorage)}
    ${field('trial', 'Trial or pilot offer', o.trial, { max: 200, hint: 'e.g. Free 30-day pilot' })}
  </div>
  <fieldset class="choice"><legend>Attributes <span class="opt">optional</span></legend>
    <small>Any facts as a name and a value, e.g. "Works with" and "Website, WhatsApp, Messenger", or "Languages" and "English and Nepali". Up to ${MAX_ATTRS}. ${core ? 'The home page\'s pricing reads the attribute named "Price"' + (o.id === 'oneerp' ? ' and "Free start"' : '') + '.' : 'Clear both boxes to remove one.'}</small>
    ${attrRows.join('\n')}
    ${err('attrs')}
  </fieldset>
  <div class="grid2">
    ${field('seo_title', 'Search title', o.seoTitle, { max: 70, hint: `What Google shows as the link. Leave empty for "${esc(o.name || 'Name')} | IOXET Labs".` })}
    ${field('seo_description', 'Search description', o.seoDescription, { max: 160, hint: 'One sentence under the link. Leave empty to use the single-line description.' })}
  </div>
  <div class="actions"><button class="btn" type="submit">${isNew ? 'Add' : 'Save draft'}</button><a class="btn ghost" href="/content/offerings">Cancel</a></div>
</form></section>
${isNew || core ? '' : `<section class="box"><h2>Remove</h2><p class="muted small">Takes ${esc(o.name || 'it')} off the site when the change is published. To hide it for now, set it to Draft instead.</p>
<form method="post" action="/content/offerings/${esc(o.id)}/remove">${csrfField(session)}<button class="btn danger sm" type="submit">Remove</button></form></section>`}`)
}
