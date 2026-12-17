// Site content: the facts ioxet.com shows (content/site.json in the website repository).
// Editors change a draft here; an admin's Publish commits the draft, and any new team photos,
// to the repository's main branch in one commit, and the usual GitHub deploy rebuilds the site.
// The GitHub key lives only in /etc/ioxet-admin/env (GITHUB_TOKEN) and is never shown.
import { companyChanges, companyProblems } from './company.mjs'
import { aboutChanges, aboutProblems, aboutImages, isAboutImage, IMAGE_DIR } from './about.mjs'
import { otherChanges } from './otherpages.mjs'
import { offeringChanges, offeringProblems } from './offerings.mjs'

// Company and contact (general info, locations, contacts, social media) has its own forms: see company.mjs.
// The simple sections: one form each. `required` fields must be filled before Publish,
// because the site's build refuses to run without them.
export const SECTIONS = {
  calculator: {
    title: 'Savings calculator',
    intro: 'The Amigaa price the savings calculator starts from. Everything else about Amigaa and OneERP is under Products and Services.',
    fields: [
      { k: 'amigaaMonthlyPrice', label: 'Amigaa monthly price in NPR, as a number', type: 'number', hint: 'e.g. 10000. Visitors can change it in the calculator.' },
    ],
  },
}

export { normalize } from './company.mjs'
export const PRODUCTS = ['Amigaa', 'OneERP', 'MeroERP']
export const MAX_USE_CASES = 6
export const MAX_TEAM = 30
export const PHOTO_DIR = 'src/img/team'
export const CONTENT_PATH = 'content/site.json'
export const PHOTO_MAX = 600 * 1024
// Where a picture goes in the repository: About pictures have their own folder (about.mjs).
export const photoPath = (name) => `${isAboutImage(name) ? IMAGE_DIR : PHOTO_DIR}/${name}`
// Every picture the draft uses, team photos and About pictures.
export const usedPhotos = (draft) => [...(draft.team || []).map((m) => m.photo), ...aboutImages(draft)].filter(Boolean)

const blank = (v) => v == null || String(v).trim() === ''
const clean = (v, max = 500) => (blank(v) ? null : String(v).replace(/\r\n?/g, '\n').trim().slice(0, max))
const isHttps = (v) => {
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}

// Reads one section's form into values, with any problems by field.
export function readSection(key, form) {
  const values = {}
  const errors = {}
  for (const f of SECTIONS[key].fields) {
    let v = clean(form[f.k], f.type === 'long' ? 1000 : 300)
    if (v != null && f.type === 'url' && !isHttps(v)) errors[f.k] = 'Use a full address starting with https://'
    if (v != null && f.type === 'email' && !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(v)) errors[f.k] = 'Check the email address.'
    if (v != null && f.type === 'number') {
      const n = Number(v.replace(/[,\s]/g, ''))
      if (!Number.isFinite(n) || n < 0 || n > 1e9) errors[f.k] = 'Use a plain number, e.g. 10000'
      else v = n
    }
    if (v == null && f.required) errors[f.k] = 'This is needed: the site shows it on every page.'
    values[f.k] = v
  }
  return { values, errors }
}

export function readUseCases(form) {
  const list = []
  const errors = {}
  for (let i = 0; i < MAX_USE_CASES; i++) {
    const u = {
      product: PRODUCTS.includes(form[`product${i}`]) ? form[`product${i}`] : PRODUCTS[0],
      who: clean(form[`who${i}`], 120),
      automated: clean(form[`automated${i}`], 400),
      result: clean(form[`result${i}`], 300),
    }
    if (!u.who && !u.automated && !u.result) continue
    if (!u.automated || !u.result) errors[i] = 'Fill in what was automated and the result, or clear the row.'
    list.push(u)
  }
  return { list, errors }
}

export const slugName = (name) =>
  String(name || 'person').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'person'

// locationIds: the offices a member can be stationed at. An unknown or empty choice means the
// main location (see team.mjs stationOf).
export function readMember(form, locationIds = []) {
  const m = {
    name: clean(form.name, 100),
    position: clean(form.position, 100),
    role: form.role === 'general' ? 'general' : 'leader',
    station: locationIds.includes(form.station) ? form.station : null,
    bio: clean(form.bio, 900),
    links: String(form.links || '').split(/\s+/).map((s) => s.trim()).filter(Boolean).slice(0, 5),
  }
  const errors = {}
  if (!m.name) errors.name = 'Add a name.'
  if (!m.position) errors.position = 'Add a position.'
  if (m.links.some((u) => !isHttps(u))) errors.links = 'Each link must be a full address starting with https://'
  return { member: m, errors }
}

