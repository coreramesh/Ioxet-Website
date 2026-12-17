// Products and Services: one entry each, edited in the admin (Site content > Products and Services)
// and built by the site into one shared page layout for products and one for services.
// Products live at ioxet.com/<address>/, services at ioxet.com/services/<address>/.
// Live entries are on the site and in the menus; Draft entries are kept in the admin only.
//
// Amigaa and OneERP are "core": the home page is built around them, so they keep their addresses,
// stay live and can't be removed. While content/site.json has no `offerings`, the list is made
// from the facts the site used before (amigaaUrl, oneErpPricing and so on) and today's wording.

export const KINDS = { product: 'Product', service: 'Service' }
export const STATUSES = { live: 'Live', draft: 'Draft' }
export const MAX_OFFERINGS = 30
export const MAX_ATTRS = 8
export const MAX_LINES = 12
export const MAX_DETAILS = 20000
export const CORE = ['amigaa', 'oneerp']

// Top-level addresses the site (or the server) already uses, so a product can't take them.
const RESERVED = new Set([
  'about', 'contact', 'services', 'products', 'terms', 'privacy', 'faq', 'sitemap', 'roi-calculator',
  'img', 'fonts', 'admin-preview', 'new-preview', 'api', 'assets', 'shikhar-preview', 'ioxet-labs-admin',
  'index', '404', 'robots', 'sitemap-xml', 'faq-sample', 'about-sample', 'team-sample', 'two-offices', 'offerings-sample',
  'resources', 'posts-sample',
])

const blank = (v) => v == null || String(v).trim() === ''
const text = (v, max) => (blank(v) ? null : String(v).replace(/\r\n?/g, '\n').trim().slice(0, max))
const line = (v, max) => (blank(v) ? null : String(v).replace(/\s+/g, ' ').trim().slice(0, max))
const lines = (v) => String(v || '').replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
const isHttps = (v) => {
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}

export const slugify = (name) =>
  String(name || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)

// Where an entry lives on the site, without the first slash.
export const pathOf = (o) => (o.kind === 'service' ? `services/${o.slug}/` : `${o.slug}/`)
export const isCore = (o) => CORE.includes(o?.id)

// "Heading: text" splits into a heading and its text; a line without a short heading is all text.
export function splitLine(l) {
  const m = String(l).match(/^([^:]{1,60}):\s+(.+)$/)
  return m ? [m[1].trim(), m[2].trim()] : [null, String(l)]
}

const attr = (label, value) => (blank(value) ? null : { label, value: String(value) })

