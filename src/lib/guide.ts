import source from '@/data/quran-guide.json'

/**
 * Content of the pilgrim guide (/guide). Religious text is kept here, in one place, so the campaign's
 * sheikh can review it as a whole. Quran text is never typed here: quranExcerpt() cuts whole words
 * from the stored Tanzil Uthmani ayah in src/data/quran-guide.json.
 */

export type Quran = { text: string; ref: string }

export function quranExcerpt(key: string): Quran {
  const e = source.excerpts.find((x) => x.key === key)
  if (!e) throw new Error(`No Quran excerpt "${key}"`)
  const text = e.ayahText.split(' ').slice(e.from, e.to + 1).join(' ')
  return { text, ref: `البقرة: ${e.ayah.toLocaleString('ar-EG')}` }
}

export type Step = { title: string; body: string[]; quran?: string; say?: string }

export const STEPS: Step[] = [
  {
    title: 'الإحرام من الميقات',
    body: [
      'يغتسل المعتمر ويتطيّب في بدنه قبل الإحرام، ويلبس الرجل إزارًا ورداءً أبيضين، وتلبس المرأة ثيابها المعتادة الساترة.',
      'عند الوصول إلى الميقات ينوي الدخول في العمرة بقلبه، ويقول: «لبيك عمرة». وسيُنبّه المشرف الجميع قبل الوصول إلى الميقات بوقت كافٍ.',
    ],
  },
  {
    title: 'التلبية في الطريق',
    body: ['يُكثر من التلبية من الإحرام إلى أن يبدأ الطواف، ويرفع الرجل بها صوته، وتُسرّ بها المرأة.'],
    say: 'talbiyah',
  },
  {
    title: 'الطواف بالكعبة سبعة أشواط',
    body: [
      'يبدأ كل شوط من الحجر الأسود وينتهي إليه، والكعبة عن يساره. يستلم الحجر أو يشير إليه ويقول: «الله أكبر»، ولا يزاحم.',
      'يُسنّ للرجل في هذا الطواف الاضطباع (كشف الكتف الأيمن)، والرَّمَل (الإسراع مع تقارب الخطى) في الأشواط الثلاثة الأولى.',
      'يدعو ويذكر الله بما شاء، وليس لكل شوط دعاء مخصوص. ويُسنّ أن يقول بين الركن اليماني والحجر الأسود الآية التالية.',
    ],
    quran: 'rabbana',
  },
  {
    title: 'ركعتان خلف مقام إبراهيم',
    body: [
      'بعد الطواف يغطي الرجل كتفه، ويصلي ركعتين خلف المقام إن تيسّر، وإلا ففي أي مكان من المسجد.',
      'يُسنّ أن يقرأ في الأولى بعد الفاتحة سورة «الكافرون»، وفي الثانية سورة «الإخلاص».',
    ],
    quran: 'maqam',
  },
  {
    title: 'الشرب من زمزم',
    body: ['يشرب من ماء زمزم ويدعو بما شاء، فهو ماء مبارك.'],
  },
  {
    title: 'السعي بين الصفا والمروة سبعة أشواط',
    body: [
      'يرقى الصفا ويقرأ أول الآية، ثم يستقبل القبلة فيكبّر ويذكر الله ويدعو.',
      'الذهاب من الصفا إلى المروة شوط، والرجوع شوط آخر، فيبدأ بالصفا وينتهي بالمروة. ويسرع الرجل بين العلامتين الخضراوين.',
    ],
    quran: 'safa',
    say: 'safa',
  },
  {
    title: 'الحلق أو التقصير',
    body: [
      'يحلق الرجل رأسه أو يقصّر من جميع شعره، والحلق أفضل. وتقصّر المرأة من أطراف شعرها قدر أنملة.',
      'وبهذا تمّت العمرة بحمد الله، ويحلّ له كل ما حُرّم عليه بالإحرام.',
    ],
  },
]

export type Dua = { key: string; when: string; text: string; source: string }

export const DUAS: Dua[] = [
  {
    key: 'talbiyah',
    when: 'التلبية: من الإحرام حتى بدء الطواف',
    text: 'لبيك اللهم لبيك، لبيك لا شريك لك لبيك، إن الحمد والنعمة لك والملك، لا شريك لك',
    source: 'رواه البخاري (١٥٤٩) ومسلم (١١٨٤)',
  },
  {
    key: 'enter',
    when: 'عند دخول المسجد',
    text: 'اللهم افتح لي أبواب رحمتك',
    source: 'رواه مسلم (٧١٣)',
  },
  {
    key: 'exit',
    when: 'عند الخروج من المسجد',
    text: 'اللهم إني أسألك من فضلك',
    source: 'رواه مسلم (٧١٣)',
  },
  {
    key: 'stone',
    when: 'عند الحجر الأسود في كل شوط',
    text: 'الله أكبر',
    source: 'رواه البخاري (١٦١٣)',
  },
  {
    key: 'safa-start',
    when: 'عند الصفا قبل أول شوط من السعي، بعد قراءة الآية',
    text: 'أبدأ بما بدأ الله به',
    source: 'رواه مسلم (١٢١٨)',
  },
  {
    key: 'safa',
    when: 'على الصفا والمروة، مستقبلًا القبلة',
    text: 'لا إله إلا الله وحده لا شريك له، له الملك وله الحمد وهو على كل شيء قدير، لا إله إلا الله وحده، أنجز وعده، ونصر عبده، وهزم الأحزاب وحده',
    source: 'رواه مسلم (١٢١٨)، ويدعو بعده بما شاء',
  },
]

