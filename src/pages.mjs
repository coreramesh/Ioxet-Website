// Page content for www.ioxet.com. Facts come from src/facts.mjs; wording marked draft()
// is IOXET's own earlier product copy, rewritten, and still needs a final read by the team.

import { existsSync, readFileSync } from 'node:fs'
import { contactAside, locationCards, quickContact, socialIcons } from './contact-parts.mjs'
import { ICONS } from '../backend/lib/icons.mjs'
import { teamGroups, stationPlace, linkPlatform } from '../backend/lib/team.mjs'
import { LEGAL, legalOf, faqsOf, renderBody } from '../backend/lib/otherpages.mjs'
import { facts as FACTS, posts as POSTS } from './facts.mjs'
import { resourcePages, postCard } from './posts-pages.mjs'
import { liveOf, pathOf, splitLine } from '../backend/lib/offerings.mjs'

const ext = (href, label, cls = '') =>
  `<a class="${cls}" href="${href}" rel="noopener noreferrer">${label}</a>`

// About page team: leaders (photo, name, position, location, bio, profile icons) three to a row,
// then everyone marked General (name, position, location only) six to a row, two on phones.
const tesc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// Up to two capital letters from a name, for a leader with no photo yet ("Tejash Raj Katuwal" gives TK).
const initials = (name) => { const w = String(name || "").trim().split(/\s+/).filter(Boolean); return ((w[0] || "")[0] || "").concat(w.length > 1 ? w[w.length - 1][0] : "").toUpperCase() }
function profileIcons(m) {
  if (!m.links?.length) return ''
  return `<div class="socials socials-dark team-links">${m.links.map((u) => {
    const p = linkPlatform(u)
    const label = p ? p.label : 'Website'
    const svg = p
      ? `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="${tesc(p.path)}"/></svg>`
      : ICONS.globe.svg
    return `<a class="soc" href="${tesc(u)}" rel="noopener noreferrer" title="${tesc(label)}" aria-label="${tesc(label)}: ${tesc(m.name)}">${svg}</a>`
  }).join('')}</div>`
}
function teamSections(F, PREVIEW, A) {
  const { leaders, general } = teamGroups(F.team)
  const place = (m) => {
    const p = stationPlace(F, m)
    return p ? `<span class="team-at">${tesc(p)}</span>` : ''
  }
  if (!leaders.length && !general.length) {
    return PREVIEW ? `<section class="sec"><div class="wrap"><div class="head"><h2>Leadership team</h2></div><p>Team members to show, with roles (or leave out)</p></div></section>` : ''
  }
  const lead = leaders.length ? `<section class="sec sec-lead"><div class="wrap"><div class="head"><h2>Leadership team</h2></div>
    <ul class="team">${leaders.map((m) => `<li>${m.photo ? `<span class="team-photo"><img src="${A('img/team/' + m.photo)}" alt="" width="240" height="240" loading="lazy"></span>` : `<span class="team-ph" aria-hidden="true">${tesc(initials(m.name))}</span>`}<b>${tesc(m.name)}</b><span class="team-pos">${tesc(m.position)}</span>${place(m)}${m.bio ? `<p>${tesc(m.bio)}</p>` : ''}${profileIcons(m)}</li>`).join('')}</ul>
  </div></section>` : ''
  const crew = general.length ? `<section class="sec sec-crew"><div class="wrap"><div class="head"><h2>Our team</h2></div>
    <ul class="crew">${general.map((m) => `<li><b>${tesc(m.name)}</b><span class="team-pos">${tesc(m.position)}</span>${place(m)}</li>`).join('')}</ul>
  </div></section>` : ''
  return lead + crew
}

// Icons live in backend/lib/icons.mjs, shared with the admin's icon picker.
const icon = Object.fromEntries(Object.entries(ICONS).map(([k, v]) => [k, v.svg]))

const cards = (items) =>
  items.map(([ic, h, p]) => `<article class="card"><span class="ic">${icon[ic]}</span><h3>${h}</h3><p>${p}</p></article>`).join('')

// Amigaa wording follows amigaa.com (home, About, Pricing and Tutorials pages, read 17 Dec 2026).
const capabilities = [
  ['ops', 'No-code builder', 'Create and launch a fully working AI teammate from your dashboard. No coding, no servers, no deployment headaches.'],
  ['doc', 'Learns from your content', 'Train it on text you paste, documents you upload (PDF, DOC, DOCX or TXT) or your website, crawled page by page or whole.'],
  ['chat', 'Deploy everywhere', 'Build your teammate once and publish it on your website, Messenger, WhatsApp and Instagram.'],
  ['star', 'Matches your brand', "Set the teammate's icon and theme to fit your website, so it feels like part of your brand, not a third-party widget."],
  ['target', 'Knows what visitors want', 'It recognises the intent in every conversation, so it can tell a casual question from a genuine buying signal.'],
  ['people', 'Smart lead capture', 'Leads from your website, Messenger, WhatsApp and Instagram are emailed to you and listed in your dashboard.'],
]

const steps = [
  ['Build', 'Create your teammate from the dashboard, no code needed.'],
  ['Customize', 'Match the icon and theme to your website.'],
  ['Connect', 'Publish on your website, Messenger, WhatsApp and Instagram.'],
  ['Capture', 'Leads arrive in your inbox and your dashboard.'],
]

// The Amigaa logo, as on amigaa.com, recoloured for these light pages (src/img/amigaa.svg).
const amigaaLogo = (A, h = 56) => `<img class="prod-logo" src="${A('img/amigaa.svg')}" alt="Amigaa" width="${Math.round(h * 969 / 296)}" height="${h}">`

// OneERP wording follows oneerpx.com (home and Pricing pages, read 17 Dec 2026).
const oneErpModules = [
  ['cart', 'E-commerce and storefront'],
  ['coin', 'Accounting and tax'],
  ['people', 'HRMS and payroll'],
  ['building', 'Manufacturing and QC'],
  ['box', 'Inventory and supply chain'],
  ['shield', 'Roles and access'],
]

const oneErpSteps = [
  ['Create your workspace', 'Register your company, claim your workspace subdomain and start a 15-day free trial.'],
  ['Set up your brand', 'A six-step setup wizard uploads your logo, picks your colours and starts your store pages from a template.'],
  ['Set up modules and roles', 'Add your chart of accounts, catalogue, warehouses or HR departments, and give each team its permissions.'],
  ['Run it in one place', 'Process orders, reconcile accounts, run payroll and work orders from one workspace, and add modules as you grow.'],
]

