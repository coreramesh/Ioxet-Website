// Motion for www.ioxet.com. Every page reads in full without it: this file only adds movement.
// It is loaded in <head> without defer, so the "js" class is set before the first paint and
// nothing flashes. Nothing moves for people who ask their system for reduced motion.
;(() => {
  const root = document.documentElement
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')
  root.classList.add('js')

  const BLUE = [27, 117, 187]
  const GREY = [73, 76, 81]
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`

  // A canvas that redraws about 30 times a second while it is on screen, and draws once for
  // reduced motion. draw(ctx, w, h, t) works in CSS pixels.
  function painter(host, draw, cls) {
    const cv = document.createElement('canvas')
    cv.className = cls
    cv.setAttribute('aria-hidden', 'true')
    host.prepend(cv)
    host.classList.add('has-canvas')
    const ctx = cv.getContext('2d')
    let w = 0, h = 0, raf = 0, seen = false, last = 0
    const t0 = performance.now()
    const size = () => {
      const r = cv.getBoundingClientRect()
      const d = Math.min(window.devicePixelRatio || 1, 2)
      w = r.width; h = r.height
      cv.width = Math.round(w * d); cv.height = Math.round(h * d)
      ctx.setTransform(d, 0, 0, d, 0, 0)
    }
    const frame = (now) => {
      raf = 0
      if (!seen || document.hidden) return
      if (now - last > 32) {
        last = now
        ctx.clearRect(0, 0, w, h)
        draw(ctx, w, h, (now - t0) / 1000)
      }
      if (!still.matches) raf = requestAnimationFrame(frame)
    }
    const go = () => { if (!raf) raf = requestAnimationFrame(frame) }
    size()
    new ResizeObserver(() => { size(); last = 0; go() }).observe(cv)
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; go() }).observe(cv)
    document.addEventListener('visibilitychange', go)
    still.addEventListener?.('change', go)
    return { kick: () => { last = 0; go() } }
  }

  // Halftone field behind the page tops: a grid of dots whose size follows slow moving waves.
  function halftone(ctx, w, h, t) {
    const gap = w < 600 ? 8 : 10
    for (let y = gap / 2; y < h; y += gap) {
      for (let x = gap / 2; x < w; x += gap) {
        const u = x / w, v = y / h
        let f = Math.sin(u * 5.2 + t * 0.35) * 0.5 + Math.sin(v * 6.1 - t * 0.28 + u * 2.4) * 0.35 + Math.sin((u + v) * 3.3 + t * 0.22) * 0.4
        f = (f + 1.25) / 2.5 // about 0..1
        f *= 0.35 + 0.65 * u // fade towards the left, where the words sit
        const r = Math.max(0, f) * gap * 0.46
        if (r < 0.35) continue
        ctx.fillStyle = rgba(mix(GREY, BLUE, Math.min(1, f * 1.15)), 0.18 + f * 0.5)
        ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill()
      }
    }
  }

  // Home hero: the same halftone, but livelier. A wave sweeps across every few seconds, rings
  // pulse out from behind the chat card, and dots swell around the pointer.
  function heroField(state) {
    return (ctx, w, h, t) => {
      const gap = w < 600 ? 9 : 11
      const cx = w * (w < 760 ? 0.5 : 0.76), cy = h * 0.5
      const reach = Math.max(w, h)
      const sweep = ((t * 0.16) % 1.4 - 0.2) * w // a band of large dots moving left to right
      const ring = (t * 120) % (reach * 0.9) // a ring moving out from the card
      state.px += (state.tx - state.px) * 0.12
      state.py += (state.ty - state.py) * 0.12
      for (let y = gap / 2; y < h; y += gap) {
        for (let x = gap / 2; x < w; x += gap) {
          const u = x / w, v = y / h
          let f = Math.sin(u * 4.2 + t * 0.9) * 0.35 + Math.sin(v * 5.3 - t * 0.7 + u * 2.1) * 0.3 + Math.sin((u + v) * 3.1 + t * 0.5) * 0.3
          f = (f + 0.95) / 1.9 * 0.55
          f += Math.exp(-(((x - sweep) / (w * 0.07)) ** 2)) * 0.45
          const d = Math.hypot(x - cx, y - cy)
          f += Math.exp(-(((d - ring) / 34) ** 2)) * 0.4 * (1 - ring / (reach * 0.9))
          if (state.on) f += Math.exp(-((Math.hypot(x - state.px, y - state.py) / 90) ** 2)) * 0.7
          f *= w < 760 ? 0.55 + 0.45 * v : 0.25 + 0.75 * u // keep the words readable
          f = Math.min(1, f)
          const r = f * gap * 0.48
          if (r < 0.4) continue
          ctx.fillStyle = rgba(mix(GREY, BLUE, Math.min(1, f * 1.3)), 0.16 + f * 0.6)
          ctx.beginPath(); ctx.arc(x, y, r, 0, 6.2832); ctx.fill()
        }
      }
    }
  }

  // Dot-matrix art on product cards; each card gets its own pattern.
  const MATRIX = [
    (u, v, t) => Math.abs(Math.hypot(u - 0.5, v + 0.2) - 0.75 - Math.sin(t * 0.9) * 0.05) < 0.09, // arc
    (u, v, t) => ((Math.floor(u * 12) + Math.floor(t * 3)) % 5 === 0) || ((Math.floor(v * 6) + Math.floor(t * 2)) % 6 === 0), // sweeping rows and columns
    (u, v, t) => Math.abs((Math.hypot(u - 0.5, (v - 0.5) * 0.55) * 9 - t * 1.4) % 2 - 1) < 0.28, // rings
  ]
  function matrix(i) {
    const lit = MATRIX[i % MATRIX.length]
    return (ctx, w, h, t) => {
      const gap = 16
      const cols = Math.floor(w / gap), rows = Math.floor(h / gap)
      const ox = (w - (cols - 1) * gap) / 2, oy = (h - (rows - 1) * gap) / 2
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const u = c / Math.max(1, cols - 1), v = r / Math.max(1, rows - 1)
          const on = lit(u, v, t)
          ctx.fillStyle = on ? rgba(BLUE, 0.85) : rgba(GREY, 0.16)
          ctx.beginPath(); ctx.arc(ox + c * gap, oy + r * gap, on ? 3.1 : 2.4, 0, 6.2832); ctx.fill()
        }
      }
    }
  }

  // A slowly turning shape made of dots, one shape for each step in "How it works".
  function particles(state) {
    const N = 900
    const shape = [
      (a, b) => [(1 + 0.38 * Math.cos(b)) * Math.cos(a), (1 + 0.38 * Math.cos(b)) * Math.sin(a), 0.38 * Math.sin(b)], // ring
      (a, b) => [Math.cos(a) * Math.sin(b / 2) * 1.2, Math.sin(a) * Math.sin(b / 2) * 1.2, Math.cos(b / 2) * 1.2], // sphere
      (a, b) => [Math.cos(a * 2) * (0.6 + b / 10), Math.sin(a * 2) * (0.6 + b / 10), (b / 3.14 - 1) * 1.1], // spiral
      (a, b) => [(a / 3.14 - 1) * 1.4, Math.sin(a * 2 + b) * 0.35, (b / 3.14 - 1) * 1.1], // wave sheet
    ]
    const pts = Array.from({ length: N }, (_, i) => [((i * 0.618034) % 1) * 6.2832, ((i * 0.7548777) % 1) * 6.2832])
    let from = 0, to = 0, mixT = 1
    return (ctx, w, h, t) => {
      if (state.i !== to) { from = to; to = state.i; mixT = 0 }
      mixT = Math.min(1, mixT + 0.05)
      const e = mixT * mixT * (3 - 2 * mixT)
      const s = Math.min(w, h) * 0.36, cx = w / 2, cy = h / 2
      const ry = t * 0.25, rx = 0.5 + Math.sin(t * 0.2) * 0.15
      const cy1 = Math.cos(ry), sy1 = Math.sin(ry), cx1 = Math.cos(rx), sx1 = Math.sin(rx)
      for (const [a, b] of pts) {
        const p = shape[from](a, b), q = shape[to](a, b)
        let x = p[0] + (q[0] - p[0]) * e, y = p[1] + (q[1] - p[1]) * e, z = p[2] + (q[2] - p[2]) * e
        const x1 = x * cy1 + z * sy1, z1 = -x * sy1 + z * cy1
        const y1 = y * cx1 - z1 * sx1, z2 = y * sx1 + z1 * cx1
        const d = (z2 + 1.6) / 3.2 // 0 far, 1 near
        ctx.fillStyle = rgba(mix(GREY, BLUE, d), 0.15 + d * 0.7)
        ctx.beginPath(); ctx.arc(cx + x1 * s, cy + y1 * s, 0.6 + d * 2, 0, 6.2832); ctx.fill()
      }
    }
  }

  // A figure such as "13+" or "24/7" counts up from zero to its number, keeping the text around it.
  // Years and words stay as they are. The full figure is in the page from the start.
  function countUp(el) {
    const full = el.textContent
    const m = full.match(/^(\D*)(\d[\d,]*)(.*)$/s)
    if (!m) return null
    const end = parseInt(m[2].replace(/,/g, ''), 10)
    if (!end || (end >= 1900 && end <= 2100)) return null
    const comma = m[2].includes(',')
    const fmt = (n) => m[1] + (comma ? n.toLocaleString('en-US') : String(n)) + m[3]
    el.setAttribute('aria-label', full)
    el.textContent = fmt(0)
    return () => {
      const t0 = performance.now(), ms = 1200
      const step = (now) => {
        const p = Math.min(1, (now - t0) / ms)
        el.textContent = p < 1 ? fmt(Math.round(end * (1 - Math.pow(1 - p, 3)))) : full
        if (p < 1) requestAnimationFrame(step)
        else el.removeAttribute('aria-label')
      }
      requestAnimationFrame(step)
    }
  }

  // The chat illustration plays one message at a time: the customer asks, Amigaa types, answers,
  // and the lead, the quote and the hand-over tick in.
  function playChat(mock) {
    const me = mock.querySelector('.msg.me'), ai = mock.querySelector('.msg.ai')
    const rows = [...mock.querySelectorAll('.row')]
    if (!me || !ai) return
    const typing = document.createElement('div')
    typing.className = 'msg typing'
    typing.setAttribute('aria-hidden', 'true')
    typing.innerHTML = '<i></i><i></i><i></i>'
    ai.before(typing)
    mock.classList.add('seq')
    const at = (ms, fn) => setTimeout(fn, ms)
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      at(200, () => me.classList.add('on'))
      at(900, () => typing.classList.add('on'))
      at(2300, () => { typing.remove(); ai.classList.add('on') })
      rows.forEach((r, i) => at(3100 + i * 550, () => r.classList.add('on')))
    }, { threshold: 0.3 })
    io.observe(mock)
  }

  // Headings fill in word by word, from light grey to ink, as they come into view.
  function splitWords(el) {
    if (el.querySelector('img, svg, a, br, .ph') || el.dataset.split) return
    el.dataset.split = '1'
    const walk = (node) => {
      for (const n of [...node.childNodes]) {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment()
          for (const part of n.textContent.split(/(\s+)/)) {
            if (!part) continue
            if (/^\s+$/.test(part)) { frag.append(part); continue }
            const s = document.createElement('span')
            s.className = 'w'
            s.textContent = part
            frag.append(s)
          }
          n.replaceWith(frag)
        } else if (n.nodeType === 1) walk(n)
      }
    }
    walk(el)
    el.querySelectorAll('.w').forEach((s, i) => s.style.setProperty('--i', i))
    el.classList.add('words')
  }

  function ready() {
    // Things that come into view: headings word by word, everything else fades and rises.
    const io = new IntersectionObserver((list) => {
      for (const e of list) {
        if (!e.isIntersecting) continue
        const el = e.target
        el.classList.add('in')
        io.unobserve(el)
        // Once a card has risen into place, hand it back to its own hover styles.
        if (el.classList.contains('rv')) {
          const done = (ev) => {
            if (ev.target !== el || ev.propertyName !== 'opacity') return
            el.classList.remove('rv', 'in')
            el.removeEventListener('transitionend', done)
          }
          el.addEventListener('transitionend', done)
        }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 })
    document.querySelectorAll('main h1, main h2, .cta h2').forEach((h) => { splitWords(h); io.observe(h) })
    const groups = 'main .card, main .steps li, main .plan, main .team li, main .crew li, main .loc, main .faq-item, main .chips li, main .prod-card, main .sol, main .stats > div, main .lead, main .actions, main .taglines li, main .case, main .head > p, main .prod-mark, main .mock, main .benefits li, main .facts > div, main .post-card, main .glance-chips li, .foot-in > div, .foot-base'
    document.querySelectorAll(groups).forEach((el) => {
      const sib = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0
      el.style.setProperty('--d', Math.min(sib, 8))
      el.classList.add('rv')
      io.observe(el)
    })

    // Halftone behind the top of every page.
    document.querySelectorAll('.hero:not(.hx)').forEach((el) => painter(el, halftone, 'fx-halftone'))
    document.querySelectorAll('.hx-band').forEach((el) => {
      const state = { on: false, px: 0, py: 0, tx: 0, ty: 0 }
      painter(el, heroField(state), 'fx-halftone')
      if (still.matches) return
      el.addEventListener('pointermove', (ev) => {
        const r = el.getBoundingClientRect()
        state.tx = ev.clientX - r.left; state.ty = ev.clientY - r.top
        if (!state.on) { state.px = state.tx; state.py = state.ty; state.on = true }
      })
      el.addEventListener('pointerleave', () => { state.on = false })
    })
    // Figures count up as they come into view: the About page stats and the Amigaa figures.
    if (!still.matches) {
      const runs = new Map()
      const counter = new IntersectionObserver((list) => {
        for (const e of list) if (e.isIntersecting) { counter.unobserve(e.target); runs.get(e.target)?.() }
      }, { threshold: 0.6 })
      document.querySelectorAll('main .stats dd, main .glance dd').forEach((el) => {
        const run = countUp(el)
        if (run) { runs.set(el, run); counter.observe(el) }
      })
      document.querySelectorAll('main .mock:not(.glance-card)').forEach(playChat)
    }

    // Dot matrices on the product cards.
    document.querySelectorAll('.prod-art').forEach((el, i) => painter(el, matrix(i), 'fx-matrix'))

    // How it works: pick a step from the list; it moves on by itself every few seconds until
    // someone points at it or picks one.
    document.querySelectorAll('.picker').forEach((pk) => {
      const items = [...pk.querySelectorAll('.pick')]
      const panel = pk.querySelector('.pick-panel')
      const count = pk.querySelector('.pick-count')
      if (!items.length || !panel) return
      const state = { i: 0 }
      const art = pk.querySelector('.pick-art')
      const fx = art ? painter(art, particles(state), 'fx-particles') : null
      const title = panel.querySelector('.pick-title'), text = panel.querySelector('.pick-text'), num = panel.querySelector('.pick-num')
      pk.classList.add('live')
      let timer = 0, held = false
      const show = (i) => {
        state.i = i
        items.forEach((b, j) => { b.classList.toggle('on', j === i); b.setAttribute('aria-pressed', j === i ? 'true' : 'false') })
        const it = items[i]
        panel.classList.remove('swap'); void panel.offsetWidth; panel.classList.add('swap')
        title.textContent = it.querySelector('h3').textContent
        text.textContent = it.querySelector('p').textContent
        if (num) num.textContent = '/ ' + String(i + 1).padStart(2, '0')
        if (count) count.textContent = `${i + 1}/${items.length}`
        fx?.kick()
      }
      const tick = () => { clearTimeout(timer); if (!held && !still.matches) timer = setTimeout(() => { show((state.i + 1) % items.length); tick() }, 5000) }
      items.forEach((b, i) => {
        b.setAttribute('role', 'button')
        b.tabIndex = 0
        const pick = () => { held = true; clearTimeout(timer); show(i) }
        b.addEventListener('click', pick)
        b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } })
      })
      pk.addEventListener('pointerenter', () => { held = true; clearTimeout(timer) })
      pk.addEventListener('pointerleave', () => { held = false; tick() })
      show(0); tick()
    })

    // A soft light that follows the pointer across cards.
    document.querySelectorAll('.prod-card, .sol, .case, main .grid-caps .card, main .offer').forEach((c) => {
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect()
        c.style.setProperty('--mx', `${e.clientX - r.left}px`)
        c.style.setProperty('--my', `${e.clientY - r.top}px`)
      })
    })

    // The header gets a shadow once the page has scrolled.
    const top = document.querySelector('.top')
    const onScroll = () => top?.classList.toggle('scrolled', window.scrollY > 8)
    window.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
  }

  if (!('IntersectionObserver' in window) || !('ResizeObserver' in window)) { root.classList.remove('js'); return }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready)
  else ready()
})()
