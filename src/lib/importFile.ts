/**
 * Turns a file the office already has into rows of cells, in the browser: an Excel sheet (.xlsx),
 * the first table of a Word file (.docx), or a CSV. The rows then go through readTable like pasted text.
 */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

function cell(v: unknown): string {
  if (v == null) return ''
  if (v instanceof Date) return iso(v)
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v)
  return String(v)
}

async function fromWord(file: File): Promise<string[][]> {
  const { unzipSync, strFromU8 } = await import('fflate')
  const zip = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name === 'word/document.xml' })
  const xml = zip['word/document.xml']
  if (!xml) throw new Error('not_word')
  const doc = new DOMParser().parseFromString(strFromU8(xml), 'application/xml')
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const table = doc.getElementsByTagNameNS(W, 'tbl')[0]
  if (!table) throw new Error('no_table')
  // Only this table's own rows and cells, not those of a table nested inside a cell.
  const own = (parent: Element, name: string) => Array.from(parent.children).filter((c) => c.localName === name)
  return own(table, 'tr').map((tr) => own(tr, 'tc').map((tc) =>
    own(tc, 'p').map((p) => Array.from(p.getElementsByTagNameNS(W, 't')).map((t) => t.textContent ?? '').join('')).join(' ').trim()))
}

function fromCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], field = '', quoted = false
  const sep = (text.split('\n')[0].match(/;/g)?.length ?? 0) > (text.split('\n')[0].match(/,/g)?.length ?? 0) ? ';' : ','
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c === '"' && text[i + 1] === '"') { field += '"'; i++ } else if (c === '"') quoted = false; else field += c }
    else if (c === '"') quoted = true
    else if (c === sep || c === '\t') { row.push(field); field = '' }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = '' }
    else field += c
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

export async function readFile(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase()
  if (name.endsWith('.docx')) return fromWord(file)
  if (name.endsWith('.csv') || name.endsWith('.txt')) return fromCsv((await file.text()).replace(/^﻿/, ''))
  if (name.endsWith('.xlsx')) {
    const { readSheet } = await import('read-excel-file/browser')
    const data = await readSheet(file)
    return data.map((r) => r.map(cell))
  }
  throw new Error('unsupported')
}
