/**
 * The settings centre: the business details the owner edits on one page, and the campaign's logo.
 * Every editable key is listed here once with its kind; one generic form renders and saves any section (ADR-008).
 */
import type { Role } from './auth'
import type { Db, SqlStatement } from './db'
import type { BucketLike } from './env'
import { sniffType } from './documents'
import { qatarDate } from './trips'

export type SettingsSection = 'campaign' | 'contact' | 'payment'
export interface FieldDef {
  key: string
  label: string
  hint?: string
  kind: 'text' | 'phone' | 'email' | 'url' | 'date' | 'iban' | 'textarea' | 'number'
  required?: boolean
  dir?: 'ltr' | 'rtl'
  max?: number
}

export const SECTIONS: Record<SettingsSection, { title: string; fields: FieldDef[] }> = {
  campaign: {
    title: 'الحملة والترخيص',
    fields: [
      { key: 'brand_name_ar', label: 'اسم الحملة بالعربية', hint: 'يظهر في رأس الصفحات والأوراق. اتركه فارغًا ليُستعمل الاسم الافتراضي.', kind: 'text', max: 80 },
      { key: 'brand_name_en', label: 'اسم الحملة بالإنجليزية', hint: 'يظهر في الأوراق المطبوعة بالإنجليزية.', kind: 'text', dir: 'ltr', max: 80 },
      { key: 'company_name_ar', label: 'اسم الشركة بالعربية', hint: 'الاسم المسجّل في السجل التجاري، ويُطبع على الإيصالات.', kind: 'text', required: true, max: 120 },
      { key: 'company_name_en', label: 'اسم الشركة بالإنجليزية', hint: 'كما هو مكتوب في السجل التجاري.', kind: 'text', dir: 'ltr', max: 120 },
      { key: 'license_no', label: 'رقم الترخيص', hint: 'رقم ترخيص الحملة لدى الجهة المختصة.', kind: 'text', required: true, dir: 'ltr', max: 40 },
      { key: 'license_until', label: 'تاريخ انتهاء الترخيص', hint: 'ننبّهك قبل انتهائه بستين يومًا.', kind: 'date', dir: 'ltr' },
      { key: 'verify_url', label: 'رابط التحقق من الترخيص', hint: 'صفحة الجهة الرسمية التي يتحقق منها المعتمر من ترخيص الحملة.', kind: 'url', dir: 'ltr' },
    ],
  },
  contact: {
    title: 'التواصل والعنوان',
    fields: [
      { key: 'phone', label: 'الهاتف الرئيسي', hint: 'يظهر للمعتمرين وفي رسائل واتساب. يكفي كتابة الأرقام الثمانية.', kind: 'phone', required: true, dir: 'ltr' },
      { key: 'phone_2', label: 'هاتف إضافي', kind: 'phone', dir: 'ltr' },
      { key: 'phone_3', label: 'هاتف إضافي آخر', kind: 'phone', dir: 'ltr' },
      { key: 'phone_4', label: 'هاتف إضافي رابع', hint: 'الأرقام الأربعة تُطبع على سند القبض وسند الصرف.', kind: 'phone', dir: 'ltr' },
      { key: 'ksa_supervisor_phone', label: 'جوال مشرف الحملة في السعودية', hint: 'يُطبع على بطاقات المعتمرين بجانب رقم المكتب. اتركه فارغًا ليُطبع رقم المكتب وحده.', kind: 'phone', dir: 'ltr' },
      { key: 'email', label: 'البريد الإلكتروني', hint: 'يُطبع على الأوراق للتواصل الرسمي.', kind: 'email', dir: 'ltr' },
      { key: 'office_address', label: 'عنوان المكتب', hint: 'وصف مختصر يفهمه المعتمر، مثل: أبو هامور، بجوار المركز الصحي.', kind: 'text' },
      { key: 'address_national', label: 'العنوان الوطني', hint: 'رقم المبنى والشارع والمنطقة.', kind: 'text' },
      { key: 'map_url', label: 'رابط الموقع على الخريطة', hint: 'رابط خرائط Google لمقر الحملة.', kind: 'url', dir: 'ltr' },
      { key: 'meeting_point', label: 'مكان التجمع', hint: 'يُرسل كما هو في رسائل واتساب قبل الرحلة.', kind: 'textarea' },
      { key: 'whatsapp_channel', label: 'قناة واتساب', hint: 'رابط قناة الحملة الذي يُدعى إليه المعتمرون.', kind: 'url', dir: 'ltr' },
      { key: 'review_url', label: 'رابط التقييم', hint: 'رابط تقييم الحملة على خرائط Google، يُرسل بعد العودة.', kind: 'url', dir: 'ltr' },
    ],
  },
  payment: {
    title: 'الدفع والبنك',
    fields: [
      { key: 'fawran_cr', label: 'رقم فورًا', hint: 'الرقم الذي يحوّل إليه المعتمر عبر خدمة فورًا.', kind: 'number', dir: 'ltr', max: 20 },
      { key: 'bank_name', label: 'اسم البنك', hint: 'يظهر مع رقم الآيبان في تعليمات الدفع.', kind: 'text' },
      { key: 'iban', label: 'رقم الآيبان (IBAN)', hint: 'يبدأ بـ QA ويتكوّن من 29 خانة، وتُحذف المسافات تلقائيًا.', kind: 'iban', dir: 'ltr' },
    ],
  },
}

