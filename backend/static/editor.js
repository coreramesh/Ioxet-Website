// IOXET admin: the post editor. Turns the text box on the post page into a formatting editor.
// On Save it reads what was written into a list of blocks (paragraphs, headings, lists, quotes,
// code, pictures, tables, dividers) and sends that list, not HTML. The server checks the list and
// makes the HTML itself (backend/lib/posts.mjs), so nothing typed or pasted here can add a script.
;(() => {
  'use strict'
  const ed = document.getElementById('ed')
  const form = document.getElementById('post-form')
  const body = document.getElementById('body')
  const bar = document.querySelector('.toolbar')
  const file = document.getElementById('ed-file')
  const status = document.getElementById('ed-status')
  if (!ed || !form || !body || !bar) return

  ed.hidden = false
  bar.hidden = false
  ed.contentEditable = 'true'
  try {
    document.execCommand('defaultParagraphSeparator', false, 'p')
    document.execCommand('styleWithCSS', false, false)
  } catch (e) {}
  if (!ed.textContent.trim() && !ed.querySelector('img,hr,table')) ed.innerHTML = '<p><br></p>'

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

  // ---------- reading the text into blocks ----------

  const SKIP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'CANVAS', 'VIDEO', 'AUDIO', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'META', 'LINK', 'HEAD', 'TITLE'])
  const BLOCKS = new Set(['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'PRE', 'HR', 'FIGURE', 'TABLE', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'MAIN', 'ASIDE', 'NAV', 'LI', 'DL', 'DT', 'DD', 'ADDRESS', 'FIGCAPTION', 'CENTER'])
  const isBlock = (n) => n.nodeType === 1 && BLOCKS.has(n.nodeName)
  const hasBlockChild = (n) => Array.prototype.some.call(n.childNodes, (c) => isBlock(c) || (c.nodeType === 1 && c.nodeName === 'IMG' && c.dataset && c.dataset.name))
  const textOf = (runs) => runs.map((r) => r.x).join('')

  function imgBlock(img, caption) {
    const name = img.getAttribute('data-name')
    if (!name) return null
    const b = { t: 'img', name, alt: img.getAttribute('alt') || '' }
    if (caption) b.caption = caption
    return b
  }

  // Text with its formatting. Pictures met inside a line are kept in `found`, to follow the line.
  function runs(node, marks, found) {
    if (node.nodeType === 3) {
      const x = node.nodeValue.replace(/[\s\u00a0]+/g, ' ')
      return x ? [Object.assign({ x }, marks)] : []
    }
    if (node.nodeType !== 1 || SKIP.has(node.nodeName)) return []
    const tag = node.nodeName
    if (tag === 'BR') return [Object.assign({ x: '\n' }, marks)]
    if (tag === 'IMG') {
      const b = imgBlock(node)
      if (b && found) found.push(b)
      return []
    }
    if (tag === 'FIGURE') {
      const img = node.querySelector('img')
      const cap = node.querySelector('figcaption')
      const b = img && imgBlock(img, cap ? cap.textContent.trim() : '')
      if (b && found) found.push(b)
      return []
    }
    const m = Object.assign({}, marks)
    if (tag === 'B' || tag === 'STRONG') m.b = true
    if (tag === 'I' || tag === 'EM') m.i = true
    if (tag === 'U' || tag === 'INS') m.u = true
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') m.s = true
    if (tag === 'CODE' || tag === 'KBD' || tag === 'SAMP') m.k = true
    if (tag === 'A' && node.getAttribute('href')) m.a = node.getAttribute('href')
    const st = node.style
    if (st) {
      if (st.fontWeight === 'bold' || Number(st.fontWeight) >= 600) m.b = true
      if (st.fontWeight === 'normal' || (Number(st.fontWeight) && Number(st.fontWeight) < 600)) delete m.b
      if (st.fontStyle === 'italic') m.i = true
      if (/underline/.test(st.textDecoration || st.textDecorationLine || '')) m.u = true
      if (/line-through/.test(st.textDecoration || st.textDecorationLine || '')) m.s = true
    }
    const out = []
    node.childNodes.forEach((c) => {
      const r = runs(c, m, found)
      for (let i = 0; i < r.length; i++) out.push(r[i])
      // A block inside a line (a paragraph inside a list item, say) ends with a line break.
      if (isBlock(c) && out.length && out[out.length - 1].x !== '\n') out.push(Object.assign({ x: '\n' }, marks))
    })
    return out
  }

  function preText(node) {
    let s = ''
    node.childNodes.forEach((c) => {
      if (c.nodeType === 3) s += c.nodeValue
      else if (c.nodeName === 'BR') s += '\n'
      else if (c.nodeType === 1) {
        if (isBlock(c) && s && !s.endsWith('\n')) s += '\n'
        s += preText(c)
      }
    })
    return s
  }

  function listItems(list) {
    const items = []
    list.childNodes.forEach((li) => {
      if (li.nodeType !== 1) return
      if (li.nodeName === 'UL' || li.nodeName === 'OL') return items.push.apply(items, listItems(li))
      const nested = []
      const own = document.createElement('div')
      li.childNodes.forEach((c) => {
        if (c.nodeName === 'UL' || c.nodeName === 'OL') nested.push(c)
        else own.appendChild(c.cloneNode(true))
      })
      items.push(runs(own, {}, null))
      nested.forEach((n) => items.push.apply(items, listItems(n)))
    })
    return items.filter((r) => textOf(r).trim())
  }

  function tableBlock(table) {
    const rows = []
    let head = false
    Array.prototype.forEach.call(table.rows || [], (tr, i) => {
      const cells = Array.prototype.map.call(tr.cells, (td) => runs(td, {}, null))
      if (i === 0) head = tr.cells.length > 0 && Array.prototype.every.call(tr.cells, (c) => c.nodeName === 'TH')
      rows.push(cells)
    })
    return { t: 'table', head, rows }
  }

  function toBlocks(root) {
    const out = []
    let line = []
    let found = []
    const flush = () => {
      if (textOf(line).trim()) out.push({ t: 'p', c: line })
      found.forEach((b) => out.push(b))
      line = []
      found = []
    }
    root.childNodes.forEach((n) => {
      if (n.nodeType === 3 || (n.nodeType === 1 && !isBlock(n))) {
        if (n.nodeType === 1 && n.nodeName === 'IMG') {
          flush()
          const b = imgBlock(n)
          if (b) out.push(b)
          return
        }
        line.push.apply(line, runs(n, {}, found))
        return
      }
      if (n.nodeType !== 1 || SKIP.has(n.nodeName)) return
      flush()
      const tag = n.nodeName
      const lineBlock = (t) => {
        const f = []
        const c = runs(n, {}, f)
        if (textOf(c).trim()) out.push({ t, c })
        f.forEach((b) => out.push(b))
      }
      if (tag === 'H1' || tag === 'H2') lineBlock('h2')
      else if (tag === 'H3') lineBlock('h3')
      else if (tag === 'H4' || tag === 'H5' || tag === 'H6') lineBlock('h4')
      else if (tag === 'BLOCKQUOTE') lineBlock('quote')
      else if (tag === 'UL' || tag === 'OL') {
        const items = listItems(n)
        if (items.length) out.push({ t: tag === 'UL' ? 'ul' : 'ol', items })
      } else if (tag === 'PRE') {
        const text = preText(n)
        if (text.trim()) out.push({ t: 'code', text })
      } else if (tag === 'HR') out.push({ t: 'hr' })
      else if (tag === 'FIGURE') {
        const img = n.querySelector('img')
        const cap = n.querySelector('figcaption')
        const b = img && imgBlock(img, cap ? cap.textContent.replace(/\s+/g, ' ').trim() : '')
        if (b) out.push(b)
      } else if (tag === 'TABLE') out.push(tableBlock(n))
      else if (hasBlockChild(n)) out.push.apply(out, toBlocks(n))
      else lineBlock('p')
    })
    flush()
    return out
  }

  // ---------- blocks back into HTML (for pasted text) ----------

  function runsHtml(rs) {
    return rs.map((r) => {
      let h = esc(r.x).replace(/\n/g, '<br>')
      if (r.k) h = '<code>' + h + '</code>'
      if (r.s) h = '<s>' + h + '</s>'
      if (r.u) h = '<u>' + h + '</u>'
      if (r.i) h = '<em>' + h + '</em>'
      if (r.b) h = '<strong>' + h + '</strong>'
      if (r.a && /^(https?:|mailto:|tel:|\/)/i.test(r.a)) h = '<a href="' + esc(r.a) + '">' + h + '</a>'
      return h
    }).join('')
  }
  function toHtml(blocks) {
    return blocks.map((b) => {
      if (b.t === 'p' || b.t === 'h2' || b.t === 'h3' || b.t === 'h4') return '<' + b.t + '>' + runsHtml(b.c) + '</' + b.t + '>'
      if (b.t === 'quote') return '<blockquote>' + runsHtml(b.c) + '</blockquote>'
      if (b.t === 'ul' || b.t === 'ol') return '<' + b.t + '>' + b.items.map((i) => '<li>' + runsHtml(i) + '</li>').join('') + '</' + b.t + '>'
      if (b.t === 'code') return '<pre>' + esc(b.text) + '</pre>'
      if (b.t === 'hr') return '<hr>'
      if (b.t === 'table') {
        return '<table><tbody>' + b.rows.map((r, i) => '<tr>' + r.map((c) => {
          const tag = b.head && i === 0 ? 'th' : 'td'
          return '<' + tag + '>' + runsHtml(c) + '</' + tag + '>'
        }).join('') + '</tr>').join('') + '</tbody></table>'
      }
      return ''
    }).join('')
  }

  // ---------- commands ----------

  let dirty = false
  const words = () => (ed.innerText.match(/\S+/g) || []).length
  const changed = () => {
    dirty = true
    const n = words()
    status.textContent = n + ' word' + (n === 1 ? '' : 's') + ' · not saved yet'
  }
  const say = (text) => {
    status.textContent = text
  }

  function exec(cmd, value) {
    ed.focus()
    document.execCommand(cmd, false, value == null ? null : value)
    changed()
  }

  // The block the cursor is in, as a direct child of the editor.
  function currentBlock() {
    const sel = window.getSelection()
    if (!sel.rangeCount) return null
    let n = sel.getRangeAt(0).startContainer
    while (n && n.parentNode !== ed) n = n.parentNode
    return n && n.nodeType === 1 ? n : null
  }
  function inside(tagNames) {
    const sel = window.getSelection()
    if (!sel.rangeCount) return null
    let n = sel.getRangeAt(0).commonAncestorContainer
    while (n && n !== ed) {
      if (n.nodeType === 1 && tagNames.indexOf(n.nodeName) >= 0) return n
      n = n.parentNode
    }
    return null
  }
  const toggleBlock = (tag) => {
    const b = currentBlock()
    exec('formatBlock', b && b.nodeName === tag.toUpperCase() ? '<p>' : '<' + tag + '>')
  }

  function inlineCode() {
    const code = inside(['CODE'])
    if (code && !inside(['PRE'])) {
      const text = document.createTextNode(code.textContent)
      code.parentNode.replaceChild(text, code)
      return changed()
    }
    const sel = window.getSelection()
    const text = sel.toString()
    if (!text) return say('Select some text first, then press </> to mark it as code.')
    exec('insertHTML', '<code>' + esc(text) + '</code>')
  }

  function safeLink(v) {
    const s = String(v || '').trim()
    if (/^\/(?!\/)\S*$/.test(s) || /^(mailto|tel):\S+$/i.test(s)) return s
    if (/^www\./i.test(s)) return 'https://' + s
    try {
      const u = new URL(s)
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.href
    } catch (e) {}
    return null
  }
  function link() {
    const a = inside(['A'])
    const sel = window.getSelection()
    const range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null
    const v = window.prompt('Link address, starting with https:// (or /contact/ for a page on ioxet.com)', a ? a.getAttribute('href') : 'https://')
    if (v == null) return
    const href = safeLink(v)
    if (!href) return say('That link was not added. Use an address starting with https://.')
    sel.removeAllRanges()
    if (range) sel.addRange(range)
    if (a) {
      a.setAttribute('href', href)
      return changed()
    }
    if (sel.isCollapsed) exec('insertHTML', '<a href="' + esc(href) + '">' + esc(v.trim()) + '</a>')
    else exec('createLink', href)
  }

  let picked = null
  ed.addEventListener('click', (e) => {
    if (picked) picked.classList.remove('picked')
    picked = e.target && e.target.nodeName === 'IMG' ? e.target : null
    if (picked) picked.classList.add('picked')
  })
  function altText() {
    const img = picked || (ed.querySelectorAll('img').length === 1 ? ed.querySelector('img') : null)
    if (!img) return say('Click a picture first, then press Picture text.')
    const v = window.prompt('What does the picture show? (for people using screen readers)', img.getAttribute('alt') || '')
    if (v == null) return
    img.setAttribute('alt', v.replace(/\s+/g, ' ').trim().slice(0, 200))
    changed()
  }

  let saved = null
  function pickImage() {
    const sel = window.getSelection()
    saved = sel.rangeCount && ed.contains(sel.getRangeAt(0).startContainer) ? sel.getRangeAt(0).cloneRange() : null
    file.value = ''
    file.click()
  }
  file.addEventListener('change', () => {
    const f = file.files && file.files[0]
    if (!f) return
    if (f.size > 900 * 1024) return say('The picture is larger than 900 KB. Make it smaller and try again.')
    const fd = new FormData()
    fd.append('csrf', ed.dataset.csrf)
    fd.append('image', f)
    say('Uploading the picture…')
    fetch(ed.dataset.upload, { method: 'POST', body: fd, credentials: 'same-origin' })
      .then((r) => r.json().then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => {
        if (!ok || !j.name) return say(j.error || "The picture couldn't be added.")
        ed.focus()
        const sel = window.getSelection()
        if (saved) {
          sel.removeAllRanges()
          sel.addRange(saved)
        }
        const dims = j.width ? ' width="' + j.width + '" height="' + j.height + '"' : ''
        document.execCommand('insertHTML', false, '<figure><img src="' + esc(j.url) + '" data-name="' + esc(j.name) + '" alt=""' + dims + '><figcaption></figcaption></figure><p><br></p>')
        changed()
        say('Picture added. Click it and press Picture text to describe it. Type a caption under it if you like.')
      })
      .catch(() => say("The picture couldn't be uploaded. Check the connection and try again."))
  })

  function table() {
    const v = window.prompt('How many rows and columns? For example 3 x 3. The first row is the heading row.', '3 x 3')
    if (v == null) return
    const m = String(v).match(/(\d+)\D+(\d+)/)
    const rows = Math.min(Math.max(m ? +m[1] : 3, 1), 30)
    const cols = Math.min(Math.max(m ? +m[2] : 3, 1), 8)
    let h = '<table><tbody>'
    for (let r = 0; r < rows; r++) {
      h += '<tr>'
      for (let c = 0; c < cols; c++) h += r === 0 ? '<th>Heading</th>' : '<td><br></td>'
      h += '</tr>'
    }
    exec('insertHTML', h + '</tbody></table><p><br></p>')
  }

  const COMMANDS = {
    p: () => exec('formatBlock', '<p>'),
    h2: () => toggleBlock('h2'),
    h3: () => toggleBlock('h3'),
    bold: () => exec('bold'),
    italic: () => exec('italic'),
    underline: () => exec('underline'),
    strike: () => exec('strikeThrough'),
    code: inlineCode,
    ul: () => exec('insertUnorderedList'),
    ol: () => exec('insertOrderedList'),
    quote: () => toggleBlock('blockquote'),
    pre: () => toggleBlock('pre'),
    link,
    unlink: () => exec('unlink'),
    image: pickImage,
    alt: altText,
    table,
    hr: () => exec('insertHTML', '<hr><p><br></p>'),
    clear: () => {
      exec('removeFormat')
      exec('unlink')
      exec('formatBlock', '<p>')
    },
    undo: () => exec('undo'),
    redo: () => exec('redo'),
  }

  // Keep the selection when a toolbar button is pressed.
  bar.addEventListener('mousedown', (e) => {
    if (e.target.closest('button.tool')) e.preventDefault()
  })
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button.tool')
    if (b && COMMANDS[b.dataset.cmd]) COMMANDS[b.dataset.cmd]()
  })
  ed.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      link()
    }
  })
  ed.addEventListener('input', changed)

  // Pasted text keeps its headings, lists, links and bold or italic, and nothing else.
  ed.addEventListener('paste', (e) => {
    const cd = e.clipboardData
    if (!cd) return
    e.preventDefault()
    const htmlText = cd.getData('text/html')
    if (htmlText) {
      const doc = new DOMParser().parseFromString(htmlText, 'text/html')
      const blocks = toBlocks(doc.body).filter((b) => b.t !== 'img')
      const one = blocks.length === 1 && blocks[0].t === 'p'
      document.execCommand('insertHTML', false, one ? runsHtml(blocks[0].c) : toHtml(blocks))
    } else {
      const text = cd.getData('text/plain')
      const paras = text.replace(/\r\n?/g, '\n').split(/\n{2,}/)
      if (paras.length < 2) document.execCommand('insertText', false, text)
      else document.execCommand('insertHTML', false, paras.map((p) => '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>').join(''))
    }
    changed()
  })
  // Dropped files would put pictures in the text that were never uploaded.
  ed.addEventListener('drop', (e) => {
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) {
      e.preventDefault()
      say('Use the Picture button to add pictures.')
    }
  })

  form.addEventListener('submit', () => {
    if (picked) picked.classList.remove('picked')
    body.value = JSON.stringify(toBlocks(ed))
    dirty = false
  })
  form.addEventListener('input', (e) => {
    if (e.target !== ed && !ed.contains(e.target)) dirty = true
  })
  window.addEventListener('beforeunload', (e) => {
    if (dirty) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
})()
