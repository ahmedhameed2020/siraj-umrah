import texts from './data/texts.json'
import type { Source } from './types'

const READ = '2026-12-16'
const read = (note?: string) => ({ method: 'read' as const, on: READ, ...(note ? { note } : {}) })

/** Sources named by hand. Narrations and ayat (`h:key`, `q:key`) come from data/texts.json. */
const NAMED: Source[] = [
  { id: 'sifat', title: 'صفة العمرة، ط1، 1446هـ', publisher: 'رئاسة الشؤون الدينية بالمسجد الحرام والمسجد النبوي', url: 'https://risala.prh.gov.sa/storage/contents/780/ar_sifat_alomrah_harmain.pdf', check: read('قُرئ بملخص صفحاته؛ تُطابَق الألفاظ على الكتيب نفسه عند المراجعة') },
  { id: 'ifta-arkan', title: 'أركان العمرة وواجباتها، فتوى 8209', publisher: 'دار الإفتاء المصرية', url: 'https://www.dar-alifta.org/ar/fatwa/details/20047/', check: read() },
  { id: 'ifta-shakk', title: 'الشك في عدد الأشواط، فتوى 7889', publisher: 'دار الإفتاء المصرية', url: 'https://www.dar-alifta.org/ar/fatwa/details/20649/', check: read() },
  { id: 'ifta-say-rest', title: 'تفريق أشواط السعي، فتوى 7796', publisher: 'دار الإفتاء المصرية', url: 'https://www.dar-alifta.org/ar/fatwa/details/19279/', check: read() },
  { id: 'ifta-chair', title: 'الطواف على الكرسي المتحرك، فتوى 8319', publisher: 'دار الإفتاء المصرية', url: 'https://www.dar-alifta.org/ar/fatwa/details/20674/', check: read('قُرئت خلاصة الفتوى') },
  { id: 'ifta-miqat', title: 'تجاوز الميقات بدون إحرام، فتوى 8967', publisher: 'دار الإفتاء المصرية', url: 'https://www.dar-alifta.org/ar/fatwa/details/23958', check: read() },
  { id: 'ifta-soap', title: 'الصابون والمعقمات أثناء الإحرام، فتوى 7737', publisher: 'دار الإفتاء المصرية', url: 'https://www.dar-alifta.org/ar/fatwa/details/19962', check: read() },
  { id: 'ifta-menses', title: 'طواف العمرة للحائض، فتوى 2354', publisher: 'دار الإفتاء المصرية', url: 'https://dar-alifta.org/ar/fatwa/details/12784', check: read() },
  { id: 'ifta-salah', title: 'قطع الطواف للصلاة المكتوبة', publisher: 'دار الإفتاء المصرية', url: 'https://www.dar-alifta.org/ar/fatwa/details/13879/', check: read('قُرئت خلاصة الفتوى') },
  { id: 'baz-cut', title: 'من قطع طوافه لحدث أو لحاجة', publisher: 'موقع الشيخ ابن باز', url: 'https://binbaz.org.sa/fatwas/15702/', check: read() },
  { id: 'baz-yamani', title: 'حكم استلام الركن اليماني', publisher: 'موقع الشيخ ابن باز', url: 'https://binbaz.org.sa/fatwas/15707/', check: read() },
  { id: 'baz-dua', title: 'الدعاء في الطواف', publisher: 'موقع الشيخ ابن باز', url: 'https://binbaz.org.sa/fatwas/15716/', check: read() },
  { id: 'baz-menses', title: 'من حاضت قبل الطواف للعمرة', publisher: 'موقع الشيخ ابن باز', url: 'https://binbaz.org.sa/fatwas/13568/', check: read() },
  { id: 'qa-first-sight', title: 'دعاء رؤية الكعبة', publisher: 'الإسلام سؤال وجواب', url: 'https://islamqa.info/ar/answers/109252', check: read() },
  { id: 'qna-miqat', title: 'خمسة مواقيت حول مكة المكرمة', publisher: 'وكالة الأنباء القطرية', url: 'https://qna.org.qa/ar-QA/News-Area/Special-News/2023-6/21/0036-خمسة-مواقيت-حول-مكة-المكرمة-على-الحاج-والمعتمر-الإحرام-منها-وعدم-تجاوزها--تقرير', check: read('قُرئ ملخصه') },
  { id: 'mewa', title: 'جهات اتصال الطوارئ: الإسعاف 997، الشرطة 999، الدفاع المدني 998', publisher: 'وزارة البيئة والمياه والزراعة السعودية', url: 'https://www.mewa.gov.sa/ar/Ministry/AboutMinistry/ContactUs/Pages/ContactUs.aspx', check: read('صفحة حكومية؛ لا تذكر 911') },
  { id: 'spa-911-madinah', title: 'مركز العمليات الأمنية الموحدة (911) بمنطقة المدينة المنورة', publisher: 'وكالة الأنباء السعودية', url: 'https://www.spa.gov.sa/N2652377', check: { method: 'read', on: '2026-12-16', note: 'خبر بتاريخ 12 أغسطس 2026' } },
  { id: 'spa-911-makkah', title: 'مركز العمليات الأمنية الموحدة (911) بمنطقة مكة المكرمة', publisher: 'وكالة الأنباء السعودية', url: 'https://www.spa.gov.sa/N2332656', check: { method: 'read', on: '2026-12-16', note: 'خبر بتاريخ 2 يونيو 2025' } },
  { id: 'mygov-numbers', title: 'أرقام الطوارئ', publisher: 'المنصة الوطنية الموحدة my.gov.sa', url: 'https://my.gov.sa/ar/emergency-contact', check: { method: 'owner', on: '2026-12-16', note: 'تحقق منها صاحب المشروع واعتمد أرقامها السبعة. لم تُفتح آليًا من بيئة التطوير' } },
  { id: 'needed', title: 'مصدر مطلوب', publisher: 'يحدده المراجع', url: '', check: null },
  // Not checked yet: a record resting on one of these stays a draft.
  { id: 'nusuk', title: 'تطبيق نسك: تصريح العمرة والروضة', publisher: 'وزارة الحج والعمرة', url: 'https://www.nusuk.sa', check: null },
  { id: 'moh', title: 'الدليل الإرشادي لعمرة صحية', publisher: 'وزارة الصحة السعودية', url: 'https://www.moh.gov.sa/awarenessplateform/VariousTopics/Documents/HealthyOmrah.pdf', check: null },
]

type Narration = { bookName: string; number: string; url: string; grades: string[] }
const TEXT_SOURCES: Source[] = [
  ...Object.entries(texts.hadith as Record<string, Narration>).map(([k, h]): Source => ({
    id: `h:${k}`, title: `${h.bookName} ${h.number}`, publisher: 'نص عربي بترقيم sunnah.com', url: h.url,
    check: { method: 'cut', on: READ, note: h.grades.length ? h.grades.join('، ') : undefined },
  })),
  ...Object.entries(texts.quran).map(([k, q]): Source => ({
    id: `q:${k}`, title: `${q.surahName}: ${q.ayah}`, publisher: 'نص تنزيل بالرسم العثماني', url: q.url, check: { method: 'cut', on: READ },
  })),
]
export const SOURCES: Record<string, Source> = Object.fromEntries([...NAMED, ...TEXT_SOURCES].map((s) => [s.id, s]))
