// Page content for www.ioxet.com. Facts come from src/facts.mjs; wording marked draft()
// is IOXET's own earlier product copy, rewritten, and still needs a final read by the team.

const ext = (href, label, cls = '') =>
  `<a class="${cls}" href="${href}" rel="noopener noreferrer">${label}</a>`

// Icons are inline SVG with presentation attributes only, so the strict CSP needs no exceptions.
const icon = {
  doc: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l5 5v13H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 3v5h5M10 13h6M10 17h6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  chat: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 10h8M8 13h5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  eye: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  flow: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="7" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="14" width="7" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6.5 10v4a3 3 0 0 0 3 3H14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  chart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20V4M4 20h16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M8 15l4-4 3 3 5-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  ops: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  people: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="8" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.5 3.5 0 0 1 0 7M18 14.8c1.8.8 3 2.6 3.5 5.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  coin: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  box: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M3 7.5 12 12l9-4.5M12 12v9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  cart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.4 11h10.8L21 8H6.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9" cy="19.5" r="1.5" fill="currentColor"/><circle cx="17" cy="19.5" r="1.5" fill="currentColor"/></svg>',
  shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8.5 12l2.5 2.5 4.5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7.5" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
}

const cards = (items) =>
  items.map(([ic, h, p]) => `<article class="card"><span class="ic">${icon[ic]}</span><h3>${h}</h3><p>${p}</p></article>`).join('')

const capabilities = [
  ['doc', 'Learns your business', 'Train it on your documents, web pages (it can crawl a whole site), FAQs and your own instructions.'],
  ['chat', 'Answers on every channel', 'One chatbot for your website, Messenger, WhatsApp and Instagram, answering customers at any hour.'],
  ['people', 'Captures leads', 'Chats become leads, delivered to your team or straight into your own system through an API endpoint.'],
  ['flow', 'Email agent', 'Connect a Google, Outlook or Zoho mailbox and let an AI email agent help with your inbox.'],
  ['ops', 'Your brand, your rules', 'Set the name, icon, colours and how it behaves. No code required.'],
  ['chart', 'Usage and analytics', 'See conversations, busy hours and usage for each agent, and add teams as you grow.'],
]

const steps = [
  ['Build and train', 'Add your documents, web pages and FAQs so Amigaa knows your business.'],
  ['Set its behaviour', 'Choose its name, look and how it should answer your customers.'],
  ['Deploy everywhere', 'Add it to your website with one script tag, then connect WhatsApp, Messenger and Instagram.'],
]

const oneErpModules = [
  ['coin', 'Accounting', 'Billing, expense tracking and a real-time view of your finances.'],
  ['box', 'Supply chain', 'Purchasing, inventory and shipments in one flow.'],
  ['people', 'HRMS', 'People, roles and HR records next to the rest of the business.'],
  ['cart', 'E-commerce', 'Products, orders and stock for selling online.'],
  ['ops', 'Operations', 'Day-to-day processes, with custom reports and dashboards.'],
  ['spark', 'AI and insights', 'AI built into every module, according to oneerpx.com.'],
]

// A ribbon of thin rings that turns slowly in 3D. Pure CSS, no script; each ring's place comes from its
// position (nth-child) in styles.css, so no inline styles are needed under the strict CSP.
const escT = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
// One link per number when the phone field holds several, split on commas, slashes or semicolons.
export function telLinks(value, sep = ', ') {
  return String(value).split(/[,;/]/).map((n) => n.trim()).filter(Boolean)
    .map((n) => `<a href="tel:${escT(n.replace(/[^+\d]/g, ''))}">${escT(n)}</a>`).join(sep)
}

export function orbit(kind) {
  return `<div class="orbit orbit-${kind}" aria-hidden="true"><div class="orbit-spin">${'<i></i>'.repeat(36)}</div></div>`
}

