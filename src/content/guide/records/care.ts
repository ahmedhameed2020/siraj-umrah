import type { GuideRecord } from '../types'
const full: GuideRecord['editions'] = ['full']

/** Chapters 11–14: women, older pilgrims, Madinah, health and safety. */
export const CARE: GuideRecord[] = [
  // ── 11 المرأة
  { id: 'women.clothes', chapter: 11, kind: 'lesson', nature: 'religious', title: 'لباسك في الإحرام', editions: full, body: ['البسي ثيابك الساترة المعتادة. لا يلزمك لون معين.', 'اتركي النقاب والقفازين من حين الإحرام إلى التحلل.', 'استري وجهك بغير النقاب عند الرجال الأجانب.'], hadith: ['ihram-women'], sources: [{ id: 'h:ihram-women' }, { id: 'sifat', at: 'ص 14–15' }] },
  { id: 'women.before', chapter: 11, kind: 'lesson', nature: 'religious', title: 'جاءتك الدورة قبل الإحرام', editions: full, body: ['أحرمي من الميقات مع رفقتك. الحيض لا يمنع الإحرام.', 'انتظري حتى تطهري، ثم اغتسلي وطوفي واسعي.', 'لا تحتاجين إلى إحرام جديد.'], hadith: ['menses'], sources: [{ id: 'h:menses' }, { id: 'ifta-menses' }, { id: 'baz-menses' }] },
  { id: 'women.during', chapter: 11, kind: 'lesson', nature: 'religious', ruling: 'difference', title: 'جاءتك بعد الإحرام وقبل الطواف', editions: full,
    body: ['ابقي على إحرامك، ولا تطوفي حتى تطهري وتغتسلي.', 'السنة أن يكون السعي بعد الطواف، فأخّريه معه.', 'أخبري المشرفة أو المشرف مبكرًا، فقد يمكن ترتيب موعد يناسبك.'],
    difference: 'إن خفت أن تسافر الرفقة قبل طهرك فلا تقرري وحدك. أجاز بعض العلماء الطواف للمضطرة بشروط، ومنع منه آخرون، فاتصلي بعالم موثوق قبل السفر.', sources: [{ id: 'baz-menses' }, { id: 'ifta-menses' }] },
  { id: 'women.hair', chapter: 11, kind: 'lesson', nature: 'religious', ruling: 'obligation', title: 'التقصير', editions: full, body: ['اجمعي شعرك وقصي من أطرافه قدر أنملة.', 'افعلي ذلك في مكان مستور، ولا يلزمك صالون.'], hadith: ['women-cut'], sources: [{ id: 'h:women-cut' }, { id: 'sifat', at: 'ص 21' }] },
  { id: 'women.ask', chapter: 11, kind: 'lesson', nature: 'religious', title: 'اسألي عن حالتك', editions: full, body: ['أحوال الاستحاضة والنفاس ودواء تأخير الدورة تختلف من امرأة إلى أخرى.', 'للحكم اسألي عالمًا موثوقًا، وللدواء اسألي طبيبتك.'], sources: [{ id: 'iw-delay' }, { id: 'iw-brown' }] },

  // ── 12 كبار السن
  { id: 'elder.prepare', chapter: 12, kind: 'lesson', nature: 'practical', title: 'استعد قبل السفر', editions: full, body: ['امشِ كل يوم قليلًا قبل الرحلة بأسبوعين أو أكثر إن سمح طبيبك.', 'جهّز دواءك في علبة مقسمة على الأيام.', 'هذه نصائح عامة، ورأي طبيبك مقدّم عليها.'], sources: [] },
  { id: 'elder.chair', chapter: 12, kind: 'lesson', nature: 'practical', title: 'الكرسي المتحرك', editions: full, body: ['أخبر المكتب قبل السفر أنك تحتاج كرسيًا.', 'اتفق مع المشرف على مكان الكرسي ومن يدفعه قبل النزول إلى الحرم.'], sources: [] },
  { id: 'elder.pace', chapter: 12, kind: 'lesson', nature: 'practical', title: 'على مهلك', editions: full, body: ['اختر وقتًا أقل زحامًا، واسأل المشرف عنه.', 'اجلس كلما تعبت، واشرب قبل أن تعطش.', 'لا تنزل وحدك. ليكن معك رفيق واحد على الأقل.'], sources: [] },
  { id: 'elder.meet', chapter: 12, kind: 'lesson', nature: 'practical', title: 'نقطة لقاء واحدة', editions: full, body: ['اختاروا بابًا برقم واضح قبل الدخول، وصوّروه.', 'من ضاع يذهب إليه وينتظر هناك.'], sources: [] },

  // ── 13 المدينة
  { id: 'madinah.not-umrah', chapter: 13, kind: 'lesson', nature: 'religious', title: 'زيارة المدينة ليست من العمرة', editions: full, body: ['هي عبادة مستقلة يُستحب فعلها. عمرتك صحيحة من دونها.'], hadith: ['three-mosques'], sources: [{ id: 'h:three-mosques' }, { id: 'sifat', at: 'ص 12–13' }] },
  { id: 'madinah.mosque', chapter: 13, kind: 'lesson', nature: 'religious', title: 'في المسجد النبوي', editions: full, body: ['ادخل كما تدخل أي مسجد، وقل الدعاء، وصلِّ ركعتين.', 'احرص على الصلاة فيه ما استطعت.'], hadith: ['nabawi'], sources: [{ id: 'h:nabawi' }, { id: 'h:enter' }] },
  { id: 'madinah.salam', chapter: 13, kind: 'lesson', nature: 'religious', title: 'السلام على النبي ﷺ', editions: full, body: ['سلّم عليه بأدب وصوت منخفض، ثم على أبي بكر، ثم على عمر رضي الله عنهما.', 'ادعُ الله وحده. لا يُتمسح بالجدران ولا يُطاف بالقبر.'], sources: [{ id: 'iw-visit' }] },
  { id: 'madinah.rawdah', chapter: 13, kind: 'lesson', nature: 'official', officialSeen: '2026-12-16', title: 'الروضة الشريفة', editions: full, body: ['تحتاج إلى حجز مسبق من تطبيق نسك. احجز مبكرًا، ولا تدفع لأحد مقابل الحجز.'], hadith: ['rawdah'], sources: [{ id: 'h:rawdah' }, { id: 'haj-rawdah' }] },
  { id: 'madinah.quba', chapter: 13, kind: 'lesson', nature: 'religious', ruling: 'sunnah', title: 'مسجد قباء', editions: full, body: ['توضأ في سكنك، ثم اذهب وصلِّ فيه.'], hadith: ['quba'], sources: [{ id: 'h:quba' }] },
  { id: 'madinah.sites', chapter: 13, kind: 'lesson', nature: 'religious', title: 'الأماكن التاريخية', editions: full, body: ['زرها للمعرفة والعبرة.', 'لا تُشرع لها عبادة خاصة لم ترد.'], sources: [{ id: 'iw-old' }] },

  // ── 14 الصحة والسلامة
  { id: 'safe.heat', chapter: 14, kind: 'lesson', nature: 'practical', title: 'الحر والعطش', editions: full, body: ['اشرب الماء على دفعات ولو لم تعطش.', 'امشِ في الظل، واستعمل مظلة.', 'دوخة أو صداع شديد أو توقف العرق: اجلس في مكان بارد واطلب المساعدة فورًا.'], sources: [{ id: 'moh' }] },
  { id: 'safe.lost', chapter: 14, kind: 'lesson', nature: 'practical', title: 'ضعت عن المجموعة', editions: full, body: ['قف في مكان آمن ولا تبحث وسط الزحام.', 'اضغط «أنا تهت» ليصل مكانك إلى المشرف.', 'إن لم تجد شبكة فاذهب إلى نقطة اللقاء، أو أرِ أحد رجال التنظيم بطاقة فندقك.'], sources: [] },
  { id: 'safe.papers', chapter: 14, kind: 'lesson', nature: 'practical', title: 'ضاع جوازك أو محفظتك', editions: full, body: ['أخبر المشرف فورًا، فهو يعرف الخطوة التالية.', 'احتفظ بصورة الجواز والتأشيرة على جوالك وعند أحد أهلك.'], sources: [] },
  { id: 'safe.emergency', chapter: 14, kind: 'lesson', nature: 'official', title: 'أرقام الطوارئ', editions: ['full', 'brief'], officialSeen: '2026-12-16', body: ['الطوارئ الموحد: 911.', 'الإسعاف: 997.', 'الشرطة: 999.', 'الدفاع المدني: 998.', 'وزارة الصحة: 937.', 'أمن الطرق: 996.', 'حوادث المرور: 993.'], sources: [{ id: 'mygov-numbers' }, { id: 'spa-911-makkah' }, { id: 'spa-911-madinah' }, { id: 'mewa' }] },
]
