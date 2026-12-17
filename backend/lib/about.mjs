// The About page: hero, stats, mission and vision (each with an optional picture) and core values.
// Shared by the admin (admin.ioxet.com > Site content > About page) and the site's build.
// While content/site.json has no `about`, the site shows the standard text below; the first save
// in the admin writes the whole section. Only admins can change it.
import { isIcon } from './icons.mjs'
import { mainLocation, placeOf, normalize } from './company.mjs'

export const MAX_STATS = 6
export const MAX_VALUES = 8
export const IMAGE_DIR = 'src/img/about'
export const IMAGE_MAX = 1024 * 1024
// About pictures are named about_mission-xxxxxx.webp and so on. Team photo names never hold "_",
// so the name alone says which folder a picture belongs in.
export const isAboutImage = (name) => /^about_(mission|vision)-[a-z0-9]+\.(webp|jpg|png)$/.test(String(name))

const blank = (v) => v == null || String(v).trim() === ''
const clean = (v, max) => (blank(v) ? null : String(v).replace(/\r\n?/g, '\n').trim().slice(0, max))

// The wording ioxet.com shows today, built from the company facts.
export function aboutDefaults(c) {
  const main = mainLocation(c)
  const company = main?.legalName || 'IOXET Labs Pvt. Ltd.'
  const place = main ? placeOf(main) : null
  return {
    hero: {
      kicker: 'About',
      heading: 'We build software that does real work.',
      lead: `${company} is an AI-first product company${place ? ` in ${place}` : ''}. We make two products: Amigaa, for AI teammates that answer customers and capture leads, and OneERP, for running the whole business in one place.`,
    },
    stats: [
      { icon: 'calendar', label: 'Founded', value: c.founded || null },
      { icon: 'people', label: 'Team', value: c.teamSize || null },
      { icon: 'box', label: 'Products', value: '2' },
      { icon: 'pin', label: 'Based in', value: main?.city || null },
    ].filter((s) => s.value),
    mission: {
      heading: 'Empowering businesses with software that does the work',
      text: 'To give businesses products that drive growth, make work easier for their people and create lasting value.',
      image: null,
    },
    vision: {
      heading: 'Shaping how businesses run',
      text: 'To be known as a leading product company that shapes how businesses operate and connect with their customers.',
      image: null,
    },
    values: {
      heading: 'Our core values',
      intro: 'These guide how we build our products and how we work with our customers and each other.',
      items: [
        { icon: 'spark', title: 'Innovation', text: 'We keep exploring new technology so our products get better with every release.' },
        { icon: 'shield', title: 'Quality', text: 'Our products have to be reliable, fast and safe with your data.' },
        { icon: 'people', title: 'Collaboration', text: 'We work closely with our customers and build what they actually need.' },
        { icon: 'flow', title: 'Growth', text: 'We keep learning and improving, for our team and for the businesses that use our products.' },
      ],
    },
  }
}

// What the About page shows: the saved section, or the standard text.
export const aboutOf = (c) => c.about || aboutDefaults(c)

// The pictures the About page uses.
export const aboutImages = (c) => (c.about ? [c.about.mission?.image, c.about.vision?.image].filter(Boolean) : [])

// Reads the About form. Pictures are handled by the caller; `images` holds the names to keep.
export function readAbout(form, images = {}) {
  const errors = {}
  const icon = (v) => (isIcon(v) ? v : null)
  const hero = { kicker: clean(form.hero_kicker, 40), heading: clean(form.hero_heading, 120), lead: clean(form.hero_lead, 500) }
  if (!hero.heading) errors.hero_heading = 'Add a heading.'
  if (!hero.lead) errors.hero_lead = 'Add a sentence or two.'

  const stats = []
  for (let i = 0; i < MAX_STATS; i++) {
    const s = { icon: icon(form[`st${i}_icon`]), label: clean(form[`st${i}_label`], 40), value: clean(form[`st${i}_value`], 24) }
    if (form[`st${i}_remove`] === '1' || (!s.label && !s.value)) continue
    if (!s.label || !s.value) errors[`st${i}`] = 'Fill in both the header and the content, or clear the row.'
    stats.push({ ...s, row: i })
  }

  const part = (k) => {
    const p = { heading: clean(form[`${k}_heading`], 120), text: clean(form[`${k}_text`], 600), image: images[k] || null }
    if (!p.heading) errors[`${k}_heading`] = 'Add a heading.'
    if (!p.text) errors[`${k}_text`] = 'Add the text.'
    return p
  }
  const mission = part('mission')
  const vision = part('vision')

  const rows = Math.min(Math.max(parseInt(form.vrows, 10) || 0, 0), MAX_VALUES)
  const items = []
  for (let i = 0; i < rows; i++) {
    const v = { icon: icon(form[`va${i}_icon`]), title: clean(form[`va${i}_title`], 60), text: clean(form[`va${i}_text`], 300) }
    if (form[`va${i}_remove`] === '1' || (!v.title && !v.text)) continue
    if (!v.title || !v.text) errors[`va${i}`] = 'Fill in both the title and the text, or clear the row.'
    items.push({ ...v, row: i })
  }
  const values = { heading: clean(form.values_heading, 120), intro: clean(form.values_intro, 300), items }
  if (items.length && !values.heading) errors.values_heading = 'Add a heading for the section.'

  // `shown` keeps each row's form position, so the page can show errors next to the right row.
  const shown = { hero, stats, mission, vision, values }
  const strip = (list) => list.map(({ row, ...x }) => x)
  const about = { hero, stats: strip(stats), mission, vision, values: { ...values, items: strip(items) } }
  return { about, shown, errors }
}

export function aboutChanges(base, draft) {
  const a = aboutOf(normalize(base)), b = aboutOf(normalize(draft))
  const parts = [['hero', 'About: top section'], ['stats', 'About: stats'], ['mission', 'About: mission'], ['vision', 'About: vision'], ['values', 'About: core values']]
  return parts.filter(([k]) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map(([, label]) => label)
}

export function aboutProblems(draft, photoNames) {
  const out = []
  if (!draft.about) return out
  for (const [k, label] of [['mission', 'mission'], ['vision', 'vision']]) {
    const img = draft.about[k]?.image
    if (img && !photoNames.has(img)) out.push(`About: the ${label} picture is missing. Upload it again.`)
  }
  return out
}