// What kind of picture a file is, from its first bytes (never from its name).
export function photoType(buf) {
  if (buf.length > 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: 'webp', type: 'image/webp' }
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: 'jpg', type: 'image/jpeg' }
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', type: 'image/png' }
  return null
}

// Fields whose change is worth listing before Publish, in reading order.
export function changes(base, draft) {
  const out = []
  if (!base || !draft) return out
  out.push(...companyChanges(base, draft))
  out.push(...aboutChanges(base, draft))
  out.push(...offeringChanges(base, draft))
  for (const s of Object.values(SECTIONS)) {
    for (const f of s.fields) if (JSON.stringify(base[f.k] ?? null) !== JSON.stringify(draft[f.k] ?? null)) out.push(`${s.title}: ${f.label}`)
  }
  if (JSON.stringify(base.useCases || []) !== JSON.stringify(draft.useCases || [])) out.push('Use cases')
  const bt = base.team || [], dt = draft.team || []
  const names = (t) => t.map((m) => m.name)
  if (JSON.stringify(names(bt)) !== JSON.stringify(names(dt))) {
    for (const m of dt) if (!bt.some((b) => b.name === m.name)) out.push(`Team: added ${m.name}`)
    for (const m of bt) if (!dt.some((d) => d.name === m.name)) out.push(`Team: removed ${m.name}`)
    if (!out.some((c) => c.startsWith('Team:')) && bt.length === dt.length) out.push('Team: new order')
  }
  for (const m of dt) {
    const b = bt.find((x) => x.name === m.name)
    if (b && JSON.stringify(b) !== JSON.stringify(m)) out.push(`Team: ${m.name}`)
  }
  out.push(...otherChanges(base, draft))
  return out
}

// Problems that would stop the site's build or look broken. Empty means ready to publish.
export function problems(draft, photoNames) {
  const out = [...companyProblems(draft)]
  for (const s of Object.values(SECTIONS)) for (const f of s.fields) if (f.required && blank(draft[f.k])) out.push(`${s.title}: ${f.label} is empty.`)
  for (const m of draft.team || []) if (m.photo && !photoNames.has(m.photo)) out.push(`Team: the photo for ${m.name} is missing. Upload it again.`)
  out.push(...aboutProblems(draft, photoNames))
  out.push(...offeringProblems(draft))
  return out
}

// ---------- GitHub ----------

export class GitHubError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

