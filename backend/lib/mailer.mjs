// A minimal SMTP client for one job: emailing a short notice when a contact message arrives.
// Port 465 uses TLS from the start; any other port must offer STARTTLS. Mail is never sent unencrypted.
import net from 'node:net'
import tls from 'node:tls'
import { randomBytes } from 'node:crypto'

function lineReader(socket) {
  let buf = ''
  const waiting = []
  const lines = []
  const onData = (d) => {
    buf += d.toString('utf8')
    let i
    while ((i = buf.indexOf('\r\n')) >= 0) {
      lines.push(buf.slice(0, i))
      buf = buf.slice(i + 2)
    }
    flush()
  }
  const flush = () => {
    // An SMTP reply ends with a line whose 4th character is a space ("250 OK"), not a dash.
    while (waiting.length) {
      const end = lines.findIndex((l) => /^\d{3}( |$)/.test(l))
      if (end < 0) return
      const reply = lines.splice(0, end + 1)
      waiting.shift().resolve({ code: +reply[end].slice(0, 3), text: reply.join('\n') })
    }
  }
  socket.on('data', onData)
  return {
    next: () => new Promise((resolve, reject) => { waiting.push({ resolve, reject }); flush() }),
    detach: () => socket.off('data', onData),
  }
}

const dotStuff = (s) => s.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..')

// Keeps header values to one line, so a visitor can't add headers through a form field.
const oneLine = (s) => String(s ?? '').replace(/[\r\n]+/g, ' ').slice(0, 300)

const encodeWord = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`)

export function buildMessage({ from, to, replyTo, subject, text }) {
  const domain = String(from).split('@')[1] || 'localhost'
  const headers = [
    `From: ${oneLine(from)}`,
    `To: ${oneLine(to)}`,
    replyTo ? `Reply-To: ${oneLine(replyTo)}` : null,
    `Subject: ${encodeWord(oneLine(subject))}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${randomBytes(12).toString('hex')}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
  ].filter(Boolean)
  const body = Buffer.from(String(text)).toString('base64').replace(/.{76}/g, '$&\r\n')
  return headers.join('\r\n') + '\r\n\r\n' + body
}

export async function sendMail(cfg, msg, { timeoutMs = 20000 } = {}) {
  const { host, port = 587, user, pass, tlsOptions = {} } = cfg
  const secure = Number(port) === 465 || cfg.forceImplicitTls === true
  let socket = secure
    ? tls.connect({ host, port, servername: host, ...tlsOptions })
    : net.connect({ host, port })
  socket.setTimeout(timeoutMs, () => socket.destroy(new Error('SMTP timed out')))
  const failed = new Promise((_, rej) => socket.once('error', rej))
  failed.catch(() => {})
  await Promise.race([new Promise((r) => socket.once(secure ? 'secureConnect' : 'connect', r)), failed])

  let reader = lineReader(socket)
  const expect = async (codes) => {
    const r = await Promise.race([reader.next(), failed])
    if (!codes.includes(r.code)) throw new Error(`SMTP said ${r.text.slice(0, 200)}`)
    return r
  }
  const cmd = async (line, codes) => {
    socket.write(line + '\r\n')
    return expect(codes)
  }

  try {
    await expect([220])
    const helo = `ioxet-admin.${randomBytes(3).toString('hex')}`
    let ehlo = await cmd(`EHLO ${helo}`, [250])
    if (!secure) {
      if (!/STARTTLS/i.test(ehlo.text)) throw new Error('Mail server offers no STARTTLS; refusing to send unencrypted')
      await cmd('STARTTLS', [220])
      reader.detach()
      socket = tls.connect({ socket, servername: host, ...tlsOptions })
      const tlsFailed = new Promise((_, rej) => socket.once('error', rej))
      tlsFailed.catch(() => {})
      await Promise.race([new Promise((r) => socket.once('secureConnect', r)), tlsFailed])
      reader = lineReader(socket)
      ehlo = await cmd(`EHLO ${helo}`, [250])
    }
    if (user) {
      const token = Buffer.from(`\0${user}\0${pass}`).toString('base64')
      await cmd(`AUTH PLAIN ${token}`, [235])
    }
    await cmd(`MAIL FROM:<${oneLine(msg.envelopeFrom || msg.from).replace(/^.*<|>.*$/g, '')}>`, [250])
    for (const rcpt of [].concat(msg.to)) await cmd(`RCPT TO:<${oneLine(rcpt).replace(/^.*<|>.*$/g, '')}>`, [250, 251])
    await cmd('DATA', [354])
    await cmd(dotStuff(buildMessage(msg)) + '\r\n.', [250])
    await cmd('QUIT', [221]).catch(() => {})
  } finally {
    socket.end()
  }
}
