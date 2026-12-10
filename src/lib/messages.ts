import type { Db } from './db'
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/i18n/config'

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

/**
 * Built-in wording in other languages (ADR-011), filled by the translation agent. Placeholders stay the Arabic
 * tokens ({الاسم}…) in every language. A key missing here falls back to the Arabic wording.
 * DRAFT — machine translation, needs human review (Phase 3).
 */
export const DEFAULTS_BY_LANG: Partial<Record<Exclude<Locale, 'ar'>, Partial<Record<MessageKey, string>>>> = {
  en: {
    confirm: 'Assalamu alaikum {الاسم},\nYour booking on {الرحلة} with Siraj Al-Haramain has been registered.\nBooking number: {رقم_الحجز}\nTotal: QAR {المبلغ}\nWe ask Allah to accept it from you.',
    pay_reminder: 'Assalamu alaikum {الاسم},\nA reminder to pay the balance of your booking {رقم_الحجز}: QAR {المتبقي}.\nWays to pay: sirajumrah.com/pay\nAfter the transfer, please send a photo of the receipt here. JazakAllahu khayran.',
    docs_missing: 'Assalamu alaikum {الاسم},\nTo complete your booking {رقم_الحجز} we need photos of the documents: passport, residence card, and a personal photo with a white background for each person.\nYou can send them here directly.',
    doc_unclear: 'Assalamu alaikum {الاسم},\nOne of the document photos in your booking {رقم_الحجز} is not clear. Please take it again in good light with all the edges showing, and send it here.',
    visa_issued: 'Assalamu alaikum {الاسم},\nGood news: the Umrah visa for your booking {رقم_الحجز} has been issued. We will send you a copy, and the travel date is {تاريخ_السفر}, in sha Allah.',
    bus_info: 'Assalamu alaikum {الاسم},\nYour travel details for {الرحلة} with Siraj Al-Haramain:\nCoach: number {رقم_الحافلة}\nSeats: {المقاعد}\nDeparture: {تاريخ_السفر} at {موعد_التحرك}\nMeeting point: {مكان_التجمع}\nCoach supervisor: {المشرف} {جوال_المشرف}\nPlease arrive half an hour early and bring your original passports.',
    review: 'Assalamu alaikum {الاسم},\nPraise be to Allah for your safe return, and may Allah accept it from you.\nTell us what you thought of your trip with Siraj Al-Haramain; your opinion matters to us and helps us serve you better:\n{رابط_التقييم}\nTo follow the dates of our upcoming trips: {قناة_واتساب}',
    gathering: 'Assalamu alaikum {الاسم},\nTravel date for {الرحلة}: {تاريخ_السفر}.\nMeeting point: {مكان_التجمع}\nPlease arrive half an hour early and bring your original passport. For questions: {رقم_المكتب}',
  },
  ur: {
    confirm: 'السلام علیکم {الاسم}،\nسراج الحرمین کمپین کے ساتھ {الرحلة} میں آپ کی بکنگ درج ہو گئی ہے۔\nبکنگ نمبر: {رقم_الحجز}\nکل رقم: {المبلغ} ریال\nاللہ آپ سے قبول فرمائے۔',
    pay_reminder: 'السلام علیکم {الاسم}،\nیاد دہانی: اپنی بکنگ نمبر {رقم_الحجز} کی باقی رقم ادا کریں: {المتبقي} ریال۔\nادائیگی کے طریقے: sirajumrah.com/pay\nٹرانسفر کے بعد رسید کی تصویر یہاں بھیج دیں۔ جزاکم اللہ خیراً۔',
    docs_missing: 'السلام علیکم {الاسم}،\nآپ کی بکنگ نمبر {رقم_الحجز} مکمل کرنے کے لیے ہمیں دستاویزات کی تصاویر چاہییں: ہر فرد کا پاسپورٹ، اقامہ، اور سفید پس منظر والی ذاتی تصویر۔\nآپ انہیں براہِ راست یہاں بھیج سکتے ہیں۔',
    doc_unclear: 'السلام علیکم {الاسم}،\nآپ کی بکنگ نمبر {رقم_الحجز} میں ایک دستاویز کی تصویر واضح نہیں ہے۔ براہِ کرم اچھی روشنی میں دوبارہ تصویر لیں کہ سب کنارے نظر آئیں، اور یہاں بھیج دیں۔',
    visa_issued: 'السلام علیکم {الاسم}،\nخوشخبری: آپ کی بکنگ نمبر {رقم_الحجز} کا عمرہ ویزا جاری ہو گیا ہے۔ ہم اس کی کاپی آپ کو بھیج دیں گے، اور ان شاء اللہ سفر کی تاریخ {تاريخ_السفر} ہے۔',
    bus_info: 'السلام علیکم {الاسم}،\nسراج الحرمین کمپین کے ساتھ {الرحلة} کے سفر کی تفصیلات:\nبس: نمبر {رقم_الحافلة}\nسیٹیں: {المقاعد}\nروانگی: {تاريخ_السفر}، وقت {موعد_التحرك}\nجمع ہونے کی جگہ: {مكان_التجمع}\nبس کے نگران: {المشرف} {جوال_المشرف}\nبراہِ کرم وقت سے آدھا گھنٹہ پہلے اصل پاسپورٹ کے ساتھ پہنچیں۔',
    review: 'السلام علیکم {الاسم}،\nالحمدللہ آپ بخیریت واپس آ گئے، اللہ آپ سے قبول فرمائے۔\nسراج الحرمین کمپین کے ساتھ اپنے سفر کے بارے میں اپنی رائے دیں، آپ کی رائے ہمارے لیے اہم ہے اور ہمیں بہتر خدمت میں مدد دیتی ہے:\n{رابط_التقييم}\nہمارے آئندہ سفروں کی تاریخوں کے لیے: {قناة_واتساب}',
    gathering: 'السلام علیکم {الاسم}،\n{الرحلة} کے سفر کی تاریخ: {تاريخ_السفر}۔\nجمع ہونے کی جگہ: {مكان_التجمع}\nبراہِ کرم وقت سے آدھا گھنٹہ پہلے اصل پاسپورٹ کے ساتھ پہنچیں۔ معلومات کے لیے: {رقم_المكتب}',
  },
}

