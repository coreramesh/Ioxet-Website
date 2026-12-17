// HTML for the admin. Server-rendered, no scripts. Every value goes through esc().
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { esc } from './http.mjs'

// The stylesheet's address carries a hash of its contents, so a browser or Cloudflare never keeps
// an old copy after a deploy.
const CSS_V = createHash('sha256').update(readFileSync(new URL('../static/admin.css', import.meta.url))).digest('hex').slice(0, 10)

export const ROLE_NAMES = { admin: 'Admin', editor: 'Editor', hr: 'HR' }
export const ROLE_HELP = {
  admin: 'Everything, including users and the sign-in log.',
  editor: 'Messages, client pages, site content (an admin publishes it) and posts (an editor publishes those).',
  hr: 'Writing posts (an admin or editor publishes them), and jobs once careers is added.',
}

const fmt = (ms) => {
  if (!ms) return '—'
  const d = new Date(ms)
  // Shown in Nepal time, which is where the team works.
  return d.toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
export { fmt as formatTime }
export { csrfField, noteHtml }

const csrfField = (s) => `<input type="hidden" name="csrf" value="${esc(s.csrf)}">`

function page({ title, body, auth = false }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="same-origin">
<title>${esc(title)} · IOXET Admin</title>
<link rel="icon" href="/static/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/static/admin.css?v=${CSS_V}">
</head>
<body${auth ? ' class="auth-body"' : ''}>
${body}
</body>
</html>`
}

// Pages are listed here so the sidebar can show what's coming. `soon` items aren't links yet.
const NAV = [
  { key: 'home', href: '/', label: 'Overview', roles: ['admin', 'editor', 'hr'] },
  { key: 'messages', href: '/messages', label: 'Messages', roles: ['admin', 'editor'] },
  { key: 'pages', href: '/pages', label: 'Client pages', roles: ['admin', 'editor'] },
  { key: 'content', href: '/content', label: 'Site content', roles: ['admin', 'editor'] },
  { key: 'posts', href: '/posts', label: 'Posts', roles: ['admin', 'editor', 'hr'] },
  { key: 'jobs', label: 'Careers', soon: true, roles: ['admin', 'hr'] },
  { key: 'users', href: '/users', label: 'Users', roles: ['admin'] },
  { key: 'activity', href: '/activity', label: 'Sign-in log', roles: ['admin'] },
]

export function shell({ title, active, user, session, body, counts = {} }) {
  const nav = NAV.filter((n) => n.roles.includes(user.role))
    .map((n) =>
      n.soon
        ? `<a class="soon" aria-disabled="true">${esc(n.label)} <span class="pill grey">Soon</span></a>`
        : `<a href="${n.href}"${active === n.key ? ' aria-current="page"' : ''}>${esc(n.label)}${counts[n.key] ? ` <span class="pill">${counts[n.key]}</span>` : ''}</a>`)
    .join('')
  return page({
    title,
    body: `<div class="shell">
<aside class="side">
  <div class="brand"><img src="/static/ioxet-labs.svg" alt="IOXET Labs" width="110" height="22"><span>Admin</span></div>
  <nav class="nav" aria-label="Admin">${nav}</nav>
  <div class="me">
    <div><strong>${esc(user.name || user.username)}</strong><span class="muted small">${esc(ROLE_NAMES[user.role])} · <a href="/account">Account</a></span></div>
    <form method="post" action="/logout">${csrfField(session)}<button class="btn ghost sm" type="submit">Sign out</button></form>
  </div>
</aside>
<main class="main">
${body}
</main>
</div>`,
  })
}

const authCard = (title, inner) =>
  page({
    title,
    auth: true,
    body: `<div class="auth"><div class="card">
<img src="/static/ioxet-labs.svg" alt="IOXET Labs" width="130" height="26">
${inner}
<p class="foot">IOXET Labs admin. Authorised staff only.</p>
</div></div>`,
  })

const noteHtml = (n) => (n ? `<p class="note ${esc(n.kind || '')}" role="status">${esc(n.text)}</p>` : '')

export const loginPage = ({ note, username = '' } = {}) =>
  authCard(
    'Sign in',
    `<h1>Sign in</h1>
<p class="muted">Use the user name and password an admin gave you.</p>
${noteHtml(note)}
<form class="stack" method="post" action="/login">
  <div class="fld"><label for="u">User name</label><input id="u" name="username" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" required maxlength="60" value="${esc(username)}"></div>
  <div class="fld"><label for="p">Password</label><input id="p" name="password" type="password" autocomplete="current-password" required maxlength="200"></div>
  <button class="btn" type="submit">Continue</button>
</form>`)

export const codePage = ({ note } = {}) =>
  authCard(
    'Enter your code',
    `<h1>Enter your code</h1>
<p class="muted">Open your authenticator app and type the 6-digit code for IOXET Admin.</p>
${noteHtml(note)}
<form class="stack" method="post" action="/login/code">
  <div class="fld"><label for="c">6-digit code</label><input class="code" id="c" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required autofocus></div>
  <button class="btn" type="submit">Sign in</button>
</form>
<p class="foot"><a href="/login">Start again</a></p>`)

export function overview({ user, session, counts, recent, lastLogin }) {
  const canMessages = ['admin', 'editor'].includes(user.role)
  return shell({
    title: 'Overview',
    active: 'home',
    user,
    session,
    counts,
    body: `<div class="head"><div><h1>Hello, ${esc((user.name || user.username).split(' ')[0])}</h1><p class="muted">Previous sign-in: ${esc(fmt(lastLogin))}</p></div></div>
${canMessages ? `<div class="stats">
  <div class="stat"><b>${counts.messages || 0}</b><span>New messages</span></div>
  <div class="stat"><b>${counts.week || 0}</b><span>Messages in the last 7 days</span></div>
  <div class="stat"><b>${counts.total || 0}</b><span>Messages in all</span></div>
</div>
<section class="box"><div class="head"><h2>Latest messages</h2><a href="/messages">All messages</a></div>
${messageTable(recent)}
</section>` : `<section class="box"><p>Careers and job applications are coming next. Nothing here needs you yet.</p></section>`}
<section class="box"><h2>Coming next</h2>
<p class="muted">Careers: job posts and applications.</p></section>`,
  })
}

function messageTable(rows) {
  if (!rows.length) return '<p class="empty">No messages yet. When someone sends the form on ioxet.com, it shows here.</p>'
  return `<table class="table">
<thead><tr><th>From</th><th class="hide-s">About</th><th>Received</th><th>Status</th></tr></thead>
<tbody>${rows
    .map((m) => `<tr${m.status === 'new' ? ' class="new"' : ''}>
<td><a class="row" href="/messages/${m.id}">${esc(m.name)}${m.company ? ` <span class="muted">· ${esc(m.company)}</span>` : ''}</a><span class="clip">${esc(m.body.slice(0, 160))}</span></td>
<td class="hide-s">${esc(m.topic || '—')}</td>
<td>${esc(fmt(m.created_at))}</td>
<td>${m.status === 'new' ? '<span class="pill">New</span>' : '<span class="pill green">Handled</span>'}</td>
</tr>`)
    .join('')}</tbody></table>`
}

export function messagesPage({ user, session, counts, rows, status, page: pg, pages }) {
  const tab = (key, label) => `<a href="/messages?status=${key}"${status === key ? ' aria-current="page"' : ''}>${label}</a>`
  const pager = pages > 1
    ? `<div class="actions pager">${pg > 1 ? `<a class="btn ghost sm" href="/messages?status=${status}&page=${pg - 1}">Newer</a>` : ''}<span class="muted small">Page ${pg} of ${pages}</span>${pg < pages ? `<a class="btn ghost sm" href="/messages?status=${status}&page=${pg + 1}">Older</a>` : ''}</div>`
    : ''
  return shell({
    title: 'Messages',
    active: 'messages',
    user,
    session,
    counts,
    body: `<div class="head"><div><h1>Messages</h1><p class="muted">From the contact form on ioxet.com.</p></div></div>
<div class="tabs">${tab('new', 'New')}${tab('handled', 'Handled')}${tab('all', 'All')}</div>
<section class="box">${messageTable(rows)}${pager}</section>`,
  })
}

export function messagePage({ user, session, counts, m, handledBy, note }) {
  const replyHref = `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent('Re: your message to IOXET Labs')}`
  return shell({
    title: `Message from ${m.name}`,
    active: 'messages',
    user,
    session,
    counts,
    body: `<div class="head"><div><p class="small"><a href="/messages">← Messages</a></p><h1>${esc(m.name)}</h1><p class="muted">${esc(m.topic || 'Contact form')} · ${esc(fmt(m.created_at))}</p></div>
<div class="actions">
  <a class="btn" href="${esc(replyHref)}">Reply by email</a>
  <form class="inline" method="post" action="/messages/${m.id}/status">${csrfField(session)}<input type="hidden" name="status" value="${m.status === 'new' ? 'handled' : 'new'}"><button class="btn ghost" type="submit">${m.status === 'new' ? 'Mark handled' : 'Mark as new'}</button></form>
</div></div>
${noteHtml(note)}
<section class="box">
<dl class="facts">
  <dt>Email</dt><dd><a href="${esc(replyHref)}">${esc(m.email)}</a></dd>
  ${m.company ? `<dt>Company</dt><dd>${esc(m.company)}</dd>` : ''}
  ${m.phone ? `<dt>Phone</dt><dd><a href="tel:${esc(m.phone.replace(/[^+\d]/g, ''))}">${esc(m.phone)}</a></dd>` : ''}
  ${m.reply_by ? `<dt>Prefers</dt><dd>${esc(m.reply_by)}</dd>` : ''}
  <dt>Status</dt><dd>${m.status === 'new' ? '<span class="pill">New</span>' : `<span class="pill green">Handled</span> <span class="muted small">by ${esc(handledBy || 'someone')}, ${esc(fmt(m.handled_at))}</span>`}</dd>
</dl>
<pre class="body">${esc(m.body)}</pre>
</section>
${user.role === 'admin' ? `<section class="box"><h2>Delete</h2><p class="muted">Removes this message for everyone. It can't be undone.</p>
<form method="post" action="/messages/${m.id}/delete">${csrfField(session)}<div class="actions"><label class="small"><input type="checkbox" name="confirm" value="yes" required> I want to delete this message</label><button class="btn danger sm" type="submit">Delete message</button></div></form></section>` : ''}`,
  })
}

export function usersPage({ user, session, counts, users, note }) {
  return shell({
    title: 'Users',
    active: 'users',
    user,
    session,
    counts,
    body: `<div class="head"><div><h1>Users</h1><p class="muted">Who can sign in to the admin, and what each can do.</p></div><a class="btn" href="/users/new">Add a user</a></div>
${noteHtml(note)}
<section class="box"><table class="table">
<thead><tr><th>Name</th><th>Role</th><th class="hide-s">Authenticator</th><th class="hide-s">Last sign-in</th><th></th></tr></thead>
<tbody>${users
      .map((u) => `<tr>
<td><strong>${esc(u.name || u.username)}</strong><span class="muted small sub">${esc(u.username)}${u.email ? ` · ${esc(u.email)}` : ''}</span></td>
<td>${esc(ROLE_NAMES[u.role])}${u.disabled ? ' <span class="pill grey">Off</span>' : ''}</td>
<td class="hide-s">${u.totp_enabled ? '<span class="pill green">Set up</span>' : '<span class="pill amber">Not yet</span>'}</td>
<td class="hide-s">${esc(fmt(u.last_login_at))}</td>
<td><a href="/users/${u.id}">Manage</a></td>
</tr>`)
      .join('')}</tbody></table></section>
<section class="box"><h2>Roles</h2><dl class="facts">${Object.entries(ROLE_NAMES).map(([k, v]) => `<dt>${v}</dt><dd>${esc(ROLE_HELP[k])}</dd>`).join('')}</dl></section>`,
  })
}

const roleSelect = (current) =>
  `<select id="role" name="role" required>${Object.entries(ROLE_NAMES)
    .map(([k, v]) => `<option value="${k}"${k === current ? ' selected' : ''}>${v}: ${esc(ROLE_HELP[k])}</option>`)
    .join('')}</select>`

export function newUserPage({ user, session, counts, values = {}, errors = {} }) {
  const err = (k) => (errors[k] ? `<span class="err">${esc(errors[k])}</span>` : '')
  return shell({
    title: 'Add a user',
    active: 'users',
    user,
    session,
    counts,
    body: `<div class="head"><div><p class="small"><a href="/users">← Users</a></p><h1>Add a user</h1><p class="muted">They get a temporary password, choose their own at first sign-in, then set up an authenticator app.</p></div></div>
<section class="box"><form class="stack" method="post" action="/users">${csrfField(session)}
  <div class="fld"><label for="name">Full name</label><input id="name" name="name" type="text" required maxlength="100" value="${esc(values.name || '')}">${err('name')}</div>
  <div class="fld"><label for="username">User name</label><input id="username" name="username" type="text" required maxlength="40" autocapitalize="none" spellcheck="false" value="${esc(values.username || '')}"><small>Letters, numbers, dots, dashes. Used to sign in.</small>${err('username')}</div>
  <div class="fld"><label for="email">Work email</label><input id="email" name="email" type="email" maxlength="200" value="${esc(values.email || '')}">${err('email')}</div>
  <div class="fld"><label for="role">Role</label>${roleSelect(values.role || 'editor')}${err('role')}</div>
  <div class="actions"><button class="btn" type="submit">Add user</button><a class="btn ghost" href="/users">Cancel</a></div>
</form></section>`,
  })
}

// Shown once, right after a user is added or their password is reset.
export function tempPasswordPage({ user, session, counts, target, temp, isNew }) {
  return shell({
    title: 'Temporary password',
    active: 'users',
    user,
    session,
    counts,
    body: `<div class="head"><div><h1>${isNew ? 'User added' : 'Password reset'}</h1></div></div>
<section class="box">
<p>Give <strong>${esc(target.name || target.username)}</strong> this temporary password in person or by phone. It's shown only once.</p>
<p class="secret">${esc(temp)}</p>
<p class="muted">User name: <strong>${esc(target.username)}</strong>. At their first sign-in they choose a new password and set up an authenticator app.</p>
<a class="btn" href="/users">Done</a>
</section>`,
  })
}

export function userPage({ user, session, counts, target, note, isSelf }) {
  const action = (name, label, cls = 'ghost', extra = '') =>
    `<form class="inline" method="post" action="/users/${target.id}">${csrfField(session)}<input type="hidden" name="action" value="${name}">${extra}<button class="btn ${cls} sm" type="submit">${label}</button></form>`
  return shell({
    title: target.name || target.username,
    active: 'users',
    user,
    session,
    counts,
    body: `<div class="head"><div><p class="small"><a href="/users">← Users</a></p><h1>${esc(target.name || target.username)}</h1><p class="muted">${esc(target.username)}${target.email ? ` · ${esc(target.email)}` : ''}</p></div></div>
${noteHtml(note)}
<section class="box"><dl class="facts">
  <dt>Role</dt><dd>${esc(ROLE_NAMES[target.role])}</dd>
  <dt>Status</dt><dd>${target.disabled ? 'Turned off: cannot sign in' : 'Can sign in'}</dd>
  <dt>Authenticator</dt><dd>${target.totp_enabled ? 'Set up' : 'Not set up yet'}</dd>
  <dt>Added</dt><dd>${esc(fmt(target.created_at))}</dd>
  <dt>Last sign-in</dt><dd>${esc(fmt(target.last_login_at))}</dd>
</dl></section>
${isSelf ? '<p class="note">To change your own password or authenticator, use <a href="/account">Account</a>. Another admin manages your role.</p>' : `
<section class="box"><h2>Role</h2>
<form class="stack" method="post" action="/users/${target.id}">${csrfField(session)}<input type="hidden" name="action" value="role">
<div class="fld"><label for="role">Role</label>${roleSelect(target.role)}</div>
<div><button class="btn sm" type="submit">Save role</button></div></form></section>
<section class="box"><h2>Access</h2><p class="muted">Resetting signs them out everywhere.</p>
<div class="actions">
${action('reset-password', 'Reset password')}
${target.totp_enabled ? action('reset-2fa', 'Reset authenticator') : ''}
${target.disabled ? action('enable', 'Turn on sign-in') : action('disable', 'Turn off sign-in', 'danger')}
</div></section>`}`,
  })
}

export function accountPage({ user, session, counts, note }) {
  return shell({
    title: 'Account',
    active: 'account',
    user,
    session,
    counts,
    body: `<div class="head"><div><h1>Your account</h1><p class="muted">${esc(user.username)} · ${esc(ROLE_NAMES[user.role])}</p></div></div>
${noteHtml(note)}
<section class="box"><h2>Password</h2><p class="muted">At least 12 characters. A short sentence is easy to remember.</p><a class="btn ghost" href="/account/password">Change password</a></section>
<section class="box"><h2>Authenticator app</h2><p>${user.totp_enabled ? 'Set up. You enter a code from it each time you sign in.' : 'Not set up yet.'}</p>${user.totp_enabled ? '<p class="muted small">Lost your phone? Ask another admin to reset it.</p>' : '<a class="btn" href="/account/authenticator">Set it up</a>'}</section>
<section class="box"><h2>Signed-in devices</h2><p class="muted">Signs you out on every device, including this one.</p>
<form method="post" action="/account/sign-out-all">${csrfField(session)}<button class="btn ghost sm" type="submit">Sign out everywhere</button></form></section>`,
  })
}

export function passwordPage({ user, session, counts, forced, error }) {
  const form = `<form class="stack" method="post" action="/account/password">${csrfField(session)}
  ${forced ? '' : `<div class="fld"><label for="cur">Current password</label><input id="cur" name="current" type="password" autocomplete="current-password" required maxlength="200"></div>`}
  ${forced ? `<div class="fld"><label for="cur">Temporary password</label><input id="cur" name="current" type="password" autocomplete="current-password" required maxlength="200"></div>` : ''}
  <div class="fld"><label for="new">New password</label><input id="new" name="password" type="password" autocomplete="new-password" required minlength="12" maxlength="200"><small>At least 12 characters.</small></div>
  <div class="fld"><label for="again">New password again</label><input id="again" name="again" type="password" autocomplete="new-password" required minlength="12" maxlength="200"></div>
  ${error ? `<p class="note bad">${esc(error)}</p>` : ''}
  <button class="btn" type="submit">Save password</button>
</form>`
  if (forced) {
    return authCard('Choose a password', `<h1>Choose your password</h1><p class="muted">Replace the temporary password with one only you know.</p>${form}`)
  }
  return shell({ title: 'Change password', active: 'account', user, session, counts, body: `<div class="head"><div><p class="small"><a href="/account">← Account</a></p><h1>Change password</h1></div></div><section class="box">${form}</section>` })
}

export function authenticatorPage({ user, session, counts, forced, secretSpaced, uri, error }) {
  const inner = `<ol class="steps">
  <li>Install an authenticator app on your phone, such as Google Authenticator, Microsoft Authenticator or 1Password.</li>
  <li>In the app, add an account and choose to enter a setup key.</li>
  <li>Type this key, as a time-based key named IOXET Admin:</li>
</ol>
<p class="secret">${esc(secretSpaced)}</p>
<p class="small muted">On this phone? <a href="${esc(uri)}">Open it in your authenticator app</a>.</p>
<form class="stack" method="post" action="/account/authenticator">${csrfField(session)}
  <div class="fld"><label for="c">Then type the 6-digit code it shows</label><input class="code" id="c" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required></div>
  ${error ? `<p class="note bad">${esc(error)}</p>` : ''}
  <button class="btn" type="submit">Turn it on</button>
</form>`
  if (forced) {
    return authCard('Set up your authenticator', `<h1>One more step</h1><p class="muted">Every sign-in needs a code from an app on your phone, so a stolen password isn't enough.</p>${inner}`)
  }
  return shell({ title: 'Authenticator app', active: 'account', user, session, counts, body: `<div class="head"><div><p class="small"><a href="/account">← Account</a></p><h1>Set up your authenticator app</h1></div></div><section class="box">${inner}</section>` })
}