function mock() {
  return `<figure class="mock" aria-label="Illustration of an Amigaa chatbot answering a customer">
  ${orbit('mock')}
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

function useCases({ F, maybe, has, PREVIEW }) {
  const filled = F.useCases.filter((u) => has(u.automated) && has(u.result))
  if (!PREVIEW && !filled.length) return ''
  const list = PREVIEW ? F.useCases : filled
  return `<section class="band" id="use-cases">
  <div class="wrap">
    <div class="head"><h2>Where it's already working</h2><p>Real results from teams using Amigaa and OneERP.</p></div>
    <div class="grid3">${list
      .map(
        (u) => `<article class="case">
      <span class="tag">${u.product}</span>
      <h3>${maybe(u.who, 'Customer, or a description like "A distributor in Lalitpur"')}</h3>
      <p><b>Automated:</b> ${maybe(u.automated, 'What was automated')}</p>
      <p class="result">${maybe(u.result, 'The result, as a figure you can stand behind')}</p>
    </article>`,
      )
      .join('')}</div>
  </div>
</section>`
}

function cta({ L }) {
  return `<section class="cta">
  ${orbit('cta')}
  <div class="wrap cta-in">
    <h2>See Amigaa on your own business</h2>
    <p>Tell us your website and the questions customers ask most. We'll show you an Amigaa chatbot trained on them.</p>
    <a class="btn btn-light" href="${L('contact/#demo')}">Book a demo</a>
  </div>
</section>`
}

const home = {
  path: '',
  title: 'Amigaa by IOXET Labs: AI chatbots that answer customers and capture leads',
  description:
    'IOXET Labs makes Amigaa, a no-code AI chatbot for your website, Messenger, WhatsApp and Instagram, and OneERP, an all-in-one ERP. Built in Lalitpur, Nepal.',
  body: (c) => {
    const { L, F, maybe, need } = c
    return `<section class="hero">
  <div class="wrap hero-in">
    <div class="hero-copy">
      <p class="kicker">Amigaa by IOXET Labs</p>
      <h1>An AI chatbot that answers your customers and captures leads.</h1>
      <p class="lead">Build it without writing code. Deploy it to your website, Messenger, WhatsApp and Instagram, and capture leads automatically.</p>
      <div class="actions"><a class="btn" href="${L('contact/#demo')}">Book a demo</a><a class="btn btn-ghost" href="${L('#how')}">How it works</a></div>
      <p class="fine">${maybe(F.amigaaTrial, 'Trial or pilot offer, e.g. "Free 30-day pilot"')}</p>
    </div>
    ${mock()}
  </div>
</section>

<section class="sec" id="for">
  <div class="wrap">
    <div class="head"><h2>Built for businesses, big or small</h2><p>Customers expect instant answers. Amigaa gives them one on every platform they use, and turns each conversation into a real opportunity.</p></div>
    <div class="grid3">${cards([
      ['people', 'Sales', 'Every chat can become a lead, with the details your sales team needs to follow up.'],
      ['chat', 'Customer support', 'Common questions answered at any hour, from what you taught it, on the channel the customer chose.'],
      ['ops', 'Owners and small teams', 'No developers, no servers to manage and no separate setup for each platform.'],
    ])}</div>
  </div>
</section>

<section class="sec sec-tint" id="how">
  <div class="wrap">
    <div class="head"><h2>How it works</h2><p>Build once, deploy everywhere, and never miss a lead.</p></div>
    <ol class="steps">${steps.map(([h, p], i) => `<li><span class="n">${i + 1}</span><h3>${h}</h3><p>${p}</p></li>`).join('')}</ol>
  </div>
</section>

<section class="sec" id="can">
  <div class="wrap">
    <div class="head"><h2>What Amigaa can do</h2><p>Everything you need to run AI conversations with your customers.</p></div>
    <div class="grid-caps">${cards(capabilities)}</div>
    <p class="more"><a href="${L('amigaa/')}">More about Amigaa →</a>${F.amigaaUrl ? ` · ${ext(c.esc(F.amigaaUrl), 'amigaa.com →')}` : ''}</p>
  </div>
</section>

${useCases(c)}

<section class="sec split" id="oneerp">
  <div class="wrap split-in">
    <div>
      <p class="kicker">Also from IOXET</p>
      <h2>OneERP runs the whole business in one place</h2>
      <p class="lead">Accounting, supply chain, HR, e-commerce and operations in a single platform, with AI built into every module.</p>
      <div class="actions"><a class="btn" href="${L('oneerp/')}">Explore OneERP</a>${ext(F.oneErpStartUrl, 'Start for free', 'btn btn-ghost')}</div>
    </div>
    <ul class="chips">${oneErpModules.map(([ic, h]) => `<li><span class="ic">${icon[ic]}</span>${h}</li>`).join('')}</ul>
  </div>
</section>

<section class="sec sec-tint" id="pricing">
  <div class="wrap">
    <div class="head"><h2>Pricing</h2><p>Choose a plan that fits your team, and top up when you need more.</p></div>
    <div class="plans">
      <article class="plan plan-main">
        <h3>Amigaa</h3>
        <p class="price">${maybe(F.amigaaPricing, 'Amigaa price, e.g. "From NPR X per month"', (v) => c.esc(v)) || 'Plans for every size'}</p>
        <ul><li>Subscription plans for your team</li><li>Top up credits any time without changing your plan</li><li>Enterprise: custom pricing for your needs</li>${maybe(F.amigaaTrial, 'Trial or pilot offer', (v) => `<li>${c.esc(v)}</li>`)}</ul>
        <a class="btn" href="${L('contact/#demo')}">Book a demo</a>
        <p class="fine"><a href="${L('roi-calculator/')}">Compare it with your staff costs</a></p>
      </article>
      <article class="plan">
        <h3>OneERP</h3>
        <p class="price">${maybe(F.oneErpPricing, 'OneERP price per user or per month', (v) => c.esc(v)) || 'Start for free'}</p>
        <ul><li>Accounting, supply chain, HRMS, e-commerce, operations</li><li>${maybe(F.oneErpFreePlan, 'What the free start includes') || 'Free sign-up on oneerpx.com'}</li><li>Plans and prices on oneerpx.com</li></ul>
        ${ext(F.oneErpStartUrl, 'Start for free', 'btn btn-ghost')}
      </article>
    </div>
  </div>
</section>

${cta(c)}`
  },
}

const amigaa = {
  path: 'amigaa/',
  title: 'Amigaa: no-code AI chatbots for your business | IOXET Labs',
  description: 'Build an AI chatbot without code, train it on your business, deploy it to your website, Messenger, WhatsApp and Instagram, and capture leads automatically.',
  body: (c) => {
    const { L, F, maybe } = c
    const facts = [
      ['Works with', maybe(F.amigaaIntegrations, 'Systems it connects to today')],
      ['Languages', maybe(F.amigaaLanguages, 'Languages it handles, e.g. English and Nepali')],
      ['Your data', maybe(F.amigaaDataHosting, 'Where customer data is stored and processed')],
    ].filter(([, v]) => v)
    return `<section class="hero hero-sm">
  <div class="wrap hero-in">
    <div class="hero-copy">
      <p class="kicker">Product</p>
      <h1>Amigaa</h1>
      <p class="lead">Build AI chatbots for your business without writing code. Deploy to your website, Messenger, WhatsApp and Instagram, and capture leads automatically.</p>
      <div class="actions"><a class="btn" href="${L('contact/#demo')}">Book a demo</a>${F.amigaaUrl ? ext(c.esc(F.amigaaUrl), 'Visit amigaa.com', 'btn btn-ghost') : ''}</div>
    </div>
    ${mock()}
  </div>
</section>
<section class="sec">
  <div class="wrap split-in">
    <div><h2>Why we built it</h2></div>
    <div class="prose"><p>Customers expect instant answers, but building a chatbot used to mean hiring developers, managing servers and wiring up every platform separately. Leads from chats slipped through the cracks.</p><p>Amigaa brings it all together: build once, deploy everywhere, and never miss a lead.</p></div>
  </div>
</section>
<section class="sec sec-tint">
  <div class="wrap">
    <div class="head"><h2>What it does</h2></div>
    <div class="grid-caps">${cards(capabilities)}</div>
  </div>
</section>
<section class="sec">
  <div class="wrap">
    <div class="head"><h2>How it works</h2></div>
    <ol class="steps">${steps.map(([h, p], i) => `<li><span class="n">${i + 1}</span><h3>${h}</h3><p>${p}</p></li>`).join('')}</ol>
  </div>
</section>
${facts.length ? `<section class="sec"><div class="wrap"><div class="head"><h2>The details</h2></div><dl class="facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div></section>` : ''}
${cta(c)}`
  },
}

const oneerp = {
  path: 'oneerp/',
  title: 'OneERP: all-in-one ERP | IOXET Labs',
  description: 'OneERP brings accounting, supply chain, HRMS, e-commerce and operations into one platform, with AI in every module.',
  body: ({ F, maybe }) => `<section class="hero hero-sm">
  <div class="wrap">
    <div class="hero-copy narrow">
      <p class="kicker">Product</p>
      <h1>OneERP</h1>
      <p class="lead">One platform for manufacturing, CRM, supply chain and finance. Start small with the modules you need and add more as you grow.</p>
      <div class="actions">${ext(F.oneErpStartUrl, 'Start for free', 'btn')}${ext(F.oneErpUrl + '/pricing', 'See plans', 'btn btn-ghost')}</div>
      <p class="fine">Already a customer? ${ext(F.oneErpLoginUrl, 'Log in to OneERP')}</p>
    </div>
  </div>
</section>
<section class="sec">
  <div class="wrap">
    <div class="head"><h2>Modules</h2><p>Each one works alone and shares its data with the rest.</p></div>
    <div class="grid3">${cards(oneErpModules)}</div>
  </div>
</section>
<section class="sec sec-tint">
  <div class="wrap split-in">
    <div><h2>Price</h2><p class="lead">${maybe(F.oneErpPricing, 'OneERP price per user or per month') || 'Plans and prices are on oneerpx.com.'}</p><p>${maybe(F.oneErpFreePlan, 'What the free start includes')}</p></div>
    <div class="actions">${ext(F.oneErpStartUrl, 'Start for free', 'btn')}</div>
  </div>
</section>`,
}

const about = {
  path: 'about/',
  title: 'About IOXET Labs',
  description: 'IOXET Labs is an AI-first software company in Lalitpur, Nepal, founded in 2025. It makes Amigaa and OneERP.',
  body: ({ F, maybe, esc, PREVIEW, L, A }) => `<section class="hero hero-sm">
  <div class="wrap">
    <div class="hero-copy narrow">
      <p class="kicker">About</p>
      <h1>We build software that does real work.</h1>
      <p class="lead">${esc(F.company)} is an AI-first product company in ${esc(F.city)}. We make two products: Amigaa, for AI chatbots that answer customers and capture leads, and OneERP, for running the whole business in one place.</p>
    </div>
  </div>
</section>
<section class="sec">
  <div class="wrap">
    <dl class="stats">
      <div><dt>Founded</dt><dd>${esc(F.founded)}</dd></div>
      <div><dt>Team</dt><dd>${esc(F.teamSize)}</dd></div>
      <div><dt>Products</dt><dd>2</dd></div>
      <div><dt>Based in</dt><dd>Lalitpur</dd></div>
    </dl>
  </div>
</section>
<section class="sec sec-tint">
  <div class="wrap split-in">
    <div>
      <p class="kicker">Our mission</p>
      <h2>Empowering businesses with software that does the work</h2>
      <p>To give businesses products that drive growth, make work easier for their people and create lasting value.</p>
    </div>
    <div>
      <p class="kicker">Our vision</p>
      <h2>Shaping how businesses run</h2>
      <p>To be known as a leading product company that shapes how businesses operate and connect with their customers.</p>
    </div>
  </div>
</section>
<section class="sec">
  <div class="wrap">
    <div class="head"><h2>Our core values</h2><p>These guide how we build our products and how we work with our customers and each other.</p></div>
    <div class="grid-caps">${cards([
      ['spark', 'Innovation', 'We keep exploring new technology so our products get better with every release.'],
      ['shield', 'Quality', 'Our products have to be reliable, fast and safe with your data.'],
      ['people', 'Collaboration', 'We work closely with our customers and build what they actually need.'],
      ['flow', 'Growth', 'We keep learning and improving, for our team and for the businesses that use our products.'],
    ])}</div>
  </div>
</section>
${
  F.team || PREVIEW
    ? `<section class="sec"><div class="wrap"><div class="head"><h2>Leadership team</h2></div>${
        F.team
          ? `<ul class="team">${F.team.map((m) => `<li>${m.photo ? `<img src="${A('img/team/' + m.photo)}" alt="" width="240" height="240" loading="lazy">` : ''}<b>${esc(m.name)}</b><span>${esc(m.position)}</span>${m.bio ? `<p>${esc(m.bio)}</p>` : ''}${m.links?.length ? `<p class="team-links">${m.links.map((u) => `<a href="${esc(u)}" rel="noopener noreferrer">${u.includes('linkedin.com') ? 'LinkedIn' : u.includes('x.com') ? 'X' : 'Profile'}<span class="sr">: ${esc(m.name)}</span></a>`).join(' · ')}</p>` : ''}</li>`).join('')}</ul>`
          : `<p>${maybe(null, 'Team members to show, with roles (or leave out)')}</p>`
      }</div></section>`
    : ''
}
<section class="sec"><div class="wrap"><p class="more"><a href="${L('contact/')}">Get in touch →</a></p></div></section>`,
}

const services = {
  path: 'services/',
  title: 'Setup and training | IOXET Labs',
  description: 'IOXET Labs helps teams set up Amigaa and OneERP: setup, data migration, connections to existing systems and staff training.',
  body: (c) => `<section class="hero hero-sm">
  <div class="wrap">
    <div class="hero-copy narrow">
      <p class="kicker">Setup and training</p>
      <h1>Help getting started with our products</h1>
      <p class="lead">When you choose Amigaa or OneERP, our team can help you get it running well.</p>
    </div>
  </div>
</section>
<section class="sec">
  <div class="wrap">
    <div class="grid-caps">${cards([
      ['ops', 'Setup', 'We configure the product around how your business already works.'],
      ['box', 'Data migration', 'We move your existing records in and check they arrived complete.'],
      ['flow', 'Connections', 'We link the product to the systems you keep using.'],
      ['people', 'Training', 'Hands-on sessions so your staff are confident from day one.'],
    ])}</div>
  </div>
</section>
${cta(c)}`,
}

// Contact form. A plain HTML form with no scripts: it posts to /api/contact, which nginx passes to the
// admin backend (backend/). The backend answers with a redirect to one of the three pages below.
const TOPICS = ['Amigaa demo', 'OneERP demo', 'Pricing', 'Partnership', 'Something else']
const REPLY_BY = ['Email', 'Phone call', 'WhatsApp', 'Video call']

const contact = {
  path: 'contact/',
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
      <p class="kicker">Contact</p>
      <h1>Talk to us</h1>
      <p class="lead">Questions about Amigaa or OneERP, or ready to see a demo? Send us a message and we'll get back to you.</p>
    </div>
  </div>
</section>
<section class="sec">
  <div class="wrap split-in">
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
    <dl class="facts">
      <div><dt>Email</dt><dd>${has(F.email) ? `<a href="mailto:${esc(F.email)}">${esc(F.email)}</a>` : need(F.email, 'Contact email')}</dd></div>
      ${maybe(F.phone, 'Phone number', (v) => telLinks(v)).replace(/^(.+)$/s, '<div><dt>Phone</dt><dd>$1</dd></div>')}
      <div><dt>Office</dt><dd>${maybe(F.address, 'Street address') ? maybe(F.address, 'Street address') + '<br>' : ''}${esc(F.city)}</dd></div>
      ${maybe(F.hours, 'Office hours', (v) => esc(v)).replace(/^(.+)$/s, '<div><dt>Hours</dt><dd>$1</dd></div>')}
      ${[['LinkedIn', F.linkedin], ['Facebook', F.facebook], ['X', F.x]].filter(([, u]) => has(u)).length ? `<div><dt>Follow us</dt><dd>${[['LinkedIn', F.linkedin], ['Facebook', F.facebook], ['X', F.x]].filter(([, u]) => has(u)).map(([n, u]) => `<a href="${esc(u)}" rel="noopener noreferrer">${n}</a>`).join(' · ')}</dd></div>` : ''}
    </dl>
  </div>
</section>`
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

export const pages = [home, amigaa, oneerp, roi, about, services, contact, contactThanks, contactProblem, contactBusy, notFound]
