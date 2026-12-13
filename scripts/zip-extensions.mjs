// Packs the Chrome extensions into zip files the admin downloads from /admin/extensions.
// Runs before every build (npm "prebuild"), so the zips always hold the extensions as they are in the repo.
// No dependencies: a small zip writer over node:zlib.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { deflateRawSync } from 'node:zlib'

const root = new URL('..', import.meta.url).pathname
const out = join(root, 'public', 'downloads')

/** Source folder, the zip's name, and the folder name inside the zip (what staff pick in «Load unpacked»). */
const EXTENSIONS = [
  { src: 'extension', zip: 'siraj-visa-extension.zip', folder: 'siraj-visa-extension' },
  { src: 'extensions/wasel', zip: 'wasel-extension.zip', folder: 'wasel-ext' },
]

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const walk = (dir) => readdirSync(dir).filter((n) => !n.startsWith('.')).sort().flatMap((n) => {
  const p = join(dir, n)
  return statSync(p).isDirectory() ? walk(p) : [p]
})

/** A fixed timestamp keeps the zip identical between builds when nothing changed. */
const DOS_TIME = 0, DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1

function zip(files) {
  const locals = [], centrals = []
  let offset = 0
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8')
    const packed = deflateRawSync(data, { level: 9 })
    const stored = packed.length >= data.length
    const body = stored ? data : packed
    const crc = crc32(data)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6)
    head.writeUInt16LE(stored ? 0 : 8, 8); head.writeUInt16LE(DOS_TIME, 10); head.writeUInt16LE(DOS_DATE, 12)
    head.writeUInt32LE(crc, 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(data.length, 22)
    head.writeUInt16LE(nameBuf.length, 26); head.writeUInt16LE(0, 28)
    const cen = Buffer.alloc(46)
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8)
    cen.writeUInt16LE(stored ? 0 : 8, 10); cen.writeUInt16LE(DOS_TIME, 12); cen.writeUInt16LE(DOS_DATE, 14)
    cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(data.length, 24)
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42)
    locals.push(head, nameBuf, body)
    centrals.push(cen, nameBuf)
    offset += head.length + nameBuf.length + body.length
  }
  const cenSize = centrals.reduce((s, b) => s + b.length, 0)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10)
  end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...centrals, end])
}

mkdirSync(out, { recursive: true })
for (const ext of EXTENSIONS) {
  const dir = join(root, ext.src)
  const files = walk(dir).map((p) => ({ name: `${ext.folder}/${relative(dir, p).split(sep).join('/')}`, data: readFileSync(p) }))
  const bytes = zip(files)
  writeFileSync(join(out, ext.zip), bytes)
  const { version } = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  console.log(`${ext.zip}: ${files.length} files, ${(bytes.length / 1024).toFixed(0)} KB, v${version}`)
}