/** The built-in wording of a message in a language, falling back to Arabic. */
export function defaultBody(key: MessageKey, lang: Locale = DEFAULT_LOCALE): string {
  return (lang !== 'ar' ? DEFAULTS_BY_LANG[lang]?.[key] : undefined) ?? DEFAULTS[key]
}

const MAX_LENGTH = 1200
const isKey = (key: string): key is MessageKey => (MESSAGE_KEYS as string[]).includes(key)

export function renderTemplate(body: string, values: Record<string, string>): string {
  return body.replace(/\{([^{}]+)\}/g, (whole, name: string) => (name in values ? values[name] : whole))
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
}

export interface Template {
  key: MessageKey; name: string; body: string
  /** The campaign changed this message in this language. */
  custom: boolean
  /** The language the wording is in: the one asked for, or Arabic when that language has no wording yet. */
  lang: Locale
}

/**
 * Every message in its current wording for one language (default Arabic), looked up by (key, lang):
 * the campaign's own wording in that language → the built-in wording in that language →
 * the campaign's Arabic wording → the built-in Arabic.
 */
export async function getTemplates(db: Db, lang: Locale = DEFAULT_LOCALE): Promise<Template[]> {
  const rows = await db.all<{ key: string; lang: string; body: string }>('SELECT key, lang, body FROM message_templates WHERE lang IN (?, ?)', lang, DEFAULT_LOCALE)
  const saved = (l: Locale, key: MessageKey) => rows.find((r) => r.key === key && r.lang === l)?.body
  return MESSAGE_KEYS.map((key) => {
    const own = saved(lang, key)
    if (own !== undefined) return { key, name: MESSAGE_NAMES[key], body: own, custom: true, lang }
    const builtIn = lang !== 'ar' ? DEFAULTS_BY_LANG[lang]?.[key] : undefined
    if (builtIn !== undefined) return { key, name: MESSAGE_NAMES[key], body: builtIn, custom: false, lang }
    const arabic = saved(DEFAULT_LOCALE, key)
    return { key, name: MESSAGE_NAMES[key], body: arabic ?? DEFAULTS[key], custom: lang === DEFAULT_LOCALE && arabic !== undefined, lang: DEFAULT_LOCALE }
  })
}

/** One message's wording in a language (same fallbacks as getTemplates). */
export async function getTemplate(db: Db, key: MessageKey, lang: Locale = DEFAULT_LOCALE): Promise<Template> {
  return (await getTemplates(db, lang)).find((t) => t.key === key)!
}

export async function saveTemplate(db: Db, key: MessageKey, body: string, staffId: string, lang: Locale = DEFAULT_LOCALE): Promise<{ ok: true } | { ok: false; error: 'invalid' }> {
  const text = (body ?? '').replace(/\r\n/g, '\n').trim()
  if (!isKey(key) || !isLocale(lang) || !text || text.length > MAX_LENGTH) return { ok: false, error: 'invalid' }
  await db.run(
    `INSERT INTO message_templates (key, lang, body, updated_by) VALUES (?, ?, ?, ?)
     ON CONFLICT (key, lang) DO UPDATE SET body = excluded.body, updated_by = excluded.updated_by, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`,
    key, lang, text, staffId)
  return { ok: true }
}

export async function resetTemplate(db: Db, key: MessageKey, lang: Locale = DEFAULT_LOCALE): Promise<{ ok: true } | { ok: false; error: 'invalid' }> {
  if (!isKey(key) || !isLocale(lang)) return { ok: false, error: 'invalid' }
  await db.run('DELETE FROM message_templates WHERE key = ? AND lang = ?', key, lang)
  return { ok: true }
}