const ARABIC_DIGITS = /[٠-٩۰-۹]/g
const toAscii = (s: string) => s.replace(ARABIC_DIGITS, (d) => String((d.charCodeAt(0) & 0xf) % 10))

function normalisePhone(raw: string): string | null {
  const s = toAscii(raw).trim()
  const plus = s.startsWith('+') || s.startsWith('00')
  let digits = s.replace(/\D/g, '')
  if (!plus && digits.length === 8) digits = '974' + digits
  else if (s.startsWith('00')) digits = digits.slice(2)
  if (digits.length === 11 && digits.startsWith('974')) return `+974 ${digits.slice(3, 7)} ${digits.slice(7)}`
  // Saudi mobiles, written the way they are read there: +966 5X XXX XXXX.
  if (plus && digits.length === 12 && digits.startsWith('9665')) return `+966 ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`
  if (plus && digits.length >= 8 && digits.length <= 15 && !digits.startsWith('0')) return `+${digits}`
  return null
}

function validIban(s: string): boolean {
  if (!/^QA\d{2}[A-Z]{4}[A-Z0-9]{21}$/.test(s)) return false
  const moved = s.slice(4) + s.slice(0, 4)
  let rest = 0
  for (const ch of moved) {
    const n = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55)
    for (const d of n) rest = (rest * 10 + Number(d)) % 97
  }
  return rest === 1
}

function validDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

export function validateField(def: FieldDef, raw: string): { ok: true; value: string } | { ok: false; error: 'required' | 'invalid' | 'too_long' } {
  const value = String(raw ?? '').replace(/\r\n/g, '\n').trim()
  if (!value) return def.required ? { ok: false, error: 'required' } : { ok: true, value: '' }
  const max = def.max ?? (def.kind === 'textarea' ? 600 : 200)
  if (value.length > max) return { ok: false, error: 'too_long' }
  const bad = { ok: false, error: 'invalid' } as const
  switch (def.kind) {
    case 'phone': {
      const p = normalisePhone(value)
      return p ? { ok: true, value: p } : bad
    }
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) ? { ok: true, value: value.toLowerCase() } : bad
    case 'url': {
      try {
        const u = new URL(value)
        return u.protocol === 'https:' && u.hostname.includes('.') ? { ok: true, value } : bad
      } catch { return bad }
    }
    case 'date': {
      const d = toAscii(value)
      return validDate(d) ? { ok: true, value: d } : bad
    }
    case 'iban': {
      const i = toAscii(value).replace(/\s+/g, '').toUpperCase()
      return validIban(i) ? { ok: true, value: i } : bad
    }
    case 'number': {
      const n = toAscii(value).replace(/\s+/g, '')
      return /^\d+$/.test(n) ? { ok: true, value: n } : bad
    }
    case 'text':
      return /\n/.test(value) ? { ok: true, value: value.replace(/\s*\n\s*/g, ' ') } : { ok: true, value }
    default:
      return { ok: true, value }
  }
}

