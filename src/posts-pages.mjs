// Resources on www.ioxet.com: the posts written and published in admin.ioxet.com > Posts.
//   resources/                     every post, newest first, with a link to each category
//   resources/<category>/          the posts in one category
//   resources/<category>/<slug>/   one post
// The text is turned into HTML by backend/lib/posts.mjs, which escapes everything a writer typed.

import { CATEGORIES, CATEGORY_KEYS, renderDoc, postPath, categoryPath, minutesToRead } from '../backend/lib/posts.mjs'

const fmtDate = (d) => {
  const t = new Date(String(d) + 'T00:00:00Z')
  return isNaN(t) ? '' : t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}

// A link in a post's text: a path on this site ("/contact/") becomes a link that works from the page.
const postLink = (L, A) => (href) => {
  if (!href.startsWith('/')) return href
  const [path, hash] = href.slice(1).split('#')
  const last = path.split('/').pop()
  if (last.includes('.')) return A(path) + (hash ? `#${hash}` : '')
  const dir = path === '' || path.endsWith('/') ? path : path + '/'
  return L(hash ? `${dir}#${hash}` : dir)
}

const imgSrc = (A) => (name) => A(`img/posts/${name}`)

// A post in a list: its category, title, summary, date and reading time.
export function postCard(p, { L, A, esc }, { showCategory = true } = {}) {
  const href = L(postPath(p))
  const size = p.cover && p.images?.[p.cover]
  const cover = p.cover
    ? `<a class="post-cover" href="${href}" tabindex="-1" aria-hidden="true"><img src="${imgSrc(A)(p.cover)}" alt=""${size ? ` width="${size[0]}" height="${size[1]}"` : ''} loading="lazy"></a>`
    : ''
  return `<article class="card post-card">${cover}
  ${showCategory ? `<p class="tag">${esc(CATEGORIES[p.category].one)}</p>` : ''}
  <h3><a href="${href}">${esc(p.title)}</a></h3>
  ${p.summary ? `<p>${esc(p.summary)}</p>` : ''}
  <p class="post-meta">${esc(fmtDate(p.published))} · ${minutesToRead(p.body)} min read</p>
</article>`
}

