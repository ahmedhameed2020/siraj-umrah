import type { DuaType, GuideRecord } from '../types'
type D = { id: string; key: string; from: 'h' | 'q'; cat: string; type: DuaType; title: string; when: string; repeat?: string; brief?: true }
/** Chapter 10. The words come from data/texts.json by key; a record only says when they are said. */
const LIST: D[] = [
  { id: 'leave-home', key: 'leave-home', from: 'h', cat: 'الخروج والسفر', type: 'narrated', title: 'الخروج من المنزل', when: 'عند الخروج من البيت' },
  { id: 'travel', key: 'travel', from: 'h', cat: 'الخروج والسفر', type: 'narrated', title: 'دعاء السفر', when: 'بعد ركوب الحافلة والتكبير ثلاثًا' },
  { id: 'return', key: 'return', from: 'h', cat: 'الخروج والسفر', type: 'narrated', title: 'العودة من السفر', when: 'يُزاد على دعاء السفر عند الرجوع' },
  { id: 'talbiyah', key: 'talbiyah', from: 'h', cat: 'الإحرام والتلبية', type: 'narrated', title: 'التلبية', when: 'من الإحرام إلى بدء الطواف', brief: true },
  { id: 'enter', key: 'enter', from: 'h', cat: 'المسجد', type: 'narrated', title: 'دخول المسجد', when: 'عند الدخول', brief: true },
  { id: 'exit', key: 'exit', from: 'h', cat: 'المسجد', type: 'narrated', title: 'الخروج من المسجد', when: 'عند الخروج', brief: true },
  { id: 'corners', key: 'rabbana', from: 'q', cat: 'الطواف', type: 'narrated', title: 'بين الركنين', when: 'بين الركن اليماني والحجر الأسود في كل شوط', brief: true },
  { id: 'safa-start', key: 'safa-start', from: 'h', cat: 'السعي', type: 'narrated', title: 'عند الاقتراب من الصفا', when: 'قبل الشوط الأول، بعد قراءة أول الآية', brief: true },
  { id: 'safa', key: 'safa', from: 'h', cat: 'السعي', type: 'narrated', title: 'على الصفا والمروة', when: 'مستقبلًا القبلة', repeat: 'ثلاث مرات، ويدعو بين ذلك', brief: true },
  { id: 'taqabbal', key: 'taqabbal', from: 'q', cat: 'من القرآن', type: 'quran', title: 'القبول', when: 'في أي وقت' },
  { id: 'la-tuzigh', key: 'la-tuzigh', from: 'q', cat: 'من القرآن', type: 'quran', title: 'الثبات', when: 'في أي وقت' },
  { id: 'zidni', key: 'zidni', from: 'q', cat: 'من القرآن', type: 'quran', title: 'العلم', when: 'في أي وقت' },
  { id: 'morning', key: 'morning', from: 'h', cat: 'الصباح والمساء', type: 'narrated', title: 'في الصباح', when: 'عند الصباح' },
  { id: 'evening', key: 'evening', from: 'h', cat: 'الصباح والمساء', type: 'narrated', title: 'في المساء', when: 'عند المساء' },
  { id: 'bismillah-harm', key: 'bismillah-harm', from: 'h', cat: 'الصباح والمساء', type: 'narrated', title: 'الحفظ', when: 'في الصباح والمساء', repeat: 'ثلاث مرات' },
  { id: 'sayyid-istighfar', key: 'sayyid-istighfar', from: 'h', cat: 'المغفرة', type: 'narrated', title: 'سيد الاستغفار', when: 'في الصباح والمساء' },
  { id: 'zalamna', key: 'zalamna', from: 'q', cat: 'المغفرة', type: 'quran', title: 'التوبة', when: 'في أي وقت' },
  { id: 'mercy-parents', key: 'mercy-parents', from: 'q', cat: 'الوالدان والأبناء', type: 'quran', title: 'للوالدين', when: 'في أي وقت' },
  { id: 'forgive-parents', key: 'forgive-parents', from: 'q', cat: 'الوالدان والأبناء', type: 'quran', title: 'المغفرة للوالدين', when: 'في أي وقت' },
  { id: 'qurrat', key: 'qurrat', from: 'q', cat: 'الوالدان والأبناء', type: 'quran', title: 'للأهل والأبناء', when: 'في أي وقت' },
  { id: 'prayer-keeper', key: 'prayer-keeper', from: 'q', cat: 'الوالدان والأبناء', type: 'quran', title: 'إقامة الصلاة', when: 'في أي وقت' },
  { id: 'afini', key: 'afini', from: 'h', cat: 'الصحة والعافية', type: 'narrated', title: 'العافية', when: 'في الصباح والمساء', repeat: 'ثلاث مرات' },
  { id: 'pain', key: 'pain', from: 'h', cat: 'الصحة والعافية', type: 'narrated', title: 'عند الألم', when: 'ضع يدك على موضع الألم وقل «باسم الله» ثلاثًا، ثم:', repeat: 'سبع مرات' },
  { id: 'halal', key: 'halal', from: 'h', cat: 'الرزق والهداية', type: 'general', title: 'الرزق الحلال', when: 'في أي وقت' },
  { id: 'khayr', key: 'khayr', from: 'q', cat: 'الرزق والهداية', type: 'quran', title: 'طلب الخير', when: 'في أي وقت' },
  { id: 'huda', key: 'huda', from: 'h', cat: 'الرزق والهداية', type: 'general', title: 'الهدى والعفاف', when: 'في أي وقت' },
  { id: 'forgive-guide', key: 'forgive-guide', from: 'h', cat: 'دعاء عام', type: 'general', title: 'جامع الخير', when: 'في أي وقت' },
]
export const DUAS: GuideRecord[] = LIST.map((d) => ({
  id: `dua.${d.id}`, chapter: 10, kind: 'dua', nature: 'religious', title: d.title, body: [], [d.from === 'h' ? 'hadith' : 'quran']: [d.key],
  sources: [{ id: `${d.from}:${d.key}` }, ...(d.id === 'corners' ? [{ id: 'h:between-corners' }] : []), ...(d.id === 'safa' ? [{ id: 'h:safa-times' }] : [])],
  dua: { type: d.type, category: d.cat, when: d.when, ...(d.repeat ? { repeat: d.repeat } : {}) }, editions: d.brief ? ['full', 'brief'] : ['full'],
}))