/**
 * Saves the fields of one section that were sent. Everything is checked before anything is written;
 * only keys whose value changed are written, in one batch with one audit row that names the keys, never the values.
 * An empty optional field removes its key.
 */
export async function saveSection(
  db: Db, section: SettingsSection, input: Record<string, string>, actor: { id: string; role: Role },
): Promise<{ ok: true; changed: string[] } | { ok: false; error: 'forbidden' } | { ok: false; error: 'invalid'; field: string; code: string }> {
  if (actor.role !== 'admin') return { ok: false, error: 'forbidden' }
  const def = Object.prototype.hasOwnProperty.call(SECTIONS, section) ? SECTIONS[section] : null
  if (!def) return { ok: false, error: 'invalid', field: 'section', code: 'invalid' }

  const next: Array<[string, string]> = []
  for (const field of def.fields) {
    if (!(field.key in input)) continue
    const result = validateField(field, input[field.key])
    if (!result.ok) return { ok: false, error: 'invalid', field: field.key, code: result.error }
    next.push([field.key, result.value])
  }
  if (!next.length) return { ok: true, changed: [] }

  const keys = next.map(([k]) => k)
  const rows = await db.all<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE key IN (${keys.map(() => '?').join(', ')})`, ...keys)
  const current = new Map(rows.map((r) => [r.key, r.value]))
  const statements: SqlStatement[] = []
  const changed: string[] = []
  for (const [key, value] of next) {
    const was = current.get(key)
    if (value === '') {
      if (was === undefined) continue
      statements.push({ sql: 'DELETE FROM settings WHERE key = ?', params: [key] })
    } else {
      if (was === value) continue
      statements.push({ sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', params: [key, value] })
    }
    changed.push(key)
  }
  if (!changed.length) return { ok: true, changed }
  statements.push({
    sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'settings.save', 'settings', ?, ?)`,
    params: [crypto.randomUUID(), actor.id, section, JSON.stringify({ changed })],
  })
  await db.batch(statements)
  return { ok: true, changed }
}

/** Who last changed a section, and when. The identity section counts logo, signature and stamp changes. */
export async function lastChange(db: Db, section: SettingsSection | 'identity'): Promise<{ name: string; at: string } | null> {
  const row = section === 'identity'
    ? await db.first<{ name: string | null; at: string }>(
      `SELECT s.name AS name, a.created_at AS at FROM audit_log a LEFT JOIN staff s ON s.id = a.staff_id
       WHERE a.entity = 'settings' AND a.action IN ('office.seal', 'office.seal_removed', 'brand.logo', 'brand.logo_removed')
       ORDER BY a.created_at DESC, a.rowid DESC LIMIT 1`)
    : await db.first<{ name: string | null; at: string }>(
      `SELECT s.name AS name, a.created_at AS at FROM audit_log a LEFT JOIN staff s ON s.id = a.staff_id
       WHERE a.entity = 'settings' AND a.action = 'settings.save' AND a.entity_id = ?
       ORDER BY a.created_at DESC, a.rowid DESC LIMIT 1`, section)
  return row ? { name: row.name ?? '', at: row.at } : null
}

