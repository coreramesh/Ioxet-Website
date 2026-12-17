// Company and contact content: general info, locations, contacts and social media.
// Used by the admin (to read and check its forms) and by the website's build (to show them),
// so both read content/site.json the same way. No dependencies.
import { SOCIALS } from './socials.mjs'

export { SOCIALS }

export const COUNTRIES = [
  'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Antigua and Barbuda', 'Argentina', 'Armenia', 'Australia', 'Austria',
  'Azerbaijan', 'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia',
  'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi', 'Cabo Verde', 'Cambodia',
  'Cameroon', 'Canada', 'Central African Republic', 'Chad', 'Chile', 'China', 'Colombia', 'Comoros', 'Congo',
  'Congo (Democratic Republic)', 'Costa Rica', "Côte d'Ivoire", 'Croatia', 'Cuba', 'Cyprus', 'Czechia', 'Denmark', 'Djibouti',
  'Dominica', 'Dominican Republic', 'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini',
  'Ethiopia', 'Fiji', 'Finland', 'France', 'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala',
  'Guinea', 'Guinea-Bissau', 'Guyana', 'Haiti', 'Honduras', 'Hong Kong', 'Hungary', 'Iceland', 'India', 'Indonesia', 'Iran',
  'Iraq', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan', 'Jordan', 'Kazakhstan', 'Kenya', 'Kiribati', 'Kosovo', 'Kuwait',
  'Kyrgyzstan', 'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg', 'Macao',
  'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico',
  'Micronesia', 'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar', 'Namibia', 'Nauru', 'Nepal',
  'Netherlands', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'North Macedonia', 'Norway', 'Oman', 'Pakistan',
  'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Puerto Rico',
  'Qatar', 'Romania', 'Russia', 'Rwanda', 'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa',
  'San Marino', 'São Tomé and Príncipe', 'Saudi Arabia', 'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore',
  'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa', 'South Korea', 'South Sudan', 'Spain', 'Sri Lanka',
  'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria', 'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste', 'Togo',
  'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Türkiye', 'Turkmenistan', 'Tuvalu', 'Uganda', 'Ukraine', 'United Arab Emirates',
  'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan', 'Vanuatu', 'Vatican City', 'Venezuela', 'Vietnam', 'Yemen',
  'Zambia', 'Zimbabwe',
]

// The countries whose states or provinces the admin offers as a list. Others take free text.
export const STATES = {
  Nepal: ['Koshi', 'Madhesh', 'Bagmati', 'Gandaki', 'Lumbini', 'Karnali', 'Sudurpashchim'],
  'United States': [
    'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'District of Columbia',
    'Florida', 'Georgia', 'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine',
    'Maryland', 'Massachusetts', 'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada',
    'New Hampshire', 'New Jersey', 'New Mexico', 'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon',
    'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia',
    'Washington', 'West Virginia', 'Wisconsin', 'Wyoming',
  ],
}
// How the footer writes a country after a city ("Delaware, USA").
export const SHORT_COUNTRY = { 'United States': 'USA', 'United Kingdom': 'UK', 'United Arab Emirates': 'UAE' }

export const GROUPS = { general: 'General inquiries', sales: 'Sales', support: 'Support' }
export const TYPES = { email: 'Email', phone: 'Phone' }
export const MAX_LOCATIONS = 10
export const MAX_CONTACTS = 30
export const MAX_SOCIALS = 20

const LEGAL_DEFAULT = 'IOXET Labs Pvt. Ltd.'
const OLD_KEYS = ['email', 'phone', 'address', 'city', 'linkedin', 'facebook', 'x']

const blank = (v) => v == null || String(v).trim() === ''
const clean = (v, max = 300) => (blank(v) ? null : String(v).replace(/\s+/g, ' ').trim().slice(0, max))
export const isEmail = (v) => /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i.test(v)
export const isPhone = (v) => /^\+?[\d\s\-().]{6,24}$/.test(v) && (v.match(/\d/g) || []).length >= 7
export const telOf = (v) => String(v).replace(/[^+\d]/g, '')
const httpsUrl = (v) => {
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password ? u : null
  } catch {
    return null
  }
}
export const newId = () => 'l' + Math.random().toString(36).slice(2, 8)

