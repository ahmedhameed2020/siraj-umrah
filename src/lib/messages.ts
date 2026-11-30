import type { Db } from './db'

export type MessageKey = 'confirm' | 'pay_reminder' | 'doc_unclear' | 'docs_missing' | 'visa_issued' | 'gathering' | 'bus_info' | 'review'
export const MESSAGE_KEYS: MessageKey[] = ['confirm', 'pay_reminder', 'docs_missing', 'doc_unclear', 'visa_issued', 'gathering', 'bus_info', 'review']

export const MESSAGE_NAMES: Record<MessageKey, string> = {
  confirm: 'تأكيد الحجز', pay_reminder: 'تذكير بالدفع', docs_missing: 'طلب المستندات', doc_unclear: 'مستند غير واضح',
  visa_issued: 'صدرت التأشيرة', gathering: 'موعد ومكان التجمع', bus_info: 'بيانات الحافلة للركاب', review: 'طلب تقييم بعد الرحلة',
}

/** Words a message may contain; each is replaced with the booking's own value when the message is opened. */
export const PLACEHOLDERS = ['الاسم', 'رقم_الحجز', 'الرحلة', 'تاريخ_السفر', 'المبلغ', 'المدفوع', 'المتبقي', 'مكان_التجمع', 'رقم_المكتب', 'رقم_الحافلة', 'المقاعد', 'موعد_التحرك', 'المشرف', 'جوال_المشرف', 'رابط_التقييم', 'قناة_واتساب'] as const

const DEFAULTS: Record<MessageKey, string> = {
  confirm: 'السلام عليكم {الاسم}،\nتم تسجيل حجزكم في {الرحلة} مع حملة سراج الحرمين.\nرقم الحجز: {رقم_الحجز}\nالإجمالي: {المبلغ} ريال\nنسأل الله لكم القبول.',
  pay_reminder: 'السلام عليكم {الاسم}،\nنذكّركم بسداد المتبقي من حجزكم رقم {رقم_الحجز}: {المتبقي} ريال.\nطرق الدفع: sirajumrah.com/pay\nوبعد التحويل أرسلوا صورة الإيصال هنا. جزاكم الله خيرًا.',
  docs_missing: 'السلام عليكم {الاسم}،\nلإكمال حجزكم رقم {رقم_الحجز} نحتاج صور المستندات: الجواز، الإقامة، وصورة شخصية بخلفية بيضاء لكل فرد.\nيمكنكم إرسالها هنا مباشرة.',
  doc_unclear: 'السلام عليكم {الاسم}،\nإحدى صور المستندات في حجزكم رقم {رقم_الحجز} غير واضحة. نرجو إعادة تصويرها بإضاءة جيدة وإظهار كل الأطراف، وإرسالها هنا.',
  visa_issued: 'السلام عليكم {الاسم}،\nبشرى: صدرت تأشيرة العمرة لحجزكم رقم {رقم_الحجز}. سنرسل لكم نسختها، وموعد السفر {تاريخ_السفر} بإذن الله.',
  bus_info: 'السلام عليكم {الاسم}،\nتفاصيل سفركم في {الرحلة} مع حملة سراج الحرمين:\nالحافلة: رقم {رقم_الحافلة}\nالمقاعد: {المقاعد}\nالتحرك: {تاريخ_السفر}، الساعة {موعد_التحرك}\nمكان التجمع: {مكان_التجمع}\nمشرف الحافلة: {المشرف} {جوال_المشرف}\nنرجو الحضور قبل الموعد بنصف ساعة ومعكم الجوازات الأصلية.',
  review: 'السلام عليكم {الاسم}،\nحمدًا لله على سلامتكم، وتقبّل الله منكم.\nشاركونا رأيكم في رحلتكم مع حملة سراج الحرمين، فرأيكم يهمنا ويساعدنا نخدمكم أحسن:\n{رابط_التقييم}\nولمتابعة مواعيد رحلاتنا القادمة: {قناة_واتساب}',
  gathering: 'السلام عليكم {الاسم}،\nموعد سفر {الرحلة}: {تاريخ_السفر}.\nمكان التجمع: {مكان_التجمع}\nنرجو الحضور قبل الموعد بنصف ساعة ومعكم الجواز الأصلي. للاستفسار: {رقم_المكتب}',
}

const MAX_LENGTH = 1200
const isKey = (key: string): key is MessageKey => (MESSAGE_KEYS as string[]).includes(key)

export function renderTemplate(body: string, values: Record<string, string>): string {
  return body.replace(/\{([^{}]+)\}/g, (whole, name: string) => (name in values ? values[name] : whole))
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
}

export interface Template { key: MessageKey; name: string; body: string; custom: boolean }

/** Every message in its current wording: the campaign's own where it changed one, the built-in otherwise. */
export async function getTemplates(db: Db): Promise<Template[]> {
  const saved = new Map((await db.all<{ key: string; body: string }>('SELECT key, body FROM message_templates')).map((r) => [r.key, r.body]))
  return MESSAGE_KEYS.map((key) => ({ key, name: MESSAGE_NAMES[key], body: saved.get(key) ?? DEFAULTS[key], custom: saved.has(key) }))
}

export async function saveTemplate(db: Db, key: MessageKey, body: string, staffId: string): Promise<{ ok: true } | { ok: false; error: 'invalid' }> {
  const text = (body ?? '').replace(/\r\n/g, '\n').trim()
  if (!isKey(key) || !text || text.length > MAX_LENGTH) return { ok: false, error: 'invalid' }
  await db.run(
    `INSERT INTO message_templates (key, body, updated_by) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET body = excluded.body, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    key, text, staffId)
  return { ok: true }
}

export async function resetTemplate(db: Db, key: MessageKey): Promise<{ ok: true } | { ok: false; error: 'invalid' }> {
  if (!isKey(key)) return { ok: false, error: 'invalid' }
  await db.run('DELETE FROM message_templates WHERE key = ?', key)
  return { ok: true }
}