// The OneERP logo, as on oneerpx.com (src/img/oneerp.svg).
const oneErpLogo = (A, h = 44) => `<img class="prod-logo" src="${A('img/oneerp.svg')}" alt="OneERP" width="${Math.round(h * 314 / 118)}" height="${h}">`
// The MeroERP logo, as on meroerp.online (src/img/meroerp.svg), trimmed to the artwork.
const meroErpLogo = (A, h = 64) => `<img class="prod-logo" src="${A('img/meroerp.svg')}" alt="MeroERP" width="${Math.round(h * 455 / 117)}" height="${h}">`

function mock() {
  return `<figure class="mock" aria-label="Illustration of an Amigaa AI teammate answering a customer">
  <div class="mock-top"><span class="dot"></span><span class="dot"></span><span class="dot"></span><b>Amigaa · WhatsApp</b></div>
  <div class="msg me">Do you deliver to Pokhara? I need 50 units for my shop.</div>
  <div class="msg ai"><strong>Yes, we deliver to Pokhara.</strong> Can I take your name and number so our sales team can send you a quote for 50 units?</div>
  <div class="rows">
    <div class="row"><span>New lead · Sita K. · 50 units</span><em class="ok">Captured</em></div>
    <div class="row"><span>Quote request</span><em class="ok">Sent to sales</em></div>
    <div class="row"><span>Price question outside the FAQs</span><em class="warn">For your team</em></div>
  </div>
  <figcaption>Illustration. Names and figures are made up.</figcaption>
</figure>`
}

// Use cases, from admin.ioxet.com > Site content > Use cases. The home page shows every filled case;
// a product page passes its own name and shows only that product's cases. Hidden until filled.
function useCases({ F, maybe, has, PREVIEW, esc, A }, only) {
  const mine = (u) => !only || u.product === only
  const filled = F.useCases.filter((u) => mine(u) && has(u.automated) && has(u.result))
  if (!PREVIEW && !filled.length) return ''
  const list = PREVIEW && !only ? F.useCases : filled
  if (!list.length) return ''
  const names = [...new Set(list.map((u) => u.product))]
  const joined = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]
  return `<section class="sec${only ? ' sec-tint' : ''}" id="use-cases">
  <div class="wrap">
    <div class="head head-c">${pill('Use cases')}<h2>${only ? `${esc(only)} at work` : 'Where it\u2019s already working'}</h2><p>Real results from businesses using ${esc(joined)}.</p></div>
    <div class="cases">${list
      .map((u, i) => {
        const logo = productLogo(String(u.product).toLowerCase())
        return `<article class="case">
      <div class="case-top">${logo ? `<img src="${A(logo.src)}" alt="${esc(u.product)}" width="${Math.round(24 * logo.ratio)}" height="24">` : `<span class="tag">${esc(u.product)}</span>`}<span class="case-no" aria-hidden="true">/${String(i + 1).padStart(2, '0')}</span></div>
      <h3>${maybe(u.who, 'Customer, or a description like "A distributor in Lalitpur"')}</h3>
      <p class="case-lbl">Automated</p>
      <p>${maybe(u.automated, 'What was automated')}</p>
      <div class="case-result"><p class="case-lbl">Result</p><p>${maybe(u.result, 'The result, as a figure you can stand behind')}</p></div>
    </article>`
      })
      .join('')}</div>
  </div>
</section>`
}

// A price such as "From NPR 2,900 per user a month", set out as a small "From", the amount, and the
// rest smaller, so the three pricing cards read the same way. Anything else is shown as written.
const priceHtml = (v, esc) => {
  const m = String(v).match(/^(From\s+)?((?:NPR|Rs\.?)\s*[\d,]+)(.*)$/i)
  return m ? `${m[1] ? '<span class="from">From</span> ' : '<span class="from" aria-hidden="true">&nbsp;</span>'}<b>${esc(m[2])}</b>${m[3] ? `<small>${esc(m[3])}</small>` : ''}` : esc(v)
}

// The value of a product's fact, such as its Price, as set in the admin.
const attrOf = (o, label) => o?.attributes?.find((a) => a.label === label)?.value || null

// A small label above a section heading.
const pill = (t) => `<p class="pill">${t}</p>`

// The home page. Its layout follows the QDT AI landing page on Dribbble (shot 26272489) in a light
// version, with IOXET's own products and words: a halftone band, numbered product cards with dot art,
// a step picker, numbered capability cards, a channel strip and a closing contact block.
const channels = ['Websites', 'Messenger', 'WhatsApp', 'Instagram', 'Gmail', 'Zoho Mail', 'E-commerce stores, including Shopify', 'Leads in your inbox', 'One dashboard']
const stepIcons = ['ops', 'star', 'chat', 'people']
const oneErpStepIcons = ['rocket', 'star', 'grid', 'chart']

// The "How it works" step picker from the home page, for a product page. The panel starts on the
// first step; motion.js steps through the rest.
const stepPicker = (list, icons, logo) => `<div class="picker">
      <div class="pick-list">
        <p class="pick-label"><span>Pick a step</span><span class="pick-count">${list.length} steps</span></p>
        <ol>${list.map(([h, p], i) => `<li class="pick"><span class="pick-ic">${icon[icons[i]] || ''}</span><div><h3>${h}</h3><p>${p}</p></div></li>`).join('')}</ol>
      </div>
      <div class="pick-stage">
        <div class="pick-art" aria-hidden="true"></div>
        <div class="pick-panel"><span class="pick-num">/ 01</span>${logo}<b class="pick-title">${list[0][0]}</b><p class="pick-text">${list[0][1]}</p></div>
      </div>
    </div>`

// A strip of words that scrolls sideways, as under "What Amigaa can do" on the home page.
const wordStrip = (label, words) => words.length ? `<section class="strip" aria-label="${label}">
  <div class="strip-track">
    <ul>${words.map((w) => `<li>${w}</li>`).join('')}</ul>
    <ul aria-hidden="true">${words.map((w) => `<li>${w}</li>`).join('')}</ul>
  </div>
</section>` : ''

