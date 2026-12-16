// The public contact form on www.ioxet.com posts here (through nginx at /api/contact).
// Plain HTML form, no scripts: success and problems are answered with a redirect to a static page.

export const TOPICS = ['Amigaa demo', 'OneERP demo', 'Pricing', 'Partnership', 'Something else']
export const REPLY_BY = ['Email', 'Phone call', 'WhatsApp', 'Video call']

const EMAIL = /^[^\s@<>()",;:]{1,64}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

const clean = (v, max) =>
  String(v ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .trim()
    .slice(0, max)

// Returns { ok, spam, fields, problems }. Problems are field names with what's wrong.
export function checkContact(form) {
  const fields = {
    name: clean(form.name, 100),
    email: clean(form.email, 200).toLowerCase(),
    company: clean(form.company, 150),
    phone: clean(form.phone, 40),
    topic: TOPICS.includes(form.topic) ? form.topic : '',
    reply_by: REPLY_BY.includes(form.reply_by) ? form.reply_by : '',
    body: clean(form.message, 5000),
  }
  const problems = {}
  if (fields.name.length < 2) problems.name = 'Name is missing.'
  if (!EMAIL.test(fields.email)) problems.email = 'Email address looks wrong.'
  if (fields.phone && !/^[+\d][\d\s().-]{5,}$/.test(fields.phone)) problems.phone = 'Phone number looks wrong.'
  if (fields.body.length < 5) problems.message = 'Message is missing.'

  // Signs of a bot: the hidden "website" field filled in, or a message that is mostly links.
  const links = (fields.body.match(/https?:\/\//gi) || []).length
  const spam = Boolean(String(form.website ?? '').trim()) || links > 3 || /<a\s+href/i.test(fields.body)

  return { ok: !Object.keys(problems).length, spam, fields, problems }
}

export function saveMessage(db, fields, { ip = '', agent = '' } = {}) {
  const r = db
    .prepare(`INSERT INTO messages (created_at, name, email, company, phone, topic, reply_by, body, ip, agent)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(Date.now(), fields.name, fields.email, fields.company, fields.phone, fields.topic, fields.reply_by, fields.body, ip, agent)
  return Number(r.lastInsertRowid)
}

export function notice(fields, id, adminUrl) {
  const lines = [
    `New message from the ioxet.com contact form.`,
    '',
    `Name: ${fields.name}`,
    `Email: ${fields.email}`,
    fields.company && `Company: ${fields.company}`,
    fields.phone && `Phone: ${fields.phone}`,
    fields.topic && `About: ${fields.topic}`,
    fields.reply_by && `Prefers: ${fields.reply_by}`,
    '',
    fields.body,
    '',
    adminUrl ? `Open it in the admin: ${adminUrl}/messages/${id}` : '',
  ].filter((l) => l !== false && l !== null && l !== undefined)
  return {
    subject: `Website message: ${fields.topic || 'contact form'} from ${fields.name}`,
    text: lines.join('\n'),
  }
}