// Content written before locations existed had one flat set of contact fields. This turns it
// into the current shape; current content comes back unchanged apart from dropping the old keys.
export function normalize(content) {
  const c = { ...(content || {}) }
  if (!Array.isArray(c.locations)) {
    let city = clean(c.city), country = null
    const m = city && city.match(/^(.*),\s*([^,]+)$/)
    if (m && COUNTRIES.includes(m[2].trim())) [city, country] = [m[1].trim() || null, m[2].trim()]
    c.locations = city || country || c.address
      ? [{ id: 'l1', legalName: LEGAL_DEFAULT, name: null, country, state: null, city, address: clean(c.address), zip: null, main: true }]
      : []
  }
  if (!Array.isArray(c.contacts)) {
    c.contacts = []
    if (!blank(c.email)) c.contacts.push({ type: 'email', group: 'general', value: clean(c.email), at: null })
    for (const p of String(c.phone || '').split(/[,;/]/).map((s) => s.trim()).filter(Boolean)) c.contacts.push({ type: 'phone', group: 'general', value: p, at: null })
  }
  if (!Array.isArray(c.socials)) {
    c.socials = [['linkedin', c.linkedin], ['facebook', c.facebook], ['x', c.x]].filter(([, u]) => !blank(u)).map(([platform, url]) => ({ platform, url }))
  }
  if (c.generalName === undefined) c.generalName = 'IOXET'
  if (c.description === undefined) c.description = null
  for (const k of OLD_KEYS) delete c[k]
  if (c.locations.length && !c.locations.some((l) => l.main)) c.locations[0] = { ...c.locations[0], main: true }
  return c
}

export const mainLocation = (c) => (c.locations || []).find((l) => l.main) || (c.locations || [])[0] || null
// "Lalitpur, Nepal" (long) or "Delaware, USA" (short), from what the location has.
export const placeOf = (l, short = false) =>
  [l.city || l.state, l.country && (short ? SHORT_COUNTRY[l.country] || l.country : l.country)].filter(Boolean).join(', ')
// Contacts for a group, those for every location first, then those for the given location.
export const contactsOf = (c, { group, type, at } = {}) =>
  (c.contacts || []).filter((x) => (!group || x.group === group) && (!type || x.type === type) && (at === undefined || x.at === at))
export const socialOf = (key) => SOCIALS.find((s) => s.key === key) || null

// ---------- admin forms ----------

// General info and locations, from one form. Location fieldsets are numbered loc0, loc1 …;
// the last is the empty "add a location" one. Returns the values and problems by field name.
export function readCompany(form, count) {
  const errors = {}
  const values = {
    generalName: clean(form.generalName, 80),
    description: blank(form.description) ? null : String(form.description).replace(/\r\n?/g, '\n').trim().slice(0, 400),
    founded: clean(form.founded, 20),
    teamSize: clean(form.teamSize, 20),
    hours: clean(form.hours, 120),
  }
  if (!values.generalName) errors.generalName = 'Add the name, e.g. IOXET.'
  const locations = []
  for (let i = 0; i <= count && i < MAX_LOCATIONS + 1; i++) {
    const g = (k) => form[`loc${i}_${k}`]
    const l = {
      id: /^[a-z0-9]{2,12}$/.test(g('id') || '') ? g('id') : newId(),
      legalName: clean(g('legalName'), 120),
      name: clean(g('name'), 80),
      country: COUNTRIES.includes(g('country')) ? g('country') : null,
      state: null,
      city: clean(g('city'), 80),
      address: clean(g('address'), 200),
      zip: clean(g('zip'), 20),
      main: form.main === String(i),
    }
    const pick = clean(g('state'), 80), typed = clean(g('stateOther'), 80)
    const isNew = i === count
    const empty = !l.legalName && !l.name && !l.city && !l.address && !l.zip && !pick && !typed
    if (g('remove') === '1' || (isNew && empty)) continue
    const e = []
    if (!l.legalName) e.push('Add the legal company name.')
    if (!l.country) e.push('Pick the country.')
    if (!l.city) e.push('Add the city.')
    const list = STATES[l.country]
    if (list) {
      if (pick && !list.includes(pick)) e.push(`Pick a ${l.country === 'Nepal' ? 'province of Nepal' : 'US state'} from the list.`)
      l.state = pick || null
      if (!pick && typed) e.push(`For ${l.country}, pick the ${l.country === 'Nepal' ? 'province' : 'state'} from the list instead of typing it.`)
    } else {
      if (pick) e.push('The list is for Nepal and the United States. Type the state or region in the box under it.')
      l.state = typed
    }
    if (l.zip && !/^[A-Za-z0-9][A-Za-z0-9 -]{1,11}$/.test(l.zip)) e.push('Check the zip or postal code.')
    if (e.length) errors[`loc${locations.length}`] = e.join(' ') // keyed by the row as shown again
    l.stateOther = typed // kept only to show the form again; dropped below
    locations.push(l)
  }
  if (!locations.length) errors.locations = 'Keep at least one location: the site shows it on every page.'
  if (locations.length > MAX_LOCATIONS) errors.locations = `Up to ${MAX_LOCATIONS} locations.`
  if (locations.length && !locations.some((l) => l.main)) locations[0].main = true
  const shown = locations.map((l) => ({ ...l }))
  for (const l of locations) delete l.stateOther
  return { values: { ...values, locations }, shown, errors }
}