const home = {
  path: '',
  group: 'Products',
  label: 'Home',
  title: 'Amigaa by IOXET Labs: AI teammates that answer customers and capture leads',
  description:
    'IOXET Labs makes Amigaa, a no-code AI teammate for your website, Messenger, WhatsApp and Instagram, and OneERP, an all-in-one ERP. Built in Lalitpur, Nepal.',
  body: (c) => {
    const { L, F, maybe } = c
    const products = menus.productsMega
    const mero = (F.offerings || []).find((o) => o.slug === 'meroerp' && o.status === 'live')
    return `<section class="hero hx">
  <div class="hx-band">
    <div class="wrap hx-band-in">
      <p class="hx-tag">${c.esc(F.company)} builds AI and business software in ${c.esc(F.city)}.</p>
      ${mock()}
    </div>
  </div>
  <div class="wrap hx-copy">
    <div>
      <p class="prod-mark">${amigaaLogo(c.A, 44)}<span class="pill">by IOXET Labs</span></p>
      <h1>An AI teammate that <span class="hl">answers</span> your customers and captures leads.</h1>
    </div>
    <div class="hx-side">
      <p class="lead">Build AI teammates for your business without writing code. Deploy to your website, Messenger, WhatsApp and Instagram, and capture leads automatically.</p>
      <div class="actions"><a class="btn btn-go" href="${L('contact/#demo')}">Book a demo</a><a class="btn btn-ghost" href="${L('#how')}">How it works</a></div>
      <p class="fine">${maybe(F.amigaaTrial, 'Trial offer, e.g. "Free 15-day trial"')}</p>
    </div>
  </div>
</section>

<section class="sec" id="products">
  <div class="wrap">
    <div class="head head-c">${pill('Our products')}<h2>Software we build and run for growing businesses</h2></div>
    <div class="prods">${products.map((p, i) => `<article class="prod-card">
      <div class="prod-top"><span class="prod-no">/${String(i + 1).padStart(3, '0')}</span>${p.logo ? `<img src="${c.A(p.logo.src)}" alt="" width="${Math.round(26 * p.logo.ratio)}" height="26">` : ''}</div>
      <div class="prod-art" aria-hidden="true"></div>
      <h3><a href="${L(p.to)}">${c.esc(p.name)}</a></h3>
      <p>${c.esc(p.line)}</p>
      <span class="prod-more" aria-hidden="true">Learn more</span>
    </article>`).join('')}</div>
  </div>
</section>

<section class="sec sec-tint" id="for">
  <div class="wrap">
    <div class="head">${pill('Who it\u2019s for')}<h2>Built for businesses, big or small</h2><p>Customers expect instant answers. Amigaa gives them one on every platform they use, and turns each conversation into a real opportunity.</p></div>
    <div class="grid3">${cards([
      ['people', 'Sales', 'Every chat can become a lead, with the details your sales team needs to follow up.'],
      ['chat', 'Customer support', 'Common questions answered at any hour, from what you taught it, on the channel the customer chose.'],
      ['ops', 'Owners and small teams', 'No developers, no servers to manage and no separate setup for each platform.'],
    ])}</div>
  </div>
</section>

<section class="sec" id="how">
  <div class="wrap">
    <div class="head head-row"><div>${pill('How it works')}<h2>From idea to a live AI teammate in four steps</h2></div><a class="btn btn-ghost btn-go" href="${L('contact/#demo')}">Book a demo</a></div>
    <div class="picker">
      <div class="pick-list">
        <p class="pick-label"><span>Pick a step</span><span class="pick-count">${steps.length} steps</span></p>
        <ol>${steps.map(([h, p], i) => `<li class="pick"><span class="pick-ic">${icon[stepIcons[i]]}</span><div><h3>${h}</h3><p>${p}</p></div></li>`).join('')}</ol>
      </div>
      <div class="pick-stage">
        <div class="pick-art" aria-hidden="true"></div>
        <div class="pick-panel"><span class="pick-num">/ 04</span>${amigaaLogo(c.A, 22)}<b class="pick-title">Build once, deploy everywhere</b><p class="pick-text">Your teammate answers on your website, Messenger, WhatsApp and Instagram, and every lead lands in your inbox and dashboard.</p></div>
      </div>
    </div>
  </div>
</section>

<section class="sec sec-tint" id="can">
  <div class="wrap sols-in">
    <div class="sols-intro">
      ${pill('What Amigaa can do')}
      <h2>Everything you need to run AI conversations with your customers</h2>
      <p>No code, no servers and no separate setup for each platform. Teach it once and it answers everywhere.</p>
      <div class="actions"><a class="btn btn-go" href="${L('amigaa/')}">More about Amigaa</a>${F.amigaaUrl ? ext(c.esc(F.amigaaUrl), 'Visit amigaa.com', 'btn btn-ghost') : ''}</div>
    </div>
    <div class="sols">${capabilities.map(([ic, h, p], i) => `<article class="sol"><span class="ic">${icon[ic]}</span><h3>${h}</h3><p>${p}</p><span class="sol-n" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span></article>`).join('')}</div>
  </div>
</section>

<section class="strip" aria-label="Where Amigaa works">
  <div class="strip-track">
    <ul>${channels.map((ch) => `<li>${ch}</li>`).join('')}</ul>
    <ul aria-hidden="true">${channels.map((ch) => `<li>${ch}</li>`).join('')}</ul>
  </div>
</section>

${useCases(c)}

<section class="sec split" id="oneerp">
  <div class="wrap split-in">
    <div>
      <p class="prod-mark">${oneErpLogo(c.A)}<span class="pill">Also from IOXET Labs</span></p>
      <h2>Run your entire business in one workspace</h2>
      <p class="lead">Storefront, accounting, HRMS, manufacturing and inventory, under your own domain. Start with one module and add the rest as you grow.</p>
      <div class="actions"><a class="btn btn-go" href="${L('oneerp/')}">Explore OneERP</a>${ext(F.oneErpStartUrl, 'Start free trial', 'btn btn-ghost')}</div>
      <p class="fine">${maybe(F.oneErpTrial, 'Trial offer, e.g. "Free 15-day trial"')}</p>
    </div>
    <ul class="chips">${oneErpModules.map(([ic, h]) => `<li><span class="ic">${icon[ic]}</span>${h}</li>`).join('')}</ul>
  </div>
</section>

<section class="sec sec-tint" id="pricing">
  <div class="wrap">
    <div class="head head-c">${pill('Pricing')}<h2>Choose a plan that fits your team</h2><p>Try Amigaa and OneERP free before you pay.</p></div>
    <div class="plans">
      <article class="plan plan-main">
        <h3 class="plan-logo">${amigaaLogo(c.A, 40)}</h3>
        <p class="price">${maybe(F.amigaaPricing, 'Amigaa price, e.g. "From NPR X per month"', (v) => priceHtml(v, c.esc)) || 'Plans for every size'}</p>
        <ul>${maybe(F.amigaaTrial, 'Trial offer', (v) => `<li>${c.esc(v)}</li>`)}<li>Pay yearly and get 2 months free</li><li>Enterprise: a custom plan for large organisations, with unlimited volume and priority support</li></ul>
        <a class="btn btn-go" href="${L('contact/#demo')}">Book a demo</a>
        <p class="fine"><a href="${L('roi-calculator/')}">Compare it with your staff costs</a></p>
      </article>
      <article class="plan">
        <h3 class="plan-logo">${oneErpLogo(c.A, 40)}</h3>
        <p class="price">${maybe(F.oneErpPricing, 'OneERP price, e.g. "From NPR X per user a month"', (v) => priceHtml(v, c.esc))}</p>
        <ul>${maybe(F.oneErpTrial, 'Trial offer', (v) => `<li>${c.esc(v)}</li>`)}<li>Pay only for the modules you turn on, or choose a fixed bundle</li><li>Onboarding, end-user training and help moving over from your old system</li></ul>
        ${ext(F.oneErpStartUrl, 'Start free trial', 'btn btn-ghost')}
      </article>${mero ? `
      <article class="plan">
        <h3 class="plan-logo"><img class="prod-logo" src="${c.A('img/meroerp.svg')}" alt="MeroERP" width="${Math.round(40 * (productLogo('meroerp')?.ratio || 3))}" height="40"></h3>
        <p class="price">${maybe(attrOf(mero, 'Price'), 'MeroERP price, e.g. "From NPR X per user a month"', (v) => priceHtml(v, c.esc))}</p>
        <ul>${['Yearly billing', 'Pay with'].map((k) => attrOf(mero, k) ? `<li>${c.esc(k)}: ${c.esc(attrOf(mero, k))}</li>` : '').join('')}<li>Retailer accounts are free and never use a paid user slot</li></ul>
        ${ext(mero.signupUrl, 'Register', 'btn btn-ghost')}
      </article>` : ''}
    </div>
  </div>
</section>

<section class="sec reach">
  <div class="wrap reach-in">
    <div>
      <h2>See Amigaa on your own business</h2>
      <p class="lead">Tell us your website and the questions customers ask most. We'll show you an Amigaa AI teammate trained on them.</p>
      ${quickContact(F)}
      <div class="actions"><a class="btn btn-go" href="${L('contact/#demo')}">Book a demo</a><a class="btn btn-ghost" href="${L('contact/')}">Contact us</a></div>
    </div>
    <div class="reach-glow" aria-hidden="true"></div>
    <div class="reach-card">
      <b>Quick contact</b>
      <p>Usually a reply within one working day.</p>
      ${socialIcons(F, 'socials socials-dark')}
    </div>
  </div>
</section>`
  },
}

