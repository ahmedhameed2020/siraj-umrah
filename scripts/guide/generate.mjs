/**
 * Makes one picture of the visual registry with the Higgsfield API, during development only (ADR-014).
 *   HF_API_KEY_ID=… HF_API_KEY_SECRET=… node scripts/guide/generate.mjs RQ-003 [--prompt-file f] [--ref https://…] [--note "…"]
 * One call, one picture, one line in docs/guide/visual-spend.json. It never retries by itself, and refuses to pass the owner's cap.
 * The key comes from the environment, and is never printed or written.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const LEDGER = 'docs/guide/visual-spend.json'
const PRICE = { '1k/low': 0.04, '1k/medium': 0.06, '2k/low': 0.06, '2k/medium': 0.08 } // open.higgsfield.ai, seen 2026-12-16
const args = process.argv.slice(2), id = args[0]
const opt = (k) => args.flatMap((a, i) => (a === `--${k}` ? [args[i + 1]] : []))
const { HF_API_KEY_ID: key, HF_API_KEY_SECRET: secret } = process.env
if (!key || !secret) throw new Error('HF_API_KEY_ID and HF_API_KEY_SECRET are not set')
const { assets } = JSON.parse(readFileSync('docs/guide/visual-assets.json', 'utf8'))
const asset = assets.find((a) => a.id === id)
if (!asset?.model) throw new Error(`no generated asset ${id}`)
const ledger = JSON.parse(readFileSync(LEDGER, 'utf8'))
if (!ledger.approvedAssets.includes(id)) throw new Error(`${id} is not in the approved batch`)
const resolution = opt('resolution')[0] ?? '2k', quality = 'medium', price = PRICE[`${resolution}/${quality}`]
const spent = ledger.requests.reduce((n, r) => n + r.usd, 0)
if (spent + price > ledger.capUsd + 1e-9) throw new Error(`cap: ${spent.toFixed(2)} spent of ${ledger.capUsd}`)
const prompt = opt('prompt-file')[0] ? readFileSync(opt('prompt-file')[0], 'utf8').trim() : `${asset.prompt}\n\nAvoid: ${asset.negativePrompt}`
const body = { prompt, resolution, quality, aspect_ratio: asset.aspectRatio, ...(opt('ref').length ? { image_urls: opt('ref') } : {}) }
const n = ledger.requests.filter((r) => r.asset === id).length + 1
const headers = { Authorization: `Key ${key}:${secret}`, 'Content-Type': 'application/json' }

// Counted before it is sent: a lost answer must not become free money.
const line = { asset: id, try: n, at: new Date().toISOString(), model: asset.model, resolution, quality, references: opt('ref'), usd: price, requestId: null, status: 'sent', file: null, note: opt('note')[0] ?? '' }
ledger.requests.push(line)
const save = () => writeFileSync(LEDGER, JSON.stringify(ledger, null, 1) + '\n'); save()

const res = await fetch(`https://api.higgsfield.ai/${asset.model}`, { method: 'POST', headers: { ...headers, 'Idempotency-Key': createHash('sha256').update(`${id}/${n}/${line.at}`).digest('hex') }, body: JSON.stringify(body) })
const sent = await res.json().catch(() => ({}))
if (!res.ok) { line.status = `refused ${res.status}`; line.usd = 0; save(); throw new Error(`${res.status} ${JSON.stringify(sent).slice(0, 400)}`) }
line.requestId = sent.request_id; save()
for (let i = 0; i < 80; i++) {
  await new Promise((r) => setTimeout(r, 3000))
  const now = await fetch(sent.status_url, { headers }).then((r) => r.json()).catch(() => null)
  if (!now || ['queued', 'in_progress'].includes(now.status)) continue
  line.status = now.status
  if (now.status !== 'completed') { line.usd = 0; line.note += ' (not charged, per Higgsfield FAQ)'; save(); throw new Error(`${id}: ${now.status}`) }
  // Higgsfield keeps results for days only, so the master is saved here at once (not in git).
  mkdirSync('visual-masters', { recursive: true })
  const url = now.images[0].url, ext = /\.(png|jpe?g|webp)/i.exec(url)?.[1] ?? 'png'
  line.file = `visual-masters/${id.toLowerCase()}-t${n}.${ext}`; save()
  const got = await fetch(url)
  if (got.ok) writeFileSync(line.file, Buffer.from(await got.arrayBuffer())); else console.log('not downloaded', got.status, new URL(url).host)
  console.log(id, 'try', n, line.file, `total $${(spent + price).toFixed(2)}`); process.exit(0)
}
line.status = 'unknown, check the console'; save(); throw new Error('no answer in four minutes')