// The list as the site showed it before this section existed.
function standard(c = {}) {
  return [
    {
      id: 'amigaa', kind: 'product', status: 'live', name: 'Amigaa', slug: 'amigaa',
      oneLiner: c.amigaaOneLiner || 'Build AI teammates for your business without writing code. Deploy to your website, Messenger, WhatsApp and Instagram, and capture leads automatically.',
      details: 'Customers expect instant answers, but building an AI teammate used to mean hiring developers, managing servers and wiring up every platform separately. Leads from chats slipped through the cracks.\n\nAmigaa brings it all together: build once, deploy everywhere, and never miss a lead.',
      externalUrl: c.amigaaUrl || null, signupUrl: null, signinUrl: null,
      audience: c.amigaaAudience || null,
      features: [
        'No-code builder: Create and launch a fully working AI teammate from your dashboard. No coding, no servers, no deployment headaches.',
        'Learns from your content: Train it on text you paste, documents you upload (PDF, DOC, DOCX or TXT) or your website, crawled page by page or whole.',
        'Deploy everywhere: Build your teammate once and publish it on your website, Facebook Messenger, WhatsApp and Instagram.',
        "Matches your brand: Set the teammate's icon and theme to fit your website, so it feels like part of your brand, not a third-party widget.",
        'Knows what visitors want: It recognises the intent in every conversation, so it can tell a casual question from a genuine buying signal.',
        'Smart lead capture: Leads from your website, Messenger, WhatsApp and Instagram are emailed to you and listed in your dashboard.',
      ],
      benefits: [
        'Sales: Every chat can become a lead, with the details your sales team needs to follow up.',
        'Customer support: Common questions answered at any hour, from what you taught it, on the channel the customer chose.',
        'Owners and small teams: No developers, no servers to manage and no separate setup for each platform.',
      ],
      dataStorage: c.amigaaDataHosting || null,
      trial: c.amigaaTrial || null,
      attributes: [attr('Works with', c.amigaaIntegrations), attr('Languages', c.amigaaLanguages), attr('Price', c.amigaaPricing)].filter(Boolean),
      seoTitle: 'Amigaa: no-code AI teammates for your business | IOXET Labs',
      seoDescription: 'Build an AI teammate without code, train it on your business, deploy it to your website, Messenger, WhatsApp and Instagram, and capture leads automatically.',
    },
    {
      id: 'oneerp', kind: 'product', status: 'live', name: 'OneERP', slug: 'oneerp',
      // Wording follows oneerpx.com (home and Pricing pages, read 17 Dec 2026).
      oneLiner: "Run your entire business in one workspace. Storefront, accounting, HRMS, manufacturing and inventory, under your own domain.",
      details: "OneERP is a modular ERP and online store platform. Start with the module you need now and turn on the others as your business grows. Every module shares your workspace, users and data, so storefront orders, stock, payroll and work orders stay connected to your accounting ledger.\n\nIt comes ready for Nepal: eSewa and Khalti payments, Nepal Can Move (NCM) courier dispatch, and VAT, TDS and IRD CBMS in the accounts.",
      externalUrl: c.oneErpUrl || null, signupUrl: c.oneErpStartUrl || null, signinUrl: c.oneErpLoginUrl || null,
      audience: "Retailers, wholesalers and D2C brands, factories and workshops, and growing service firms with several departments.",
      features: [
        "E-commerce and storefront: Launch a branded online store on your own subdomain. Build pages with templates and drag-and-drop sections, run promotions, take local payments and dispatch orders by courier.",
        "Accounting and tax: Double-entry accounting for daily operations, with VAT sales and purchase books, VAT returns, a TDS register and IRD CBMS.",
        "HRMS, payroll and recruitment: Manage the whole employee lifecycle, from a hiring request to final settlement.",
        "Manufacturing and quality control: Plan bills of materials, run visual shop-floor workflows and set quality checks on work orders.",
        "Inventory and supply chain: Keep stock, batches, warehouses and supply chain records accurate across every module.",
        "Roles and access: Decide who can view, create, edit or approve records in each module, with one login across all your workspaces.",
      ],
      benefits: [
        "Trading and e-commerce: An online store, stock in many variants, NCM dispatch and sales that flow straight into VAT-ready accounts.",
        "Manufacturing: Bills of materials, shop-floor workflows, quality checks on work orders, and attendance and payroll for your workforce.",
        "Service and multi-department teams: Hiring, attendance, leave, payroll, invoicing, vendor bills, bank reconciliation and tax in one workspace.",
      ],
      dataStorage: null,
      trial: c.oneErpTrial || null,
      attributes: [attr('Price', c.oneErpPricing), attr('Free start', c.oneErpFreePlan), attr('Payments and delivery', 'eSewa, Khalti, cash on delivery, bank transfer and Nepal Can Move (NCM)'), attr('Tax', 'Nepal VAT, TDS and IRD CBMS'), attr('Your domain', 'Your own workspace subdomain, or a custom domain'), attr('Planned', 'A CRM pipeline and a retail point of sale')].filter(Boolean),
      seoTitle: "OneERP: modular ERP and online store | IOXET Labs",
      seoDescription: "Run your business in one workspace: online store, accounting with Nepal VAT and TDS, HRMS and payroll, manufacturing and inventory. Free 15-day trial.",
    },
    {
      id: 'setup-and-training', kind: 'service', status: 'live', name: 'Setup and training', slug: 'setup-and-training',
      oneLiner: 'Help getting started with our products. When you choose Amigaa or OneERP, our team can help you get it running well.',
      details: null,
      externalUrl: null, signupUrl: null, signinUrl: null,
      audience: 'Teams starting out with Amigaa or OneERP.',
      features: [
        'Setup: We configure the product around how your business already works.',
        'Data migration: We move your existing records in and check they arrived complete.',
        'Connections: We link the product to the systems you keep using.',
        'Training: Hands-on sessions so your staff are confident from day one.',
      ],
      benefits: [],
      dataStorage: null,
      trial: null,
      attributes: [],
      seoTitle: 'Setup and training | IOXET Labs',
      seoDescription: 'IOXET Labs helps teams set up Amigaa and OneERP: setup, data migration, connections to existing systems and staff training.',
    },
  ]
}

// Every entry, in menu order: what the admin saved, or the standard list.
export const offeringsOf = (c) => (Array.isArray(c?.offerings) ? c.offerings : standard(c || {}))
export const liveOf = (c, kind) => offeringsOf(c).filter((o) => o.status === 'live' && (!kind || o.kind === kind))
export const findOffering = (c, id) => offeringsOf(c).find((o) => o.id === id) || null

// An attribute's value by its label, for the home page's pricing (e.g. "Price").
export const attrOf = (o, label) => o?.attributes?.find((a) => a.label.toLowerCase() === label.toLowerCase())?.value || null

