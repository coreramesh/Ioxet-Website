// Savings calculator for /roi-calculator/. Every figure comes from the form; nothing is sent anywhere.
;(() => {
  const form = document.getElementById('roi')
  if (!form) return
  const $ = (id) => document.getElementById(id)
  const num = (id) => {
    const v = parseFloat($(id).value)
    return Number.isFinite(v) && v >= 0 ? v : 0
  }
  const npr = (n) => 'NPR ' + Math.round(n).toLocaleString('en-US')
  document.querySelector('.calc-js').hidden = true
  const res = document.querySelector('.calc-res')
  const out = document.querySelector('.calc-out')
  const still = window.matchMedia('(prefers-reduced-motion: reduce)')

  // The yearly difference rolls from its last value to the new one. The live region waits until
  // the roll ends, so a screen reader hears only the final figure.
  let shown = 0, roll = 0
  function rollTo(n) {
    const el = $('r-diff')
    cancelAnimationFrame(roll)
    if (still.matches || !res || res.hidden) { shown = n; el.textContent = npr(n); return }
    const from = shown, t0 = performance.now(), ms = 450
    out?.setAttribute('aria-busy', 'true')
    const step = (now) => {
      const p = Math.min(1, (now - t0) / ms)
      shown = from + (n - from) * (1 - Math.pow(1 - p, 3))
      el.textContent = npr(p < 1 ? shown : n)
      if (p < 1) roll = requestAnimationFrame(step)
      else { shown = n; out?.removeAttribute('aria-busy') }
    }
    roll = requestAnimationFrame(step)
  }

  function update() {
    const staff = Math.floor(num('staff'))
    const salary = num('salary')
    const basic = salary * Math.min(num('basic'), 100) / 100
    const sal = salary * 12 * staff
    const bonus = basic * staff
    const ssf = $('ssf').checked ? basic * 0.2 * 12 * staff : 0
    const ins = (num('med') * num('medRate') / 100 + num('acc') * num('accRate') / 100) * staff
    const staffYear = sal + bonus + ssf + ins
    const hasPrice = $('amigaa').value.trim() !== ''
    const amigaaYear = num('amigaa') * 12

    $('r-sal').textContent = npr(sal)
    $('r-bonus').textContent = npr(bonus)
    $('r-ssf').textContent = npr(ssf)
    $('r-ins').textContent = npr(ins)
    $('r-staff').textContent = npr(staffYear)
    $('r-amigaa').textContent = hasPrice ? npr(amigaaYear) : 'Enter a plan price'

    if (!hasPrice) {
      cancelAnimationFrame(roll)
      out?.removeAttribute('aria-busy')
      shown = 0
      $('r-diff').textContent = '-'
      $('r-note').textContent = 'Enter the Amigaa plan price to see the difference.'
    } else {
      const diff = staffYear - amigaaYear
      rollTo(Math.abs(diff))
      $('r-note').textContent =
        diff > 0 ? `Less with Amigaa, about ${npr(diff / 12)} a month.`
        : diff < 0 ? `More with Amigaa, about ${npr(-diff / 12)} a month.`
        : 'The same either way.'
    }
    res.hidden = false
  }

  form.addEventListener('input', update)
  form.addEventListener('submit', (e) => e.preventDefault())
  update()
})()