const about = {
  path: 'about/',
  group: 'Company',
  label: 'About',
  title: 'About IOXET Labs',
  description: 'IOXET Labs is an AI-first software company in Lalitpur, Nepal, founded in 2025. It makes Amigaa and OneERP.',
  body: ({ F, maybe, esc, PREVIEW, L, A }) => {
    const a = F.about
    const ic = (k) => (k && icon[k] ? `<span class="ic">${icon[k]}</span>` : '')
    const mv = (k, label) => {
      const p = a[k]
      return `<article class="mv-item">${p.image ? `<img class="mv-img" src="${A('img/about/' + p.image)}" alt="" width="800" height="500" loading="lazy">` : ''}<p class="kicker">${label}</p><h2>${esc(p.heading)}</h2><p>${esc(p.text)}</p></article>`
    }
    return `<section class="hero hero-sm">
  <div class="wrap">
    <div class="hero-copy narrow">
      ${a.hero.kicker ? `<p class="kicker">${esc(a.hero.kicker)}</p>` : ''}
      <h1>${esc(a.hero.heading)}</h1>
      <p class="lead">${esc(a.hero.lead)}</p>
    </div>
  </div>
</section>
${a.stats.length ? `<section class="sec">
  <div class="wrap">
    <dl class="stats n${a.stats.length}">
      ${a.stats.map((x) => `<div><dt>${x.icon ? `<span class="si">${icon[x.icon] || ''}</span>` : ''}${esc(x.label)}</dt><dd>${esc(x.value)}</dd></div>`).join('\n      ')}
    </dl>
  </div>
</section>` : ''}
<section class="sec sec-tint">
  <div class="wrap split-in mv${a.mission.image || a.vision.image ? ' has-img' : ''}">
    ${mv('mission', 'Our mission')}
    ${mv('vision', 'Our vision')}
  </div>
</section>
${a.values.items.length ? `<section class="sec">
  <div class="wrap">
    <div class="head"><h2>${esc(a.values.heading)}</h2>${a.values.intro ? `<p>${esc(a.values.intro)}</p>` : ''}</div>
    <div class="grid-caps">${a.values.items.map((v) => `<article class="card">${ic(v.icon)}<h3>${esc(v.title)}</h3><p>${esc(v.text)}</p></article>`).join('')}</div>
  </div>
</section>` : ''}
${teamSections(F, PREVIEW, A)}
<section class="sec closing"><div class="wrap closing-in">
  <div><h2>Talk to us</h2><p>Questions about Amigaa, OneERP or working with our team? We'll get back to you.</p></div>
  <a class="btn" href="${L('contact/')}">Contact us</a>
</div></section>`
  },
}

// Contact form. A plain HTML form with no scripts: it posts to /api/contact, which nginx passes to the
// admin backend (backend/). The backend answers with a redirect to one of the three pages below.
const TOPICS = ['Amigaa demo', 'OneERP demo', 'Pricing', 'Partnership', 'Something else']
const REPLY_BY = ['Email', 'Phone call', 'WhatsApp', 'Video call']

