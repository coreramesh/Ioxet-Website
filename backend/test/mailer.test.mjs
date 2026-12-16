// Checks the SMTP client against a small fake mail server, over TLS and with STARTTLS.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import tls from 'node:tls'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sendMail, buildMessage } from '../lib/mailer.mjs'

let keyPair
try {
  const dir = mkdtempSync(join(tmpdir(), 'smtp-test-'))
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=localhost', '-days', '1',
    '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' })
  keyPair = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) }
} catch {
  keyPair = null
}

function fakeServer({ implicitTls }) {
  const got = { lines: [], data: '' }
  const talk = (sock, { afterTls = false } = {}) => {
    let buf = ''
    let inData = false
    sock.on('data', (d) => {
      buf += d.toString()
      let i
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 2)
        if (inData) {
          if (line === '.') { inData = false; sock.write('250 queued\r\n') } else got.data += line + '\n'
          continue
        }
        got.lines.push(line)
        if (/^EHLO/.test(line)) sock.write(`250-fake\r\n${!implicitTls && !afterTls ? '250-STARTTLS\r\n' : ''}250 AUTH PLAIN\r\n`)
        else if (line === 'STARTTLS') {
          sock.write('220 go ahead\r\n')
          sock.removeAllListeners('data')
          const secure = new tls.TLSSocket(sock, { isServer: true, ...keyPair })
          talk(secure, { afterTls: true })
          return
        } else if (/^AUTH PLAIN/.test(line)) sock.write('235 ok\r\n')
        else if (/^(MAIL|RCPT)/.test(line)) sock.write('250 ok\r\n')
        else if (line === 'DATA') { inData = true; sock.write('354 send\r\n') }
        else if (line === 'QUIT') { sock.write('221 bye\r\n'); sock.end() }
        else sock.write('500 what\r\n')
      }
    })
    if (!afterTls) sock.write('220 fake ready\r\n')
  }
  const server = implicitTls ? tls.createServer(keyPair, (s) => talk(s)) : net.createServer((s) => talk(s))
  return { server, got }
}

const msg = {
  from: 'IOXET website <site@ioxet.com>',
  envelopeFrom: 'site@ioxet.com',
  to: ['hello@ioxet.com'],
  replyTo: 'sita@example.com',
  subject: 'Website message: Amigaa demo from Sita',
  text: 'Line one\n.starts with a dot\nनमस्ते',
}

for (const implicitTls of [true, false]) {
  test(`sends a notice over ${implicitTls ? 'TLS on port 465' : 'STARTTLS'}`, { skip: !keyPair && 'openssl not available' }, async () => {
    const { server, got } = fakeServer({ implicitTls })
    await new Promise((r) => server.listen(0, '127.0.0.1', r))
    const port = server.address().port
    const cfg = { host: '127.0.0.1', port, user: 'site@ioxet.com', pass: 'x', tlsOptions: { rejectUnauthorized: false }, forceImplicitTls: implicitTls }
    await sendMail(cfg, msg)
    server.close()
    assert.ok(got.lines.some((l) => /^AUTH PLAIN /.test(l)))
    if (!implicitTls) assert.ok(got.lines.includes('STARTTLS'))
    assert.ok(got.lines.includes('MAIL FROM:<site@ioxet.com>'))
    assert.ok(got.lines.includes('RCPT TO:<hello@ioxet.com>'))
    assert.match(got.data, /^Reply-To: sita@example.com$/m)
    const body = Buffer.from(got.data.split('\n\n')[1].replace(/\n/g, ''), 'base64').toString()
    assert.equal(body.replace(/\r\n/g, '\n'), msg.text)
  })
}

test('refuses to send without encryption', { skip: !keyPair && 'openssl not available' }, async () => {
  const server = net.createServer((s) => {
    s.write('220 hi\r\n')
    s.on('data', (d) => (/^EHLO/.test(d.toString()) ? s.write('250 fake\r\n') : s.write('221 bye\r\n')))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  await assert.rejects(sendMail({ host: '127.0.0.1', port: server.address().port }, msg), /no STARTTLS/)
  server.close()
})

test('form fields cannot add mail headers', () => {
  const raw = buildMessage({ ...msg, replyTo: 'a@b.co\r\nBcc: victim@example.com', subject: 'Hi\nBcc: x@y.z' })
  const headers = raw.split('\r\n\r\n')[0]
  assert.doesNotMatch(headers, /^Bcc:/m)
})