export function gitHub({ token, repo, branch = 'main', fetchImpl = fetch, api = 'https://api.github.com' }) {
  const call = async (method, path, body) => {
    const res = await fetchImpl(`${api}/repos/${repo}${path}`, {
      method,
      headers: {
        accept: 'application/vnd.github+json',
        authorization: `Bearer ${token}`,
        'x-github-api-version': '2022-11-28',
        'user-agent': 'ioxet-admin',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      const why = res.status === 401 ? 'GitHub refused the key (it may have expired).'
        : res.status === 403 || res.status === 404 ? 'The GitHub key has no access to this repository, or lacks a permission.'
        : res.status === 409 || res.status === 422 ? 'The website changed on GitHub while you were editing.'
        : `GitHub answered ${res.status}.`
      throw new GitHubError(why, res.status)
    }
    return res.status === 204 ? null : res.json()
  }
  const head = async () => (await call('GET', `/git/ref/heads/${branch}`)).object.sha
  const fileAt = async (ref, path) => {
    const f = await call('GET', `/contents/${path}?ref=${encodeURIComponent(ref)}`)
    return { sha: f.sha, text: Buffer.from(f.content || '', 'base64').toString('utf8') }
  }
  return {
    branch,
    repo,
    // The live content and the names of the pictures already in the repository
    // (team photos, and About pictures once that folder exists).
    async load() {
      const sha = await head()
      const file = await fileAt(sha, CONTENT_PATH)
      const list = async (dir) => {
        try {
          const r = await call('GET', `/contents/${dir}?ref=${sha}`)
          return Array.isArray(r) ? r.map((d) => d.name) : []
        } catch (e) {
          if (e.status === 404) return []
          throw e
        }
      }
      const photos = [...(await list(PHOTO_DIR)), ...(await list(IMAGE_DIR)).filter(isAboutImage)]
      return { content: JSON.parse(file.text), blobSha: file.sha, photos }
    },
    // One commit with the content file and new photos. Refuses if the content file changed on
    // GitHub since `baseBlobSha` was loaded, so nobody's edit there is overwritten.
    async publish({ content, baseBlobSha, photos = [], message }) {
      const parent = await head()
      const current = await fileAt(parent, CONTENT_PATH)
      if (current.sha !== baseBlobSha) throw new GitHubError('The content file was changed on GitHub since you loaded it.', 409)
      const commit = await call('GET', `/git/commits/${parent}`)
      const text = JSON.stringify(content, null, 2) + '\n'
      const entries = [{ path: CONTENT_PATH, mode: '100644', type: 'blob', sha: (await call('POST', '/git/blobs', { content: text, encoding: 'utf-8' })).sha }]
      for (const p of photos) {
        const blob = await call('POST', '/git/blobs', { content: Buffer.from(p.data).toString('base64'), encoding: 'base64' })
        entries.push({ path: photoPath(p.name), mode: '100644', type: 'blob', sha: blob.sha })
      }
      const tree = await call('POST', '/git/trees', { base_tree: commit.tree.sha, tree: entries })
      const made = await call('POST', '/git/commits', { message, tree: tree.sha, parents: [parent] })
      await call('PATCH', `/git/refs/heads/${branch}`, { sha: made.sha, force: false })
      return { commit: made.sha, blobSha: entries[0].sha }
    },
    // One commit that changes a JSON file by `update(current)` (current is null when the file
    // doesn't exist yet) and adds pictures [{ path, data }]. The change is worked out from the file
    // as it is on GitHub at that moment, so other people's changes to it are kept. Tried twice if
    // someone else's commit lands in between.
    async updateJson({ path, update, files = [], message }) {
      for (let attempt = 0; ; attempt++) {
        const parent = await head()
        let current = null
        try {
          current = JSON.parse((await fileAt(parent, path)).text)
        } catch (e) {
          if (!(e instanceof GitHubError && e.status === 404)) throw e
        }
        const text = JSON.stringify(update(current), null, 2) + '\n'
        const commit = await call('GET', `/git/commits/${parent}`)
        const entries = [{ path, mode: '100644', type: 'blob', sha: (await call('POST', '/git/blobs', { content: text, encoding: 'utf-8' })).sha }]
        for (const f of files) {
          const blob = await call('POST', '/git/blobs', { content: Buffer.from(f.data).toString('base64'), encoding: 'base64' })
          entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha })
        }
        const tree = await call('POST', '/git/trees', { base_tree: commit.tree.sha, tree: entries })
        const made = await call('POST', '/git/commits', { message, tree: tree.sha, parents: [parent] })
        try {
          await call('PATCH', `/git/refs/heads/${branch}`, { sha: made.sha, force: false })
          return { commit: made.sha }
        } catch (e) {
          if (attempt >= 1 || !(e instanceof GitHubError && (e.status === 409 || e.status === 422))) throw e
        }
      }
    },
    // The deploy started by a commit: { status, conclusion, url } or null if not seen yet.
    async deployOf(commit) {
      const r = await call('GET', `/actions/runs?head_sha=${commit}&per_page=1`)
      const run = r.workflow_runs?.[0]
      return run ? { status: run.status, conclusion: run.conclusion, url: run.html_url } : null
    },
  }
}

// ---------- multipart forms (the team member form, which can carry a photo) ----------

export async function readMultipart(req, limit, HttpError) {
  const ct = String(req.headers['content-type'] || '')
  const m = ct.match(/^multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;\s]+))/i)
  if (!m) throw new HttpError(415, 'Unsupported form type')
  if (Number(req.headers['content-length'] || 0) > limit) throw new HttpError(413, 'Form too large')
  const chunks = []
  let size = 0
  for await (const c of req) {
    size += c.length
    if (size > limit) throw new HttpError(413, 'Form too large')
    chunks.push(c)
  }
  const body = Buffer.concat(chunks)
  const delim = Buffer.from(`--${m[1] || m[2]}`)
  const fields = {}
  const files = {}
  let pos = body.indexOf(delim)
  while (pos !== -1) {
    const start = pos + delim.length
    if (body.subarray(start, start + 2).toString() === '--') break
    const next = body.indexOf(delim, start)
    if (next === -1) break
    const part = body.subarray(start + 2, next - 2) // skip CRLF after the boundary and before the next
    const split = part.indexOf('\r\n\r\n')
    if (split !== -1) {
      const head = part.subarray(0, split).toString('utf8')
      const data = part.subarray(split + 4)
      const name = head.match(/name="([^"]*)"/i)?.[1]
      const filename = head.match(/filename="([^"]*)"/i)?.[1]
      if (name && filename != null) {
        if (data.length && !(name in files)) files[name] = { filename, data }
      } else if (name && !(name in fields)) fields[name] = data.toString('utf8')
    }
    pos = next
  }
  return { fields, files }
}
