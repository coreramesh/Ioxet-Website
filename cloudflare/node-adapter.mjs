// Runs a Node-style (req, res) handler, the admin in backend/lib/app.mjs, for a fetch Request.
// Only the parts of req and res that the admin uses are here.

export async function runNodeHandler(handle, request) {
  const url = new URL(request.url)
  const headers = {}
  for (const [k, v] of request.headers) headers[k] = v
  const body = request.body ? Buffer.from(await request.arrayBuffer()) : null
  const req = {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    socket: { remoteAddress: headers['x-real-ip'] || '' },
    async *[Symbol.asyncIterator]() {
      if (body && body.length) yield body
    },
  }

  return new Promise((resolve, reject) => {
    const set = new Map()
    let done = false
    const res = {
      statusCode: 200,
      headersSent: false,
      setHeader(k, v) {
        set.set(String(k).toLowerCase(), [k, v])
      },
      getHeader(k) {
        return set.get(String(k).toLowerCase())?.[1]
      },
      removeHeader(k) {
        set.delete(String(k).toLowerCase())
      },
      writeHead(status, h = {}) {
        res.statusCode = status
        for (const [k, v] of Object.entries(h)) set.set(k.toLowerCase(), [k, v])
        res.headersSent = true
        return res
      },
      end(chunk) {
        if (done) return
        done = true
        res.headersSent = true
        const out = new Headers()
        for (const [key, [, v]] of set) {
          if (key === 'content-length') continue
          if (Array.isArray(v)) for (const one of v) out.append(key, String(one))
          else out.set(key, String(v))
        }
        const bytes = chunk == null ? null : typeof chunk === 'string' ? Buffer.from(chunk) : chunk
        const noBody = !bytes || !bytes.length || res.statusCode === 204 || res.statusCode === 304 || request.method === 'HEAD'
        resolve(new Response(noBody ? null : bytes, { status: res.statusCode, headers: out }))
      },
    }
    Promise.resolve()
      .then(() => handle(req, res))
      .then(
        () => {
          if (!done) resolve(new Response('No response', { status: 500, headers: { 'Content-Type': 'text/plain' } }))
        },
        (e) => (done ? console.error(e) : reject(e)),
      )
  })
}