const contact = {
  path: 'contact/',
  group: 'Company',
  label: 'Contact',
  title: 'Contact IOXET Labs | Book an Amigaa demo',
  description: 'Book a demo of Amigaa or OneERP, or get in touch with IOXET Labs in Lalitpur, Nepal.',
  body: ({ F, need, maybe, esc, has, L, PREVIEW }) => {
    const opts = (list, sel) => list.map((v) => `<option${v === sel ? ' selected' : ''}>${esc(v)}</option>`).join('')
    // The preview can't reach the backend, so its form only shows the thanks page.
    const action = PREVIEW ? L('contact/thanks/') : '/api/contact'
    const method = PREVIEW ? 'get' : 'post'
    return `<section class="hero hero-sm">
  <div class="wrap">
    <div class="hero-copy narrow">
      <h1>Talk to us</h1>
      <p class="lead">Questions about Amigaa or OneERP, or ready to see a demo? Send us a message and we'll get back to you.</p>
    </div>
  </div>
</section>
<section class="sec">
  <div class="wrap contact-split">
    ${contactAside(F)}
    <form class="plan plan-main contact-form" id="demo" method="${method}" action="${action}">
      <h2>Book a demo or ask a question</h2>
      <div class="fld-row">
        <div class="fld"><label for="cf-name">Your name</label><input id="cf-name" name="name" type="text" autocomplete="name" required minlength="2" maxlength="100"></div>
        <div class="fld"><label for="cf-email">Work email</label><input id="cf-email" name="email" type="email" autocomplete="email" required maxlength="200"></div>
      </div>
      <div class="fld-row">
        <div class="fld"><label for="cf-company">Company <span class="opt">optional</span></label><input id="cf-company" name="company" type="text" autocomplete="organization" maxlength="150"></div>
        <div class="fld"><label for="cf-phone">Phone <span class="opt">optional</span></label><input id="cf-phone" name="phone" type="tel" autocomplete="tel" maxlength="40"></div>
      </div>
      <div class="fld-row">
        <div class="fld"><label for="cf-topic">About</label><select id="cf-topic" name="topic">${opts(TOPICS, 'Amigaa demo')}</select></div>
        <div class="fld"><label for="cf-reply">Best way to reach you</label><select id="cf-reply" name="reply_by">${opts(REPLY_BY, 'Email')}</select></div>
      </div>
      <div class="fld"><label for="cf-msg">Message</label><textarea id="cf-msg" name="message" rows="5" required minlength="5" maxlength="5000" placeholder="What does your team do, and what would you like Amigaa or OneERP to help with?"></textarea></div>
      <div class="hp" aria-hidden="true"><label for="cf-site">Leave this empty</label><input id="cf-site" name="website" type="text" tabindex="-1" autocomplete="off"></div>
      <button class="btn" type="submit">Send message</button>
      <p class="small-print">We use your details only to reply to you.${has(F.email) ? ` You can also email <a href="mailto:${esc(F.email)}">${esc(F.email)}</a>.` : ''}</p>
    </form>
  </div>
</section>
${locationCards(F)}`
  },
}