// Contact rows c0, c1 …; empty rows are skipped, a ticked Remove drops the row.
export function readContacts(form, rows, locationIds) {
  const list = [], shown = [], errors = {}
  for (let i = 0; i < rows; i++) {
    const g = (k) => form[`c${i}_${k}`]
    const x = {
      type: TYPES[g('type')] ? g('type') : 'email',
      group: GROUPS[g('group')] ? g('group') : 'general',
      value: clean(g('value'), 120),
      at: locationIds.includes(g('at')) ? g('at') : null,
    }
    if (g('remove') === '1' || !x.value) continue
    if (x.type === 'email' && !isEmail(x.value)) errors[list.length] = 'Check the email address.'
    if (x.type === 'phone' && !isPhone(x.value)) errors[list.length] = 'Check the phone number: digits, spaces and + - ( ) only, e.g. +977-9851161116.'
    if (x.type === 'email') x.value = x.value.toLowerCase()
    list.push(x)
    shown.push(x)
  }
  if (list.length > MAX_CONTACTS) errors.all = `Up to ${MAX_CONTACTS} contacts.`
  return { list, shown, errors }
}

// Social rows s0, s1 …; each link has to be on the platform's own site.
export function readSocials(form, rows) {
  const list = [], errors = {}
  for (let i = 0; i < rows; i++) {
    const g = (k) => form[`s${i}_${k}`]
    const s = socialOf(g('platform'))
    const url = clean(g('url'), 300)
    if (g('remove') === '1' || !url) continue
    const item = { platform: s ? s.key : SOCIALS[0].key, url }
    const u = httpsUrl(url)
    const host = u && u.hostname.toLowerCase().replace(/\.$/, '')
    if (!s) errors[list.length] = 'Pick the platform.'
    else if (!u) errors[list.length] = 'Use a full address starting with https://'
    else if (!s.hosts.some((h) => host === h || host.endsWith('.' + h))) errors[list.length] = `That isn't a ${s.label} address (it should be on ${s.hosts[0]}).`
    list.push(item)
  }
  if (list.length > MAX_SOCIALS) errors.all = `Up to ${MAX_SOCIALS} links.`
  return { list, errors }
}

// What changed, for the list before Publish.
export function companyChanges(base, draft) {
  const b = normalize(base), d = normalize(draft), out = []
  const same = (k) => JSON.stringify(b[k] ?? null) === JSON.stringify(d[k] ?? null)
  for (const [k, label] of [['generalName', 'General name'], ['description', 'Brief description'], ['founded', 'Year founded'], ['teamSize', 'Team size'], ['hours', 'Office hours']]) {
    if (!same(k)) out.push(`Company: ${label}`)
  }
  if (!same('locations')) out.push('Company: Locations')
  if (!same('contacts')) out.push('Contacts: emails and phones')
  if (!same('socials')) out.push('Social media')
  return out
}

export function companyProblems(draft) {
  const d = normalize(draft), out = []
  if (blank(d.generalName)) out.push('Company: the general name is empty.')
  if (!d.locations.length) out.push('Company: add at least one location.')
  for (const l of d.locations) if (!l.legalName || !l.country || !l.city) out.push(`Company: the location ${l.name || l.city || ''} needs a legal name, country and city.`.replace('  ', ' '))
  if (!contactsOf(d, { type: 'email' }).length) out.push('Contacts: add at least one email. The site shows it on every page.')
  return out
}
