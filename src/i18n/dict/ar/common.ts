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
}
