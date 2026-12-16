import index from './data/pictures-index.json'
import type { Role } from './types'

/**
 * Generated pictures chosen for the guide (docs/guide/VISUAL-ASSET-MANIFEST.md). The bytes live in data/pictures.json and are
 * served by /api/guide/picture/[id] only: never under /public, where an unapproved picture could be opened by its address.
 */
export interface Picture { id: string; record: string; alt: string; altEn: string; altUr: string; width: number; height: number; bytes: number; sha: string; roles: Role[] }
const of = (id: keyof typeof index) => ({ id, ...index[id] })
export const PICTURES: Picture[] = [
  { ...of('rq-001'), record: 'welcome.hello', roles: ['sharia', 'editor'], alt: 'معتمر بثياب الإحرام من الخلف ينظر إلى أفق هادئ عند الفجر', altEn: 'A pilgrim in Ihram clothing, seen from behind, looks at a calm horizon at dawn', altUr: 'احرام کی چادروں میں ایک معتمر پیچھے سے، صبح کے وقت پُرسکون افق کو دیکھ رہا ہے' },
  { ...of('rq-003'), record: 'prepare.nice', roles: ['editor'], alt: 'حقيبة مفتوحة وحولها ثياب الإحرام ونعلان وعلبة دواء وشاحن وقارورة ماء', altEn: 'An open suitcase with Ihram clothing, sandals, a pill box, a power bank and a water bottle around it', altUr: 'کھلا سوٹ کیس، اس کے گرد احرام کی چادریں، چپل، دوا کا ڈبہ، پاور بینک اور پانی کی بوتل' },
  { ...of('rq-005'), record: 'elder.chair', roles: ['sharia', 'editor'], alt: 'شاب يدفع كرسيًا متحركًا يجلس عليه رجل مسن في ممر واسع', altEn: 'A young man pushes an older man in a wheelchair along a wide walkway', altUr: 'ایک نوجوان کھلے راستے میں وہیل چیئر پر بیٹھے بزرگ کو لے جا رہا ہے' },
]
