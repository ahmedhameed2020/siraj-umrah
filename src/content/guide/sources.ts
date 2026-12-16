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
  { id: 'iw-raml', title: 'اضطباع الرجل دون المرأة، فتوى 67541', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/67541/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-say', title: 'الرمل بين العلمين الأخضرين للرجال، فتوى 113835', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/113835/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-sick', title: 'بدأ بالعمرة ولم يستطع إكمالها لمرض، فتوى 66187', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/66187/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-clothes', title: 'حكم استبدال المرأة ملابسها عند الإحرام، فتوى 368545', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/368545/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-colour', title: 'لا يلزم في إحرام الرجل والمرأة لون معين، فتوى 309868', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/309868/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-cut', title: 'مذاهب العلماء في التقصير، فتوى 451933', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/451933/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-cut-quarter', title: 'مقدار ما تقصه المرأة للتحلل، فتوى 70801', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/70801/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-voice', title: 'خفض الصوت من آداب الدعاء، فتوى 33236', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/33236/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-phone', title: 'قراءة الأدعية والأذكار من الهاتف، فتوى 304888', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/304888/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-women-tawaf', title: 'مزاحمة المرأة للرجال لاستلام الحجر، فتوى 196667', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/196667/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-women-behind', title: 'سنة النساء أن يكنّ وراء الرجال حين الطواف، فتوى 22371', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/22371/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-delay', title: 'أخذ دواء لتأخير نزول الحيض، فتوى 166749', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/166749/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-brown', title: 'من أخذت حبوبًا لقطع الدورة ورأت أثرًا، فتوى 124455', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/124455/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-old', title: 'حكم زيارة المساجد الأثرية، فتوى 65432', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/fatwa/65432/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-visit', title: 'زيارة المسجد النبوي: فضائل وآداب', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://islamweb.net/amp/ar/article/172463', check: read() },
  { id: 'iw-hajj-manners', title: 'آداب الحج', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/article/136115/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'iw-debts', title: 'حوار مع عضو اللجنة الشرعية ببعثة الحج القطرية', publisher: 'إسلام ويب، وزارة الأوقاف والشؤون الإسلامية بقطر', url: 'https://www.islamweb.net/ar/article/155079/', check: read('قُرئ من الجواب ما يخص المسألة') },
  { id: 'mygov-umrah', title: 'حجز تصريح عمرة', publisher: 'وزارة الحج والعمرة، المنصة الوطنية الموحدة', url: 'https://my.gov.sa/ar/services/24401', check: read('قُرئ ملخص الخدمة') },
  { id: 'haj-rawdah', title: 'إصدار تصريح الروضة الشريفة (مجاني)', publisher: 'وزارة الحج والعمرة السعودية', url: 'https://haj.gov.sa/en/E-Services/Permit-to-Visit-Al-Rawdah-Al-Sharifiyah-for-Men-Women', check: read('قُرئ ملخص الخدمة') },
  { id: 'moh-umrah-1447', title: 'الاشتراطات الصحية للقادمين للعمرة، 1447هـ (2026)', publisher: 'وزارة الصحة السعودية', url: 'https://www.moh.gov.sa/en/HealthAwareness/Pilgrims-Health/Documents/Health-Regulations-Umrah-EN.pdf', check: read('اشتراطات 1447هـ لا 1448هـ. صفحة صحة الحجاج على موقع الوزارة لا تذكر وثيقة 1448هـ حتى 16 ديسمبر 2026، فلا تُعد هذه مؤكدة للموسم الحالي. قطر ليست في قوائم شلل الأطفال أو الحمى الصفراء') },
  { id: 'spa-1448', title: 'تقويم موسم العمرة لعام 1448هـ', publisher: 'وزارة الحج والعمرة، وكالة الأنباء السعودية', url: 'https://www.spa.gov.sa/N2587497', check: read('خبر بتاريخ 17 مايو 2026، قُرئ من مقتطفه في البحث لأن الصفحة لا تُفتح كاملة آليًا: آخر إصدار للتأشيرات 1 شوال 1448هـ (9 مارس 2027)، وآخر مغادرة 30 شوال (7 أبريل 2027). وطابقته صحيفة عكاظ في اليوم نفسه نقلًا عن الوزارة، وفيها آخر دخول 15 شوال (23 مارس 2027): okaz.com.sa/local/na/2249038') },
  { id: 'moh-vaccine', title: 'مدة لقاح الحمى الشوكية قبل القدوم', publisher: 'وزارة الصحة السعودية', url: 'https://www.moh.gov.sa/Support/FAQ/FAQ-Hajj/Pages/faq06.aspx', check: read('قُرئ الجواب. لم نجد اشتراطات موسم 1448هـ نفسها') },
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