// Where the contact form sends people. Not listed in the sitemap.
const formResult = (slug, kicker, heading, lead) => ({
  path: `contact/${slug}/`,
  noindex: true,
  title: `${heading} | IOXET Labs`,
  description: lead,
  body: ({ L, F, has, esc }) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <p class="kicker">${kicker}</p>
    <h1>${heading}</h1>
    <p class="lead">${lead}</p>
    <div class="actions">${slug === 'thanks'
      ? `<a class="btn" href="${L('')}">Back to the home page</a><a class="btn btn-ghost" href="${L('amigaa/')}">Read about Amigaa</a>`
      : `<a class="btn" href="${L('contact/#demo')}">Back to the form</a>${has(F.email) ? `<a class="btn btn-ghost" href="mailto:${esc(F.email)}">Email ${esc(F.email)}</a>` : ''}`}</div>
  </div></div>
</section>`,
})
const contactThanks = formResult('thanks', 'Message sent', 'Thanks, we have your message', 'Someone from our team will get back to you, usually within one working day.')
const contactProblem = formResult('problem', 'Not sent', 'Your message didn\u2019t go through', 'Something in the form was missing or looked wrong. Go back, check your name, email and message, and send it again.')
const contactBusy = formResult('busy', 'Not sent', 'We couldn\u2019t take your message just now', 'Please try again in a little while, or email us instead.')

// Savings calculator. Every figure comes from the visitor's own inputs; the defaults are
// only starting values they can change. The Amigaa price is a fact (amigaaMonthlyPrice).
const roi = {
  path: 'roi-calculator/',
  group: 'Products',
  label: 'Savings calculator',
  script: true,
  title: 'Savings calculator: staff cost vs Amigaa | IOXET Labs',
  description: 'Compare the yearly cost of answering customer chats and enquiries with staff against an Amigaa plan, using your own salaries and costs.',
  body: ({ F, maybe, has, esc, L }) => {
    const field = (id, label, value, attrs = '', hint = '') =>
      `<div class="fld"><label for="${id}">${label}</label><input id="${id}" name="${id}" type="number" inputmode="decimal" value="${value}" ${attrs}>${hint ? `<small>${hint}</small>` : ''}</div>`
    const price = has(F.amigaaMonthlyPrice) ? esc(F.amigaaMonthlyPrice) : ''
    return `<section class="hero hero-sm">
  <div class="wrap">
    <div class="hero-copy narrow">
      <p class="kicker">Amigaa</p>
      <h1>Staff cost vs Amigaa</h1>
      <p class="lead">Put in your own salaries and costs to compare a year of handling customer chats and enquiries with staff against a year of Amigaa.</p>
    </div>
  </div>
</section>
<section class="sec">
  <div class="wrap calc">
    <form class="calc-form" id="roi" novalidate>
      <fieldset>
        <legend>Your team</legend>
        ${field('staff', 'People answering chats and enquiries', '3', 'min="1" step="1"')}
        ${field('salary', 'Monthly salary per person (NPR)', '20000', 'min="0" step="100"')}
        ${field('basic', 'Basic salary share (%)', '62.25', 'min="0" max="100" step="0.01"', 'The part of the salary that counts as basic pay. The festival bonus and SSF are worked out on it.')}
        <div class="chk"><input id="ssf" name="ssf" type="checkbox" checked><label for="ssf">Employer SSF contribution (20% of basic salary)</label></div>
      </fieldset>
      <fieldset>
        <legend>Insurance per person</legend>
        ${field('med', 'Medical cover (NPR)', '100000', 'min="0" step="1000"')}
        ${field('medRate', 'Medical premium rate (%)', '2.45', 'min="0" max="100" step="0.01"')}
        ${field('acc', 'Accident cover (NPR)', '100000', 'min="0" step="1000"')}
        ${field('accRate', 'Accident premium rate (%)', '0.25', 'min="0" max="100" step="0.01"')}
      </fieldset>
      <fieldset>
        <legend>Amigaa</legend>
        ${field('amigaa', 'Amigaa plan per month (NPR)', price, 'min="0" step="100"', has(F.amigaaMonthlyPrice) ? 'Change it to the plan you would choose.' : `Enter the price of the plan you would choose. ${maybe(F.amigaaMonthlyPrice, 'Amigaa monthly price (the old calculator used NPR 10,000)')}`)}
      </fieldset>
    </form>
    <div class="calc-out" aria-live="polite">
      <p class="calc-js">Turn on JavaScript in your browser to see the results.</p>
      <div class="calc-res" hidden>
        <p class="calc-label">Difference per year</p>
        <p class="calc-big" id="r-diff">-</p>
        <p class="calc-sub" id="r-note"></p>
        <dl class="facts calc-dl">
          <div><dt>Staff, per year</dt><dd id="r-staff">-</dd></div>
          <div><dt>Amigaa, per year</dt><dd id="r-amigaa">-</dd></div>
        </dl>
        <p class="calc-label">Staff cost per year</p>
        <dl class="facts calc-dl">
          <div><dt>Salaries</dt><dd id="r-sal">-</dd></div>
          <div><dt>Festival bonus</dt><dd id="r-bonus">-</dd></div>
          <div><dt>SSF</dt><dd id="r-ssf">-</dd></div>
          <div><dt>Insurance</dt><dd id="r-ins">-</dd></div>
        </dl>
      </div>
      <p class="fine">The festival bonus is one month of basic salary a year. Amigaa answers customer chats and enquiries; it doesn't do everything a person on your team does, so treat this as a rough guide.</p>
      <div class="actions"><a class="btn" href="${L('contact/#demo')}">Book a demo</a></div>
    </div>
  </div>
</section>`
  },
}

const notFound = {
  path: '',
  file: '404.html',
  noindex: true,
  title: 'Page not found | IOXET Labs',
  description: 'This page does not exist.',
  body: ({ L }) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <p class="kicker">404</p>
    <h1>This page doesn't exist</h1>
    <p class="lead">It may have moved when we rebuilt the site.</p>
    <div class="actions"><a class="btn" href="${L('')}">Go to the home page</a></div>
  </div></div>
</section>`,
}

// ---------- Products and Services (admin.ioxet.com > Site content > Products and Services) ----------
// Every product shares one page layout and every service another, filled from its entry.
// Amigaa adds its chat illustration, its three steps and its own closing band.

const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return 'website'
  }
}
const howItWorks = () => `<section class="sec">
  <div class="wrap">
    <div class="head"><h2>How it works</h2></div>
    <ol class="steps">${steps.map(([h, p], i) => `<li><span class="n">${i + 1}</span><h3>${h}</h3><p>${p}</p></li>`).join('')}</ol>
  </div>
</section>`
const oneErpHow = (c) => `<section class="sec">
  <div class="wrap">
    <div class="head"><h2>How to get started</h2><p>From sign-up to running your business in four steps.</p></div>
    ${stepPicker(oneErpSteps, oneErpStepIcons, oneErpLogo(c.A, 26))}
  </div>
</section>`
// The Amigaa page follows the amigaa.com home page (read 17 Dec 2026): its headline, its three
// figures, how it works and its section on leads.
const amigaaStats = () => `<figure class="mock glance-card" aria-label="Amigaa at a glance, as amigaa.com puts it">
  <dl class="glance">
    <div><dt>Platforms supported</dt><dd>4</dd></div>
    <div><dt>Lines of code needed</dt><dd>0</dd></div>
    <div><dt>Teammate availability</dt><dd>24/7</dd></div>
  </dl>
  <ul class="glance-chips">${['Website', 'Messenger', 'WhatsApp', 'Instagram'].map((p) => `<li>${p}</li>`).join('')}</ul>
</figure>`
const amigaaLeads = [
  ['target', 'Knows what visitors want', 'The teammate recognises user intent in every conversation, so it can tell a casual question from a genuine buying signal.'],
  ['globe', 'Leads from web and social', 'Capture inbound leads from your website and from your connected Messenger, WhatsApp and Instagram accounts.'],
  ['bolt', 'Straight to your inbox', 'Every new lead is emailed to you, so your team can follow up while the interest is still fresh.'],
  ['chart', 'Every lead in one place', "Review the details of every lead from every channel in one dashboard, and set your teammate's icon and theme from the same place."],
]
const amigaaAfter = (c) => `<section class="sec">
  <div class="wrap">
    <div class="head"><h2>How it works</h2><p>Whether you're a small shop or a growing company, you can build an AI teammate, brand it and put it in front of customers on every channel, without writing a line of code.</p></div>
    ${stepPicker(steps, stepIcons, amigaaLogo(c.A, 22))}
  </div>
</section>
<section class="sec sec-tint">
  <div class="wrap">
    <div class="head"><h2>Conversations aren't enough. You need leads.</h2><p>Your teammate doesn't just answer questions. It understands what visitors want, captures their details and sends every lead to your inbox and dashboard, so your team can follow up while the interest is still warm.</p></div>
    <div class="grid-caps">${cards(amigaaLeads)}</div>
  </div>
</section>`
const amigaaCta = ({ L }) => `<section class="cta">
  <div class="wrap cta-in">
    <h2>Ready to chat smarter?</h2>
    <p>Build an AI teammate that answers your customers and captures leads on every channel. No code required.</p>
    <a class="btn btn-light" href="${L('contact/#demo')}">Book a demo</a>
  </div>
</section>`
const EXTRAS = {
  amigaa: { strip: channels, hero: amigaaStats, after: amigaaAfter, cta: amigaaCta, tagline: 'The teammate who never misses a message.', taglines: ['Like a good salesperson, without the wait.', 'Answers like your team, on every channel.'], logo: (A) => amigaaLogo(A, 56) },
  oneerp: { strip: oneErpModules.map(([, h]) => h), after: oneErpHow, logo: (A) => oneErpLogo(A, 64) },
  meroerp: { logo: (A) => meroErpLogo(A, 64) },
}

// The buttons on every product and service page, from its entry in the admin: Register
// (registration link), Customer sign-in (sign-in link) and Visit <site> (external website),
// with Book a demo or Get in touch. Register leads when there is one.
export function offerButtons(o, { L, esc }) {
  const product = o.kind === 'product'
  return [
    o.signupUrl ? ext(esc(o.signupUrl), 'Register', 'btn') : '',
    `<a class="btn${o.signupUrl ? ' btn-ghost' : ''}" href="${L('contact/#demo')}">${product ? 'Book a demo' : 'Get in touch'}</a>`,
    o.signinUrl ? ext(esc(o.signinUrl), 'Customer sign-in', 'btn btn-ghost') : '',
    o.externalUrl ? ext(esc(o.externalUrl), `Visit ${esc(hostOf(o.externalUrl))}`, 'btn btn-ghost') : '',
  ].join('')
}

