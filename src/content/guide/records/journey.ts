import type { GuideRecord } from '../types'
const both: GuideRecord['editions'] = ['full', 'brief']
const full: GuideRecord['editions'] = ['full']

/** Chapters 1–3 and 17: before the trip, the day of travel, and going home. */
export const JOURNEY: GuideRecord[] = [
  { id: 'welcome.hello', chapter: 1, kind: 'lesson', nature: 'practical', title: 'أهلًا بك يا ضيف الرحمن', editions: full,
    body: ['هذا الدليل معك في كل خطوة إلى بيت الله الحرام.', 'اقرأه على مهل قبل السفر. وفي الحرم افتح «أنا الآن في المناسك»، فترى خطوتك وحدها.'], sources: [] },
  { id: 'welcome.what', chapter: 1, kind: 'lesson', nature: 'religious', title: 'ما العمرة؟', editions: both,
    body: ['هي زيارة بيت الله الحرام بإحرام، ثم طواف، ثم سعي، ثم حلق أو تقصير.', 'أركانها ثلاثة: الإحرام، والطواف، والسعي.', 'واجباتها اثنان: الإحرام من الميقات، والحلق أو التقصير.'], quran: ['atimmu'],
    difference: 'السعي واجب عند الحنفية لا ركن. والحلق أو التقصير ركن عند الشافعية.', review: 'إحرام، طواف، سعي، حلق أو تقصير.', sources: [{ id: 'sifat', at: 'ص 12–13' }, { id: 'ifta-arkan' }, { id: 'q:atimmu' }] },
  { id: 'welcome.virtue', chapter: 1, kind: 'lesson', nature: 'religious', title: 'فضل العمرة', editions: full, body: ['من فضلها ما أخبر به النبي ﷺ:'], hadith: ['umrah-virtue'], sources: [{ id: 'h:umrah-virtue' }] },
  { id: 'welcome.rights', chapter: 1, kind: 'lesson', nature: 'religious', title: 'قبل أن تسافر: قلبك وحقوق الناس', editions: full,
    body: ['اقصد بعمرتك وجه الله.', 'تُب إلى الله، ورُدّ ما عليك من حقوق وديون، أو استأذن أصحابها.', 'اكتب وصيتك، وأوصِ أهلك بخير.'], sources: [{ id: 'iw-hajj-manners' }, { id: 'iw-debts' }] },

  { id: 'prepare.must', chapter: 2, kind: 'lesson', nature: 'official', officialSeen: '2026-12-16', title: 'لا تسافر من دونها', editions: full,
    body: ['جواز سفر سارٍ.', 'تأشيرة تسمح بالعمرة لمن يحتاجها.', 'تصريح العمرة من تطبيق نسك.', 'البطاقة القطرية للمقيم.', 'لقاح الحمى الشوكية الرباعي: كان شرطًا في موسم 1447هـ، قبل الوصول بعشرة أيام على الأقل.', 'في موسم 1448هـ آخر إصدار لتأشيرات العمرة 9 مارس 2027، وآخر مغادرة للمعتمرين 7 أبريل 2027.'],
    notice: 'لم نجد اشتراطات صحية رسمية منشورة لموسم 1448هـ، فلا تعتمد على شرط الموسم الماضي وحده. اسأل المكتب أو مركزك الصحي قبل سفرك بأسبوعين على الأقل. آخر تحقق: 16 ديسمبر 2026.',
    sources: [{ id: 'mygov-umrah' }, { id: 'moh-umrah-1447' }, { id: 'moh-vaccine' }, { id: 'spa-1448' }] },
  { id: 'prepare.nice', chapter: 2, kind: 'lesson', nature: 'practical', title: 'تريحك في الطريق', editions: full,
    body: ['ثياب الإحرام وطقم احتياطي.', 'نعلان جرّبتهما قبل السفر.', 'شاحن متنقل.', 'صابون ومناديل بلا عطر.', 'غطاء خفيف للحافلة ليلًا.', 'حقيبة صغيرة للحرم.'], sources: [] },
  { id: 'prepare.meds', chapter: 2, kind: 'lesson', nature: 'practical', title: 'الدواء وكبار السن والأطفال', editions: full,
    body: ['احمل دواءك في حقيبة اليد بما يزيد عن أيام الرحلة، ومعه الوصفة.', 'اسأل طبيبك قبل السفر إن كان لديك مرض مزمن.', 'ضع في جيب كل طفل وكبير سن بطاقة فيها اسمه ورقم المشرف واسم الفندق.'], sources: [] },

  { id: 'travel.leave', chapter: 3, kind: 'lesson', nature: 'religious', ruling: 'sunnah', title: 'حين تخرج من بيتك', editions: full, body: ['قل:'], hadith: ['leave-home'], sources: [{ id: 'h:leave-home' }] },
  { id: 'travel.ride', chapter: 3, kind: 'lesson', nature: 'religious', ruling: 'sunnah', title: 'حين تتحرك الحافلة', editions: full, body: ['كبّر ثلاثًا، ثم قل دعاء السفر:'], hadith: ['travel'], sources: [{ id: 'h:travel' }] },
  { id: 'travel.bus', chapter: 3, kind: 'lesson', nature: 'practical', title: 'يوم الحافلة', editions: full,
    body: ['احضر إلى نقطة التجمع قبل الموعد بنصف ساعة، ومعك الجواز الأصلي.', 'أبقِ الجواز والدواء وثياب الإحرام معك لا في مخزن الحافلة.', 'تحرّك في كل وقفة، واشرب الماء.', 'احفظ رقم حافلتك وصوّرها.'], sources: [] },
  { id: 'travel.air', chapter: 3, kind: 'lesson', nature: 'practical', route: 'air', title: 'إن سافرت بالطائرة', editions: full,
    body: ['ضع ثياب الإحرام في حقيبة اليد.', 'اسأل الطاقم متى تحاذي الطائرة الميقات.', 'تفاصيل الإحرام في الطائرة في فصل «الإحرام والميقات».'], sources: [] },

  { id: 'home.ready', chapter: 17, kind: 'lesson', nature: 'practical', title: 'قبل أن تغادر', editions: full, body: ['راجع الجواز والبطاقة والجوال والدواء.', 'تفقد الغرفة والخزانة وتحت السرير.', 'تأكد من موعد الحافلة ونقطة التجمع.'], sources: [] },
  { id: 'home.return-dua', chapter: 17, kind: 'lesson', nature: 'religious', ruling: 'sunnah', title: 'دعاء العودة', editions: full, body: ['قل دعاء السفر، وزد عليه:'], hadith: ['return'], sources: [{ id: 'h:return' }] },
  { id: 'home.keep', chapter: 17, kind: 'lesson', nature: 'practical', title: 'ماذا تحمل معك؟', editions: full, body: ['اختر عملًا واحدًا بدأته هناك، وداوم عليه ولو كان قليلًا.', 'اكتب في ملاحظاتك ما تحب أن تتذكره من هذه الرحلة.', 'نراكم على خير. حملة سراج الحرمين.'], sources: [] },
]