// The short names the home page, the savings calculator and older code read, taken from the
// Amigaa and OneERP entries once they exist, so a change made here shows everywhere.
export function productFacts(c) {
  const a = findOffering(c, 'amigaa'), o = findOffering(c, 'oneerp')
  if (!Array.isArray(c?.offerings)) return {}
  return {
    amigaaUrl: a?.externalUrl ?? null,
    amigaaOneLiner: a?.oneLiner ?? null,
    amigaaAudience: a?.audience ?? null,
    amigaaIntegrations: attrOf(a, 'Works with'),
    amigaaLanguages: attrOf(a, 'Languages'),
    amigaaDataHosting: a?.dataStorage ?? null,
    amigaaPricing: attrOf(a, 'Price'),
    amigaaTrial: a?.trial ?? null,
    oneErpUrl: o?.externalUrl ?? null,
    oneErpStartUrl: o?.signupUrl ?? null,
    oneErpLoginUrl: o?.signinUrl ?? null,
    oneErpPricing: attrOf(o, 'Price'),
    oneErpFreePlan: attrOf(o, 'Free start'),
    oneErpTrial: o?.trial ?? null,
  }
}

// Reads the add or edit form. `others` are the other entries (to keep addresses unique),
// `before` the entry being edited (null for a new one). Returns { item, errors }.
export function readOffering(form, others = [], before = null, newId = () => Math.random().toString(16).slice(2, 8)) {
  const core = isCore(before)
  const kind = core ? before.kind : form.kind === 'service' ? 'service' : 'product'
  const name = line(form.name, 80)
  const wanted = slugify(form.slug) || slugify(name)
  const attributes = []
  const errors = {}
  for (let i = 0; i < MAX_ATTRS + 3; i++) {
    const label = line(form[`attr_label${i}`], 40), value = line(form[`attr_value${i}`], 300)
    if (!label && !value) continue
    if (!label || !value) errors[`attr${i}`] = 'Fill in both the name and the value, or clear the row.'
    attributes.push({ label: label || '', value: value || '' })
  }
  const item = {
    id: before?.id || newId(),
    kind,
    status: core ? 'live' : form.status === 'draft' ? 'draft' : 'live',
    name,
    slug: core ? before.slug : wanted,
    oneLiner: line(form.one_liner, 220),
    details: text(form.details, MAX_DETAILS),
    externalUrl: line(form.external_url, 300),
    signupUrl: line(form.signup_url, 300),
    signinUrl: line(form.signin_url, 300),
    audience: text(form.audience, 600),
    features: lines(form.features).map((l) => l.slice(0, 300)),
    benefits: lines(form.benefits).map((l) => l.slice(0, 300)),
    dataStorage: line(form.data_storage, 300),
    trial: line(form.trial, 200),
    attributes,
    seoTitle: line(form.seo_title, 70),
    seoDescription: line(form.seo_description, 160),
  }
  if (!item.name) errors.name = 'Add a name.'
  if (!item.oneLiner) errors.one_liner = 'Add a one-line description: it shows under the name and in the menus.'
  if (!core) {
    if (!item.slug) errors.slug = 'Add a name or an address with letters or numbers.'
    else if (kind === 'product' && RESERVED.has(item.slug)) errors.slug = `ioxet.com/${item.slug}/ is already a page of the site. Choose another address.`
    else if (others.some((o) => o.kind === kind && o.slug === item.slug)) errors.slug = `Another ${KINDS[kind].toLowerCase()} already uses this address.`
  }
  for (const [k, f] of [['externalUrl', 'external_url'], ['signupUrl', 'signup_url'], ['signinUrl', 'signin_url']]) {
    if (item[k] && !isHttps(item[k])) errors[f] = 'Use a full address starting with https://'
  }
  if (item.features.length > MAX_LINES) errors.features = `Keep it to ${MAX_LINES} lines.`
  if (item.benefits.length > MAX_LINES) errors.benefits = `Keep it to ${MAX_LINES} lines.`
  if (attributes.length > MAX_ATTRS) errors.attrs = `Keep it to ${MAX_ATTRS} attributes.`
  return { item, errors }
}

// What changed, for the list before Publish.
export function offeringChanges(base, draft) {
  const b = offeringsOf(base), d = offeringsOf(draft)
  const out = []
  for (const o of d) {
    const was = b.find((x) => x.id === o.id)
    if (!was) out.push(`Products and Services: added ${o.name}`)
    else if (JSON.stringify(was) !== JSON.stringify(o)) out.push(`Products and Services: ${o.name}`)
  }
  for (const o of b) if (!d.some((x) => x.id === o.id)) out.push(`Products and Services: removed ${o.name}`)
  const order = (l) => l.filter((o) => b.some((x) => x.id === o.id) && d.some((x) => x.id === o.id)).map((o) => o.id).join()
  if (!out.length && order(b) !== order(d)) out.push('Products and Services: new order')
  return out
}

// Problems that would make the site look broken.
export function offeringProblems(draft) {
  const out = []
  const list = offeringsOf(draft)
  for (const id of CORE) if (!list.some((o) => o.id === id)) out.push(`Products and Services: ${id === 'amigaa' ? 'Amigaa' : 'OneERP'} is missing. Load the live content again.`)
  const seen = new Set()
  for (const o of list) {
    const p = pathOf(o)
    if (seen.has(p)) out.push(`Products and Services: two entries use ioxet.com/${p}.`)
    seen.add(p)
  }
  return out
}