const ACTIONS = {
  'login': 'Signed in',
  'login-failed': 'Wrong password',
  'code-failed': 'Wrong code',
  'locked': 'Locked for 15 minutes after too many tries',
  'logout': 'Signed out',
  'password-changed': 'Changed password',
  '2fa-on': 'Set up authenticator',
  'sign-out-all': 'Signed out everywhere',
  'user-added': 'Added user',
  'user-role': 'Changed role',
  'user-reset-password': 'Reset password',
  'user-reset-2fa': 'Reset authenticator',
  'user-disabled': 'Turned off sign-in',
  'user-enabled': 'Turned on sign-in',
  'message-deleted': 'Deleted a message',
  'page-added': 'Added a client page',
  'page-saved': 'Saved a client page',
  'page-deleted': 'Deleted a client page',
  'page-code-made': 'Made an access code',
  'page-code-off': 'Turned off an access code',
  'pages-imported': 'Copied the old client pages',
  'content-loaded': 'Loaded the live site content',
  'content-published': 'Published site content',
}

export function activityPage({ user, session, counts, rows }) {
  return shell({
    title: 'Sign-in log',
    active: 'activity',
    user,
    session,
    counts,
    body: `<div class="head"><div><h1>Sign-in log</h1><p class="muted">The latest 200 sign-ins and account changes.</p></div></div>
<section class="box">${rows.length ? `<table class="table"><thead><tr><th>When</th><th>Who</th><th>What</th><th class="hide-s">From</th></tr></thead><tbody>${rows
      .map((r) => `<tr><td>${esc(fmt(r.at))}</td><td>${esc(r.username || '—')}</td><td>${esc(ACTIONS[r.action] || r.action)}${r.detail ? ` <span class="muted small">${esc(r.detail)}</span>` : ''}</td><td class="hide-s">${esc(r.ip)}</td></tr>`)
      .join('')}</tbody></table>` : '<p class="empty">Nothing yet.</p>'}</section>`,
  })
}

export const notFoundPage = () =>
  authCard('Not found', `<h1>Page not found</h1><p class="muted">That address isn't part of the admin.</p><a class="btn" href="/">Go to the overview</a>`)

export const errorPage = (status, text) =>
  authCard('Something went wrong', `<h1>${status === 403 ? 'Not allowed' : 'Something went wrong'}</h1><p class="muted">${esc(text)}</p><a class="btn" href="/">Go to the overview</a>`)