// The same links, small, under a product on the Products page.
const offerLinks = (o, { esc }) => {
  const l = [
    o.externalUrl ? ext(esc(o.externalUrl), 'Website') : '',
    o.signupUrl ? ext(esc(o.signupUrl), 'Register') : '',
    o.signinUrl ? ext(esc(o.signinUrl), 'Customer sign-in') : '',
  ].filter(Boolean)
  return l.length ? `<p class="offer-links">${l.join('')}</p>` : ''
}

const offerCta = (o, { L, esc }) => `<section class="cta">
  <div class="wrap cta-in">
    <h2>Talk to us about ${esc(o.name)}</h2>
    <p>Tell us about your business and what you need. We'll get back to you, usually within one working day.</p>
    <a class="btn btn-light" href="${L('contact/#demo')}">${o.kind === 'product' ? 'Book a demo' : 'Get in touch'}</a>
  </div>
</section>`

// Posts linked to a product or service in the admin, listed on its page.
function relatedPosts(o, c) {
  const list = resources.related(o.id).slice(0, 6)
  if (!list.length) return ''
  return `<section class="sec"><div class="wrap">
    <div class="head"><h2>Read more about ${c.esc(o.name)}</h2></div>
    <div class="grid3 posts">${list.map((p) => postCard(p, c)).join('\n')}</div>
  </div></section>`
}

function offeringPage(o) {
  const x = EXTRAS[o.id] || EXTRAS[o.slug] || {}
  const product = o.kind === 'product'
  return {
    path: pathOf(o),
    group: product ? 'Products' : 'Services',
    label: o.name,
    section: o.name,
    title: o.seoTitle || `${o.name} | IOXET Labs`,
    description: o.seoDescription || o.oneLiner,
    body: (c) => {
      const { L, esc } = c
      const buttons = offerButtons(o, c)
      const copy = `<div class="hero-copy${x.hero ? '' : ' narrow'}">
      ${x.tagline ? `<p class="prod-mark">${x.logo(c.A)}<span class="pill">by IOXET Labs</span></p>
      <h1>${esc(x.tagline)}</h1>${x.taglines ? `
      <ul class="taglines">${x.taglines.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}` : x.logo ? `<h1 class="prod-mark">${x.logo(c.A)}</h1>` : `<p class="kicker">${product ? 'Product' : 'Service'}</p>
      <h1>${esc(o.name)}</h1>`}
      <p class="lead">${esc(o.oneLiner)}</p>
      <div class="actions">${buttons}</div>
      ${o.trial ? `<p class="fine">${esc(o.trial)}</p>` : ''}
    </div>`
      const who = o.audience ? `<p class="kicker">Who it's for</p><p>${esc(o.audience)}</p>` : ''
      const overview = o.details
        ? `<section class="sec"><div class="wrap split-in${product ? '' : ' split-top'}"><div><h2>About ${esc(o.name)}</h2>${who}</div><div class="prose">${renderBody(o.details, textLink(L))}</div></div></section>`
        : o.audience ? `<section class="sec"><div class="wrap"><div class="head"><h2>Who it's for</h2><p>${esc(o.audience)}</p></div></div></section>` : ''
      const features = o.features?.length ? `<section class="sec sec-tint"><div class="wrap">
    <div class="head"><h2>${product ? 'What it does' : 'What you get'}</h2></div>
    <div class="grid-caps">${o.features.map((l, i) => {
        const [h, t] = splitLine(l)
        return `<article class="card">${h ? `<h3>${esc(h)}</h3>` : ''}<p>${esc(t)}</p></article>`
      }).join('')}</div>
  </div></section>` : ''
      const benefits = o.benefits?.length ? `<section class="sec"><div class="wrap">
    <div class="head"><h2>How it helps</h2></div>
    <ul class="benefits">${o.benefits.map((l) => {
        const [h, t] = splitLine(l)
        return `<li><span class="ic">${icon.check}</span><p>${h ? `<b>${esc(h)}</b> ` : ''}${esc(t)}</p></li>`
      }).join('')}</ul>
  </div></section>` : ''
      const facts = [
        ...(o.attributes || []).map((a) => [a.label, a.value]),
        ...(o.dataStorage ? [['Your data', o.dataStorage]] : []),
        ...(o.trial ? [['Trial or pilot', o.trial]] : []),
      ]
      const details = facts.length ? `<section class="sec${o.benefits?.length ? ' sec-tint' : ''}"><div class="wrap"><div class="head"><h2>The details</h2></div><dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></div></section>` : ''
      return `<section class="hero hero-sm">
  <div class="wrap${x.hero ? ' hero-in' : ''}">
    ${copy}
    ${x.hero ? x.hero() : ''}
  </div>
</section>
${overview}
${features}
${product ? wordStrip(`What ${esc(o.name)} covers`, x.strip || (o.features || []).map((l) => splitLine(l)[0]).filter(Boolean).map(esc)) : ''}
${x.after ? x.after(c) : ''}
${benefits}
${details}
${product ? useCases(c, o.name) : ''}
${relatedPosts(o, c)}
${x.cta ? x.cta(c) : offerCta(o, c)}`
    },
  }
}

const liveProducts = liveOf(FACTS, 'product')
const liveServices = liveOf(FACTS, 'service')

// Resources: posts published in admin.ioxet.com > Posts (src/posts-pages.mjs).
const resources = resourcePages(POSTS, FACTS, [...liveProducts, ...liveServices].map((o) => ({ id: o.id, name: o.name, path: pathOf(o) })))

