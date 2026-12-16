import index from './data/pictures-index.json'
import type { Role } from './types'

/**
 * Generated pictures chosen for the guide (docs/guide/VISUAL-ASSET-MANIFEST.md). The bytes live in data/pictures.json and are
 * served by /api/guide/picture/[id] only: never under /public, where an unapproved picture could be opened by its address.
 */
/** A name for one thing in the picture, drawn by the app: never inside the picture itself. x and y are percentages. */
export interface Label { x: number; y: number; ar: string; en: string; ur: string }
export interface Picture { id: string; record: string; alt: string; altEn: string; altUr: string; width: number; height: number; bytes: number; sha: string; roles: Role[]; labels?: Label[] }
const of = (id: keyof typeof index) => ({ id, ...index[id] })
export const PICTURES: Picture[] = [
  { ...of('rq-001'), record: 'welcome.hello', roles: ['sharia', 'editor'], alt: 'معتمر بثياب الإحرام من الخلف ينظر إلى أفق هادئ عند الفجر', altEn: 'A pilgrim in Ihram clothing, seen from behind, looks at a calm horizon at dawn', altUr: 'احرام کی چادروں میں ایک معتمر پیچھے سے، صبح کے وقت پُرسکون افق کو دیکھ رہا ہے' },
  { ...of('rq-003'), record: 'prepare.nice', roles: ['editor'], labels: [
    { x: 17.6, y: 22.8, ar: 'ثياب الإحرام', en: 'Ihram cloths', ur: 'احرام کی چادریں' },
    { x: 17.5, y: 55, ar: 'نعلان مريحان', en: 'Comfortable sandals', ur: 'آرام دہ چپل' },
    { x: 18.5, y: 80, ar: 'حقيبة خصر', en: 'Waist bag', ur: 'کمر کا بیگ' },
    { x: 53, y: 86.5, ar: 'مظلة', en: 'Umbrella', ur: 'چھتری' },
    { x: 77.5, y: 15, ar: 'جواز السفر', en: 'Passport', ur: 'پاسپورٹ' },
    { x: 78.3, y: 31.3, ar: 'علبة الدواء', en: 'Pill box', ur: 'دوا کا ڈبہ' },
    { x: 75.8, y: 45.5, ar: 'شاحن متنقل وسلكه', en: 'Power bank and cable', ur: 'پاور بینک اور تار' },
    { x: 76.7, y: 60.3, ar: 'صابون بلا عطر', en: 'Unscented soap', ur: 'بغیر خوشبو کا صابن' },
    { x: 74, y: 79, ar: 'قارورة ماء', en: 'Water bottle', ur: 'پانی کی بوتل' },
    { x: 84.5, y: 83, ar: 'كيس للنعلين', en: 'Bag for your sandals', ur: 'چپلوں کی تھیلی' },
  ], alt: 'حقيبة مفتوحة وحولها ثياب الإحرام ونعلان وعلبة دواء وشاحن وقارورة ماء', altEn: 'An open suitcase with Ihram clothing, sandals, a pill box, a power bank and a water bottle around it', altUr: 'کھلا سوٹ کیس، اس کے گرد احرام کی چادریں، چپل، دوا کا ڈبہ، پاور بینک اور پانی کی بوتل' },
  { ...of('rq-005'), record: 'elder.chair', roles: ['sharia', 'editor'], alt: 'شاب يدفع كرسيًا متحركًا يجلس عليه رجل مسن في ممر واسع', altEn: 'A young man pushes an older man in a wheelchair along a wide walkway', altUr: 'ایک نوجوان کھلے راستے میں وہیل چیئر پر بیٹھے بزرگ کو لے جا رہا ہے' },
  { ...of('rq-007'), record: 'prepare.must', roles: ['editor'], alt: 'رجل يراجع جواز سفره بجوار حقيبة مفتوحة', altEn: 'A man checks his passport beside an open suitcase', altUr: 'ایک شخص کھلے سوٹ کیس کے پاس اپنا پاسپورٹ دیکھ رہا ہے' },
  { ...of('rq-008'), record: 'prepare.meds', roles: ['editor'], alt: 'علبة دواء أسبوعية وورقة وصفة وبطاقة تعريف بحبل', altEn: 'A weekly pill box, a prescription sheet and a name card on a cord', altUr: 'ہفتہ وار دوا کا ڈبہ، نسخے کا کاغذ اور ڈوری والا شناختی کارڈ' },
  { ...of('rq-009'), record: 'travel.ride', roles: ['editor'], alt: 'رجال ينتظرون دورهم عند حافلة حديثة في الصباح', altEn: 'Men wait their turn beside a modern coach in the morning', altUr: 'صبح کے وقت جدید بس کے پاس لوگ اپنی باری کا انتظار کر رہے ہیں' },
  { ...of('rq-011'), record: 'travel.bus', roles: ['editor'], alt: 'حقيبة يد فيها جواز ودواء وثياب إحرام وماء', altEn: 'A hand bag with a passport, medicine, Ihram cloths and water', altUr: 'ہاتھ کا بیگ جس میں پاسپورٹ، دوا، احرام کی چادریں اور پانی ہے' },
  { ...of('rq-040'), record: 'elder.pace', roles: ['editor'], alt: 'رجل مسن يجلس ويشرب الماء ومعه رفيقه', altEn: 'An older man sits and drinks water with his companion', altUr: 'ایک بزرگ بیٹھ کر پانی پی رہے ہیں اور ساتھی پاس ہے' },
  { ...of('rq-044'), record: 'safe.heat', roles: ['editor'], alt: 'مظلة وقارورة ماء ومنشفة وكيس أملاح', altEn: 'An umbrella, a water bottle, a towel and a sachet of salts', altUr: 'چھتری، پانی کی بوتل، تولیہ اور نمکیات کا پیکٹ' },
]