export const FORBIDDEN: string[] = [
  'أخذ شيء من الشعر أو الأظفار.',
  'استعمال الطيب في البدن أو الثياب بعد الإحرام.',
  'للرجل: لبس المخيط كالقميص والسروال، وتغطية الرأس.',
  'للمرأة: لبس النقاب والقفازين، وتستر وجهها عن الرجال الأجانب بغيرهما.',
  'عقد النكاح، والجماع ومقدماته.',
  'قتل الصيد البري.',
]

export const MISTAKES: string[] = [
  'التلفظ بالنية بصيغ طويلة؛ فالنية محلها القلب، ويكفي قول: «لبيك عمرة».',
  'المزاحمة وإيذاء الناس عند الحجر الأسود؛ والإشارة إليه من بعيد تكفي.',
  'الاضطباع طوال الإحرام؛ والسنّة أن يكون في الطواف فقط، ويغطّي كتفه قبل ركعتي الطواف.',
  'الالتزام بدعاء مخصوص لكل شوط من كتيّب؛ والصحيح أن يدعو بما شاء وبما يفهم.',
  'البدء بالسعي من المروة؛ والسعي يبدأ بالصفا.',
  'تقصير بضع شعرات من جانب واحد؛ والتقصير يعمّ الرأس.',
]

export type ChecklistGroup = { title: string; items: { id: string; label: string }[] }

export const CHECKLIST: ChecklistGroup[] = [
  {
    title: 'الأوراق والتطبيقات',
    items: [
      { id: 'passport', label: 'جواز سفر صالح لستة أشهر على الأقل' },
      { id: 'qid', label: 'البطاقة الشخصية القطرية' },
      { id: 'visa', label: 'التأشيرة محفوظة في الجوال ومطبوعة' },
      { id: 'nusuk', label: 'تطبيق نسك مثبّت، والتأشيرة مربوطة بحسابك' },
      { id: 'contact', label: 'رقم المشرف ورقم الحملة محفوظان في الجوال' },
    ],
  },
  {
    title: 'اللباس',
    items: [
      { id: 'ihram', label: 'ملابس الإحرام (قطعتان للرجل)، ويُستحسن طقم احتياطي' },
      { id: 'sandals', label: 'نعال مريحة لا تغطي الكعب' },
      { id: 'belt', label: 'حزام للإحرام بجيب للأوراق والنقود' },
      { id: 'clothes', label: 'ثياب تكفي أيام الرحلة، وغطاء خفيف للبرد في الحافلة ليلًا' },
    ],
  },
  {
    title: 'الصحة والراحة',
    items: [
      { id: 'meds', label: 'أدويتك الخاصة تكفي الرحلة، مع الوصفة' },
      { id: 'umbrella', label: 'مظلة وقارورة ماء للحر' },
      { id: 'unscented', label: 'صابون ومناديل بلا رائحة لأيام الإحرام' },
      { id: 'charger', label: 'شاحن متنقل للجوال' },
      { id: 'bag', label: 'حقيبة ظهر صغيرة للحرم' },
    ],
  },
]

export type App = { name: string; what: string; official: boolean; links: { label: string; href: string }[] }

export const APPS: App[] = [
  {
    name: 'نسك',
    what: 'التطبيق الرسمي لوزارة الحج والعمرة: تصاريح العمرة والصلاة في الروضة الشريفة مجانًا، وخرائط الحرمين، وحجز قطار الحرمين.',
    official: true,
    links: [
      { label: 'آب ستور', href: 'https://apps.apple.com/sa/app/id6469515422' },
      { label: 'جوجل بلاي', href: 'https://play.google.com/store/search?q=Nusuk&c=apps' },
    ],
  },
  {
    name: 'توكلنا',
    what: 'التطبيق الوطني للخدمات الحكومية في المملكة، ويتيح بعض الخدمات ومنها حجز الروضة الشريفة.',
    official: true,
    links: [{ label: 'جوجل بلاي', href: 'https://play.google.com/store/search?q=Tawakkalna&c=apps' }],
  },
  {
    name: 'قطار الحرمين',
    what: 'حجز رحلات القطار السريع بين مكة المكرمة والمدينة المنورة وجدة.',
    official: true,
    links: [{ label: 'جوجل بلاي', href: 'https://play.google.com/store/search?q=Haramain%20Train&c=apps' }],
  },
  {
    name: 'المطوّف',
    what: 'شرح مبسّط لمناسك العمرة والحج بالخرائط والرسوم، يفيد من يريد مراجعة الخطوات.',
    official: false,
    links: [
      { label: 'آب ستور', href: 'https://apps.apple.com/sa/app/id547963253' },
      { label: 'جوجل بلاي', href: 'https://play.google.com/store/search?q=%D8%A7%D9%84%D9%85%D8%B7%D9%88%D9%81&c=apps' },
    ],
  },
  {
    name: 'أسعفني',
    what: 'طلب الإسعاف من هيئة الهلال الأحمر السعودي مع إرسال موقعك تلقائيًا.',
    official: true,
    links: [{ label: 'جوجل بلاي', href: 'https://play.google.com/store/search?q=Asefny&c=apps' }],
  },
]

export const NUMBERS: { label: string; number: string; note?: string }[] = [
  { label: 'الطوارئ الموحّد في المملكة', number: '911' },
  { label: 'الهلال الأحمر السعودي (الإسعاف)', number: '997' },
  { label: 'دعم نسك داخل المملكة', number: '1966' },
  { label: 'دعم نسك من خارج المملكة', number: '+966920002814' },
]
