/**
 * «common»: words shared by every pilgrim/visitor screen — the campaign's name, page metadata, everyday actions,
 * the error and not-found screens, the language switcher and a few plurals.
 * Arabic is the source of truth: add a key here first, then tsc lists the en/ur files that need it.
 */
export const common = {
  brand: {
    full: 'حملة سراج الحرمين للعمرة',
    name: 'حملة سراج الحرمين',
    short: 'سراج الحرمين',
  },
  meta: {
    title: 'حملة سراج الحرمين للعمرة',
    /** `%s` is the page title. */
    titleTemplate: '%s · سراج الحرمين',
    description: 'عمرة بالحافلة من الدوحة. سجّل من جوالك وتابع حجزك وتأشيرتك.',
    ogAlt: 'من الدوحة إلى الحرمين: عمرة بالحافلة مع حملة سراج الحرمين',
  },
  actions: {
    back: 'رجوع',
    retry: 'أعد المحاولة',
    home: 'الصفحة الرئيسية',
    close: 'إغلاق',
    signIn: 'دخول',
    register: 'سجّل الآن',
    myBooking: 'متابعة حجزي',
    guide: 'دليل المعتمر',
    print: 'طباعة أو حفظ PDF',
  },
  errors: {
    title: 'تعذّر فتح الصفحة',
    text: 'حدث خطأ أثناء تحميلها. أعد المحاولة بعد لحظة، وإن تكرر فتواصل مع مكتب الحملة.',
    notFoundTitle: 'الصفحة غير موجودة',
    notFoundText: 'ربما تغيّر الرابط أو كُتب خطأً. اختر وجهتك من هنا.',
    usefulLinks: 'روابط مفيدة',
  },
  lang: {
    label: 'اللغة',
    choose: 'اختر اللغة',
    /** Shown on the globe chip for screen readers; {name} is the current language. */
    current: 'اللغة: {name}',
    change: 'تغيير اللغة',
  },
  count: {
    people: { zero: 'لا أحد', one: 'فرد واحد', two: 'فردان', few: '{count} أفراد', many: '{count} فردًا', other: '{count} فرد' },
    days: { zero: '0 أيام', one: 'يوم واحد', two: 'يومان', few: '{count} أيام', many: '{count} يومًا', other: '{count} يوم' },
  },
  /** Small tools shared by pilgrim pages and the staff panel (copy, print). */
  tools: {
    copy: 'نسخ',
    copied: 'تم النسخ ✓',
    print: 'طباعة / حفظ PDF',
  },
  /** Uploading documents: after registering and in «حافظتي». */
  upload: {
    title: 'ارفع المستندات',
    done: 'اكتملت المستندات ✓',
    count: '{done} من {all}',
    hint: 'صوّرها بكاميرا الجوال الآن، أو ارجع لاحقًا من «متابعة حجزي». لا يراها إلا موظفو الحملة.',
    kind: { passport: 'صورة الجواز', residence: 'صورة الإقامة', photo: 'صورة شخصية', visa: 'صورة التأشيرة' },
    kindHint: {
      passport: 'صفحة البيانات كاملة وواضحة',
      residence: 'البطاقة الشخصية القطرية، الوجه الأمامي',
      photo: 'خلفية بيضاء، الوجه واضح',
      visa: 'تأشيرة العمرة كاملة: صورة أو ملف PDF',
    },
    errors: {
      bad_file: 'هذا الملف ليس صورة ولا PDF. صوّر المستند بكاميرا الجوال.',
      too_large: 'الملف أكبر من 8 ميجا. صوّره بالكاميرا بدل رفع ملف كبير.',
      wrong_code: 'تعذّر التحقق من الحجز. أعد تحميل الصفحة وحاول مرة أخرى.',
      locked: 'محاولات كثيرة. انتظر ربع ساعة ثم حاول.',
      not_found: 'الحجز غير موجود.',
      invalid: 'تعذّر رفع الملف.',
      unreadable: 'تعذّر قراءة هذه الصورة. صوّر المستند بكاميرا الجوال مباشرة.',
      offline: 'انقطع الاتصال. حاول مرة أخرى.',
    },
    busy: 'جارٍ الرفع…',
    uploaded: '✓ تم · تغيير',
    pick: 'التقط أو ارفع',
    note: 'ملاحظة المكتب: {note}. أعد التصوير.',
  },
}
