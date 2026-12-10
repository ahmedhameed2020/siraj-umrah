/**
 * «lost»: the pilgrim side of «تُهت؟» (ADR-009) and the gate names by key (stored in lost_alerts.gate, e.g.
 * `makkah.king_abdulaziz`). The WhatsApp text to the supervisor and the guard card stay Arabic (src/lib/lost.ts).
 */
export const lost = {
  errors: {
    limit: 'أرسلت بلاغات كثيرة في وقت قصير. اتصل بالمشرف مباشرة من الزر أدناه.',
    invalid: 'تعذّر إرسال البلاغ. حاول مرة أخرى، أو اتصل بالمشرف مباشرة.',
    not_during: 'البلاغ متاح أيام الرحلة فقط.',
    gate: 'تعذّر حفظ الباب. اختر بابًا من القائمة.',
  },
  headOpen: 'المشرف يعلم بمكانك',
  headIdle: 'لا تقلق، نحن معك',
  leadOpen: 'ابقَ حيث أنت إن استطعت، واختر أقرب باب إليك ليسهل الوصول إليك.',
  leadIdle: 'اضغط الزر الأحمر ليصل بلاغك إلى مشرف حافلتك فورًا، ثم ابقَ في مكانك.',
  sent: 'أُرسل بلاغك',
  isOpen: 'بلاغك مفتوح',
  toSupervisor: ' إلى المشرف {name}',
  gateSaved: 'حُفظ الباب: {gate}. ',
  soon: 'سيتواصل معك قريبًا بإذن الله. أبقِ جوالك قريبًا وصوته مرتفعًا.',
  whereTitle: 'أين أنت الآن؟',
  pickGate: 'اختر أقرب باب تراه أمامك.',
  pickGateMakkah: 'اختر أقرب باب تراه أمامك في المسجد الحرام.',
  pickGateMadinah: 'اختر أقرب باب تراه أمامك في المسجد النبوي.',
  contactLabel: 'تواصل مع المشرف',
  call: 'اتصل بالمشرف',
  callNamed: 'اتصل بالمشرف {name}',
  waSend: 'أرسل موقعي للمشرف في واتساب',
  noLocation: 'لم نتمكن من تحديد موقعك تلقائيًا. شارك موقعك من واتساب كما في الخطوات أدناه.',
  howtoTitle: 'لمشاركة موقعك المباشر:',
  howto: 'افتح محادثة المشرف ← 📎 ← الموقع ← مشاركة الموقع المباشر',
  again: 'أعد إرسال موقعي الحالي',
  ok: 'وصلتُ / وجدتُ المجموعة',
  okHint: 'يُغلق البلاغ ويطمئن المشرف.',
  who: 'من التائه؟',
  go: 'أبلغ مشرفي الآن',
  goHint: 'يصل البلاغ إلى المشرف ومكتب الحملة مع موقعك إن أمكن تحديده.',
  callDirect: 'أو اتصل بالمشرف مباشرة',
  back: 'العودة إلى حجزي',
  locate: {
    busy: 'جارٍ تحديد موقعك…',
    ok: 'حُدِّد موقعك (الدقة ±{m} م)',
    fail: 'تعذّر تحديد الموقع، سنرسل البلاغ دون موقع',
  },
  /** Gate names in the pilgrim's language; staff always see the Arabic name (GATE_NAMES in src/lib/lost.ts). */
  gates: {
    makkah: {
      king_abdulaziz: 'باب الملك عبدالعزيز',
      al_fath: 'باب الفتح',
      al_umrah: 'باب العمرة',
      king_fahd: 'باب الملك فهد',
      al_salam: 'باب السلام',
      al_safa: 'باب الصفا',
      al_marwa: 'باب المروة (توسعة)',
    },
    madinah: {
      al_salam: 'باب السلام',
      jibril: 'باب جبريل',
      al_nisa: 'باب النساء',
      king_fahd: 'باب الملك فهد',
      al_baqi: 'باب البقيع',
    },
  },
}
