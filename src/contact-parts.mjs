// Company and contact pieces the footer and the Contact page share: locations, grouped emails
// and phones, and social icons. Facts come from content/site.json through backend/lib/company.mjs.
import { contactsOf, placeOf, mainLocation, socialOf, telOf, GROUPS } from '../backend/lib/company.mjs'

const e = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export const locId = (l) => `office-${l.id}`
const link = (x) => x.type === 'email'
  ? `<a href="mailto:${e(x.value)}">${e(x.value)}</a>`
  : `<a href="tel:${e(telOf(x.value))}">${e(x.value)}</a>`

// One icon per social link, in the order the admin lists them.
export function socialIcons(F, cls = 'socials') {
  const items = (F.socials || []).map((s) => ({ s, p: socialOf(s.platform) })).filter(({ p }) => p)
  if (!items.length) return ''
  return `<div class="${cls}">${items.map(({ s, p }) =>
    `<a class="soc" href="${e(s.url)}" rel="noopener noreferrer" aria-label="${e(p.label)}" title="${e(p.label)}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="${e(p.path)}"/></svg></a>`).join('')}</div>`
}

// Contacts that belong to every location, or to the main one.
const forMain = (F, q) => {
  const main = mainLocation(F)
  return contactsOf(F, q).filter((x) => x.at == null || (main && x.at === main.id))
}

// The footer's "Get in touch" column.
export function footerContact(F, L) {
  const locs = [...(F.locations || [])].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0))
  const emails = forMain(F, { group: 'general', type: 'email' }).slice(0, 2)
  const phones = forMain(F, { group: 'general', type: 'phone' }).slice(0, 3)
  const lines = []
  if (locs.length > 1) {
    lines.push(`<b class="foot-name">${e(F.generalName || F.company)}</b>`)
    lines.push(`<p class="foot-locs">${locs.map((l) => `<a href="${L('contact/')}#${locId(l)}">${e(placeOf(l, true))}</a>`).join('<span class="sep" aria-hidden="true">|</span>')}</p>`)
  } else if (locs.length === 1) {
    lines.push(`<b class="foot-name">${e(locs[0].legalName || F.company)}</b>`)
    if (locs[0].city) lines.push(`<span>${e(locs[0].city)}</span>`)
  }
  for (const x of emails.length ? emails : contactsOf(F, { type: 'email' }).slice(0, 1)) lines.push(link(x))
  for (const x of phones) lines.push(link(x))
  lines.push(socialIcons(F))
  return lines.filter(Boolean).join('\n      ')
}

// Emails and phones grouped as Sales, Support and General inquiries.
function groups(list, heading = 'h3') {
  return Object.entries(GROUPS).map(([g, label]) => {
    const rows = list.filter((x) => x.group === g)
    if (!rows.length) return ''
    return `<div class="ci-group"><${heading} class="ci-h">${e(label)}</${heading}>${rows.map(link).join('')}</div>`
  }).join('')
}

const addressLines = (l) => [
  l.address,
  [l.city, [l.state, l.zip].filter(Boolean).join(' ')].filter(Boolean).join(', '),
  l.country,
].filter(Boolean).map(e).join('<br>')

// Left of the "Book a demo" form. With one location it holds the office too; with more, each
// office gets its own card under the form (see locationCards).
export function contactAside(F) {
  const locs = F.locations || []
  const single = locs.length <= 1
  const list = single ? contactsOf(F) : contactsOf(F).filter((x) => x.at == null)
  const office = single && locs[0]
    ? `<div class="ci-group"><h3 class="ci-h">Office</h3><p><b>${e(locs[0].legalName || F.company)}</b><br>${addressLines(locs[0])}</p></div>` : ''
  const hours = F.hours ? `<div class="ci-group"><h3 class="ci-h">Hours</h3><p>${e(F.hours)}</p></div>` : ''
  const social = socialIcons(F, 'socials socials-dark')
  return `<aside class="contact-info" aria-label="Contact details">
      <h2>Reach us directly</h2>
      ${groups(list)}${office}${hours}${social ? `<div class="ci-group"><h3 class="ci-h">Follow us</h3>${social}</div>` : ''}
    </aside>`
}

export function locationCards(F) {
  const locs = [...(F.locations || [])].sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0))
  if (locs.length <= 1) return ''
  return `<section class="sec sec-locs">
  <div class="wrap">
    <h2 class="locs-title">Our offices</h2>
    <div class="locs">${locs.map((l) => `
      <article class="loc" id="${locId(l)}">
        <p class="loc-tag">${l.main ? 'Main office' : 'Office'}</p>
        <h3>${e(l.name || placeOf(l))}</h3>
        <p><b>${e(l.legalName || F.company)}</b><br>${addressLines(l)}</p>
        ${groups(contactsOf(F, { at: l.id }), 'h4')}
      </article>`).join('')}
    </div>
  </div>
</section>`
}

// The home page's closing block: the main email, phone and office, each under a small label.
export function quickContact(F) {
  const email = forMain(F, { group: 'general', type: 'email' })[0] || contactsOf(F, { type: 'email' })[0]
  const phone = forMain(F, { group: 'general', type: 'phone' })[0] || contactsOf(F, { type: 'phone' })[0]
  const main = mainLocation(F) || (F.locations || [])[0]
  const rows = [
    phone ? ['Phone', link(phone)] : null,
    email ? ['Email', link(email)] : null,
    main ? ['Office', e(placeOf(main, true))] : null,
  ].filter(Boolean)
  return rows.length ? `<dl class="quick">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''
}