// `offerings` are the live products and services: { id, name, path }.
export function resourcePages(posts, F, offerings = []) {
  if (!posts.length) return { pages: [], menu: [], related: () => [], byCategory: () => [] }
  const cats = CATEGORY_KEYS.filter((k) => posts.some((p) => p.category === k))
  const inCat = (k) => posts.filter((p) => p.category === k)
  const catNav = ({ L, esc }, current) => `<nav class="cat-nav" aria-label="Resources">
    <a href="${L('resources/')}"${current ? '' : ' aria-current="page"'}>All</a>${cats.map((k) => `<a href="${L(categoryPath(k))}"${current === k ? ' aria-current="page"' : ''}>${esc(CATEGORIES[k].label)} <span>${inCat(k).length}</span></a>`).join('')}
  </nav>`

  const hub = {
    path: 'resources/',
    group: 'Resources',
    label: 'All resources',
    section: 'Resources',
    title: 'Resources | IOXET Labs',
    description: 'Use cases, guides, answers and articles from IOXET Labs.',
    body: (c) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <p class="kicker">Resources</p>
    <h1>Learn how our products work</h1>
    <p class="lead">Use cases, guides, answers and articles from the IOXET Labs team.</p>
  </div></div>
</section>
<section class="sec"><div class="wrap">
  ${catNav(c, null)}
  <div class="grid3 posts">${posts.map((p) => postCard(p, c)).join('\n')}</div>
</div></section>`,
  }

  const catPages = cats.map((k) => ({
    path: categoryPath(k),
    group: 'Resources',
    label: CATEGORIES[k].label,
    section: 'Resources',
    title: `${CATEGORIES[k].label} | IOXET Labs`,
    description: CATEGORIES[k].intro,
    body: (c) => `<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <p class="kicker">Resources</p>
    <h1>${c.esc(CATEGORIES[k].label)}</h1>
    <p class="lead">${c.esc(CATEGORIES[k].intro)}</p>
  </div></div>
</section>
<section class="sec"><div class="wrap">
  ${catNav(c, k)}
  <div class="grid3 posts">${inCat(k).map((p) => postCard(p, c, { showCategory: false })).join('\n')}</div>
</div></section>`,
  }))

  const postPages = posts.map((p) => ({
    path: postPath(p),
    group: 'Resources',
    label: p.title,
    section: CATEGORIES[p.category].label,
    title: p.seoTitle || `${p.title} | IOXET Labs`,
    description: p.seoDescription || p.summary || CATEGORIES[p.category].intro,
    type: 'article',
    body: (c) => {
      const { L, A, esc } = c
      const size = (n) => p.images?.[n] || null
      const related = p.related && offerings.find((o) => o.id === p.related)
      const more = inCat(p.category).filter((x) => x.id !== p.id).slice(0, 3)
      const updated = p.updated && p.updated !== p.published ? ` · Updated ${esc(fmtDate(p.updated))}` : ''
      const cover = p.cover
        ? `<figure class="post-hero"><img src="${imgSrc(A)(p.cover)}" alt="${esc(p.coverAlt || '')}"${size(p.cover) ? ` width="${size(p.cover)[0]}" height="${size(p.cover)[1]}"` : ''}></figure>`
        : ''
      const ld = {
        '@context': 'https://schema.org',
        '@type': p.category === 'docs' ? 'TechArticle' : 'Article',
        headline: p.title.slice(0, 110),
        description: p.summary || undefined,
        datePublished: p.published,
        dateModified: p.updated || p.published,
        author: { '@type': /ioxet/i.test(p.author) ? 'Organization' : 'Person', name: p.author },
        publisher: { '@type': 'Organization', name: F.company, url: F.siteUrl },
        mainEntityOfPage: `${F.siteUrl}/${postPath(p)}`,
        ...(p.cover ? { image: `${F.siteUrl}/img/posts/${p.cover}` } : {}),
      }
      // Inside a script block only "<" could end it early, so it is written as \u003c.
      const ldJson = JSON.stringify(ld).replace(/</g, '\\u003c')
      return `<article class="post">
<section class="hero hero-sm">
  <div class="wrap"><div class="hero-copy narrow">
    <p class="kicker"><a href="${L(categoryPath(p.category))}">${esc(CATEGORIES[p.category].label)}</a></p>
    <h1>${esc(p.title)}</h1>
    ${p.summary ? `<p class="lead">${esc(p.summary)}</p>` : ''}
    <p class="post-meta">By ${esc(p.author)} · ${esc(fmtDate(p.published))}${updated} · ${minutesToRead(p.body)} min read</p>
  </div></div>
</section>
<section class="sec sec-post"><div class="wrap">
  ${cover}
  <div class="prose post-body">
${renderDoc(p.body, { img: imgSrc(A), size, link: postLink(L, A) })}
  </div>
  ${related ? `<p class="post-related">About <a href="${L(related.path)}">${esc(related.name)}</a></p>` : ''}
</div></section>
</article>
${more.length ? `<section class="sec sec-tint"><div class="wrap">
  <div class="head"><h2>More ${esc(CATEGORIES[p.category].label.toLowerCase())}</h2></div>
  <div class="grid3 posts">${more.map((x) => postCard(x, c, { showCategory: false })).join('\n')}</div>
  <p class="more-link"><a href="${L(categoryPath(p.category))}">All ${esc(CATEGORIES[p.category].label.toLowerCase())} →</a></p>
</div></section>` : ''}
<section class="cta">
  <div class="wrap cta-in">
    <h2>Have a question about this?</h2>
    <p>Tell us what you're working on. We'll get back to you, usually within one working day.</p>
    <a class="btn btn-light" href="${L('contact/#demo')}">Get in touch</a>
  </div>
</section>
<script type="application/ld+json">${ldJson}</script>`
    },
  }))

  return {
    pages: [hub, ...catPages, ...postPages],
    menu: cats.map((k) => [categoryPath(k), CATEGORIES[k].label]),
    related: (id) => posts.filter((p) => p.related === id),
    byCategory: inCat,
  }
}