// The Products and Services pages: a card for each live entry.
const offerList = (kind, list) => ({
  path: kind === 'product' ? 'products/' : 'services/',
  group: kind === 'product' ? 'Products' : 'Services',
  label: kind === 'product' ? 'All products' : 'All services',
  section: kind === 'product' ? 'Products' : 'Services',
  title: kind === 'product' ? 'Products | IOXET Labs' : 'Services | IOXET Labs',
  description: kind === 'product'
    ? `Software made by IOXET Labs: ${list.map((o) => o.name).join(', ')}.`
    : `Services from IOXET Labs: ${list.map((o) => o.name).join(', ')}.`,
  body: ({ L, esc }) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <h1>${kind === 'product' ? 'Our products' : 'AI consulting and software development'}</h1>
    <p class="lead">${kind === 'product' ? 'Software we build and run at IOXET Labs.' : 'Strategic consulting on your AI roadmap and its implementation, and development services that help your business reach its full potential.'}</p>
  </div></div>
</section>
<section class="sec"><div class="wrap">
  ${list.length ? `<div class="grid3 offers">${list.map((o) => `<article class="card offer"><div class="prod-art" aria-hidden="true"></div><h2><a href="${L(pathOf(o))}">${esc(o.name)}</a></h2><p>${esc(o.oneLiner)}</p>${kind === 'product' ? offerLinks(o, { esc }) : ''}<p class="more"><a href="${L(pathOf(o))}" aria-hidden="true" tabindex="-1">More about ${esc(o.name)}</a></p></article>`).join('')}</div>`
    : `<p class="lead">Nothing is listed here right now. <a href="${L('contact/')}">Ask us</a> what we can do for you.</p>`}
</div></section>`,
})

// A product's logo for the menu: src/img/<address>.svg, with its width worked out from its viewBox.
function productLogo(slug) {
  const file = new URL(`./img/${slug}.svg`, import.meta.url)
  if (!existsSync(file)) return null
  const vb = readFileSync(file, 'utf8').match(/viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/)
  return { src: `img/${slug}.svg`, ratio: vb ? Number(vb[1]) / Number(vb[2]) : 3 }
}

// The header's Products, Services and Resources menus and the footer's Products column.
// Resources appears once there are FAQs or posts: FAQs first, then each post category, which
// opens the list of its posts. FAQ posts are shown on the FAQs page, so they get no second item.
const hasFaq = faqsOf(FACTS).length > 0 || resources.byCategory('faqs').length > 0
export const menus = {
  products: liveProducts.map((o) => [pathOf(o), o.name]),
  services: liveServices.map((o) => [pathOf(o), o.name]),
  resources: [...(hasFaq ? [['faq/', 'FAQs']] : []), ...resources.menu.filter(([to]) => !(hasFaq && to === 'resources/faqs/'))],
  resourcesHome: POSTS.length ? 'resources/' : 'faq/',
  // The Products mega menu: each live product with its logo (src/img/<address>.svg, if there is one) and one line.
  productsMega: liveProducts.map((o) => ({ to: pathOf(o), name: o.name, line: o.oneLiner, logo: productLogo(o.slug) })),
}

// ---------- Other pages (admin.ioxet.com > Site content > Other pages) ----------

// A path such as "contact/" in the text becomes a link that works from this page.
const textLink = (L) => (p) => {
  const [path, hash] = p.split('#')
  const dir = path === '' || path.endsWith('/') ? path : path + '/'
  return L(hash ? `${dir}#${hash}` : dir)
}

// Terms of Use and Privacy Policy. The search title and description can be set in the admin.
const legalPage = (key) => {
  const p = legalOf(FACTS, key)
  const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  return {
    path: LEGAL[key].path,
    group: 'Help and legal',
    label: p.title,
    title: p.seoTitle || `${p.title} | IOXET Labs`,
    description: p.seoDescription || p.intro || `${p.title} of IOXET Labs.`,
    body: ({ esc, L }) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <h1>${esc(p.title)}</h1>
    ${p.intro ? `<p class="lead">${esc(p.intro)}</p>` : ''}
    ${p.updated ? `<p class="small-print">Last updated ${esc(fmtDate(p.updated))}</p>` : ''}
  </div></div>
</section>
<section class="sec"><div class="wrap"><div class="prose">
${renderBody(p.body, textLink(L))}
</div></div></section>`,
  }
}
const terms = legalPage('terms')
const privacy = legalPage('privacy')

// FAQs: question and answer pairs, opened one at a time with no script.
const faqList = faqsOf(FACTS)
const faqPosts = resources.byCategory('faqs')
const faq = {
  path: 'faq/',
  group: 'Resources',
  label: 'FAQs',
  title: 'Frequently asked questions | IOXET Labs',
  description: 'Answers to common questions about IOXET Labs, Amigaa and OneERP.',
  body: ({ esc, L }) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <h1>Frequently asked questions</h1>
    <p class="lead">Can't find your answer? <a href="${L('contact/')}">Ask us</a>.</p>
  </div></div>
</section>
<section class="sec"><div class="wrap"><div class="faq">
${faqList.map((f) => `<details class="faq-item"><summary>${esc(f.q)}</summary><div class="prose">${renderBody(f.a, textLink(L))}</div></details>`).join('\n')}
</div>${faqPosts.length ? `
<div class="faq-more"><h2>Longer answers</h2><ul>${faqPosts.map((p) => `<li><a href="${L(`resources/faqs/${p.slug}/`)}">${esc(p.title)}</a></li>`).join('')}</ul></div>` : ''}
</div></section>`,
}

// Sitemap: every listed page by group, made at build time, so it never needs editing.
const SITEMAP_GROUPS = ['Products', 'Services', 'Resources', 'Company', 'Help and legal']
const sitemap = {
  path: 'sitemap/',
  group: 'Help and legal',
  label: 'Sitemap',
  title: 'Sitemap | IOXET Labs',
  description: 'All pages on the IOXET Labs website.',
  body: ({ esc, L }) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <h1>All pages</h1>
  </div></div>
</section>
<section class="sec"><div class="wrap"><div class="sitemap">
${SITEMAP_GROUPS.map((g) => {
    const list = pages.filter((x) => x.group === g && !x.noindex && !x.file)
    return list.length ? `<div><h2>${esc(g)}</h2><ul>${list.map((x) => `<li><a href="${L(x.path)}">${esc(x.label)}</a></li>`).join('')}</ul></div>` : ''
  }).join('\n')}
</div></div></section>`,
}

// The links at the bottom right of every page, next to the copyright line.
export const footerLegal = [
  ['terms/', terms.label],
  ['privacy/', privacy.label],
  ...(faqList.length || faqPosts.length ? [['faq/', 'FAQs']] : []),
  ['sitemap/', 'Sitemap'],
]

export const pages = [home, offerList('product', liveProducts), ...liveProducts.map(offeringPage), roi, offerList('service', liveServices), ...liveServices.map(offeringPage), ...resources.pages, about, contact, ...(faqList.length || faqPosts.length ? [faq] : []), terms, privacy, sitemap, contactThanks, contactProblem, contactBusy, notFound]