/** Days left on the campaign's license when 60 or fewer (negative once it has passed); null otherwise or when unknown. */
export function licenseWarning(settings: Record<string, string>, now: Date): { daysLeft: number } | null {
  const until = settings.license_until
  if (!until || !validDate(until)) return null
  const daysLeft = Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${qatarDate(now)}T00:00:00Z`)) / 86_400_000)
  return daysLeft <= 60 ? { daysLeft } : null
}

// ---- Logo ----

export const MAX_LOGO_BYTES = 2 * 1024 * 1024
export const MIN_LOGO_PX = 512
const LOGO_KEY = 'logo_key'

/** Width and height from a PNG's header, or null when the bytes are not a PNG. */
export function pngSize(bytes: Uint8Array): { w: number; h: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.byteLength < 24 || !sig.every((b, i) => bytes[i] === b)) return null
  if (String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]) !== 'IHDR') return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const w = view.getUint32(16), h = view.getUint32(20)
  return w && h ? { w, h } : null
}

export async function saveLogo(db: Db, bucket: BucketLike, bytes: Uint8Array, staffId: string): Promise<{ ok: true } | { ok: false; error: 'bad_file' | 'too_large' | 'not_square' | 'too_small' }> {
  if (bytes.byteLength > MAX_LOGO_BYTES) return { ok: false, error: 'too_large' }
  const size = sniffType(bytes) === 'image/png' ? pngSize(bytes) : null
  if (!size) return { ok: false, error: 'bad_file' }
  if (size.w !== size.h) return { ok: false, error: 'not_square' }
  if (size.w < MIN_LOGO_PX) return { ok: false, error: 'too_small' }
  const previous = (await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', LOGO_KEY))?.value
  const key = `brand/logo-${crypto.randomUUID()}.png`
  await bucket.put(key, new Uint8Array(bytes).buffer as ArrayBuffer, { httpMetadata: { contentType: 'image/png' } })
  const statements: SqlStatement[] = [
    { sql: 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', params: [LOGO_KEY, key] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'brand.logo', 'settings', 'logo', ?)`, params: [crypto.randomUUID(), staffId, JSON.stringify({ w: size.w, h: size.h })] },
  ]
  // The old picture stays in storage, so restoring the database to before this change still finds it.
  if (previous && previous !== key) statements.push({ sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'file.retired', 'settings', 'logo', ?)`, params: [crypto.randomUUID(), staffId, JSON.stringify({ key: previous })] })
  await db.batch(statements)
  return { ok: true }
}

export async function removeLogo(db: Db, staffId: string): Promise<void> {
  const previous = (await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', LOGO_KEY))?.value
  if (!previous) return
  await db.batch([
    { sql: 'DELETE FROM settings WHERE key = ?', params: [LOGO_KEY] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'brand.logo_removed', 'settings', 'logo', '{}')`, params: [crypto.randomUUID(), staffId] },
    { sql: `INSERT INTO audit_log (id, staff_id, action, entity, entity_id, detail) VALUES (?, ?, 'file.retired', 'settings', 'logo', ?)`, params: [crypto.randomUUID(), staffId, JSON.stringify({ key: previous })] },
  ])
}

const logoId = (key: string | undefined) => key?.match(/logo-([\w-]+)\.png$/)?.[1] ?? null

export async function loadLogo(db: Db, bucket: BucketLike): Promise<{ body: ReadableStream; contentType: string; etag: string } | null> {
  const key = (await db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', LOGO_KEY))?.value
  const id = logoId(key)
  if (!key || !id) return null
  const file = await bucket.get(key)
  return file ? { body: file.body, contentType: file.httpMetadata?.contentType ?? 'image/png', etag: `"${id}"` } : null
}

/** The public address of the logo, versioned so a new logo is fetched at once; null when none is set. */
export function logoUrl(settings: Record<string, string | undefined>): string | null {
  const id = logoId(settings[LOGO_KEY])
  return id ? `/brand/logo?v=${id.slice(0, 8)}` : null
}
