// Fetches from sirajumrah.com with the staff member's own sign-in there. Read-only: GET requests only.
const BASE = 'https://sirajumrah.com'

async function api(query) {
  const res = await fetch(`${BASE}/admin/api/visa-form${query}`, { credentials: 'include', cache: 'no-store' })
  let body = null
  try { body = await res.json() } catch { /* not JSON: the sign-in page */ }
  if (!res.ok || !body) return { error: body?.error ?? (res.status === 401 || res.redirected ? 'signed_out' : `http_${res.status}`) }
  return body
}

async function file(id) {
  const res = await fetch(`${BASE}/admin/documents/${encodeURIComponent(id)}`, { credentials: 'include', cache: 'no-store' })
  if (!res.ok) return { error: `http_${res.status}` }
  const type = res.headers.get('content-type') ?? 'application/octet-stream'
  const bytes = new Uint8Array(await res.arrayBuffer())
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { type, data: btoa(bin) }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const run = msg?.type === 'api' ? api(String(msg.query ?? '')) : msg?.type === 'file' ? file(String(msg.id)) : Promise.resolve({ error: 'unknown' })
  run.then(reply, (e) => reply({ error: 'network', detail: String(e) }))
  return true
})
