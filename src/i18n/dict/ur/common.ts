// DRAFT — machine translation, needs human review (Phase 3)
import type { Dict } from '../types'

export const common = {
  brand: {
    full: 'سراج الحرمین عمرہ کمپین',
    name: 'سراج الحرمین',
    short: 'سراج الحرمین',
  },
  meta: {
    title: 'سراج الحرمین عمرہ کمپین',
    titleTemplate: '%s · سراج الحرمین',
    description: 'دوحہ سے بس کے ذریعے عمرہ۔ اپنے موبائل سے رجسٹر کریں اور اپنی بکنگ اور ویزا پر نظر رکھیں۔',
    ogAlt: 'دوحہ سے حرمین تک: سراج الحرمین کے ساتھ بس کے ذریعے عمرہ',
  },
  actions: {
    back: 'واپس',
    retry: 'دوبارہ کوشش کریں',
    home: 'ہوم پیج',
    close: 'بند کریں',
    signIn: 'لاگ اِن',
    register: 'ابھی رجسٹر کریں',
    myBooking: 'میری بکنگ',
    guide: 'معتمر گائیڈ',
    print: 'پرنٹ کریں یا PDF محفوظ کریں',
  },
  errors: {
    title: 'یہ صفحہ نہیں کھل سکا',
    text: 'صفحہ لوڈ کرتے وقت خرابی پیش آئی۔ تھوڑی دیر بعد دوبارہ کوشش کریں، اور اگر بار بار ہو تو کمپین کے دفتر سے رابطہ کریں۔',
    notFoundTitle: 'صفحہ نہیں ملا',
    notFoundText: 'شاید لنک بدل گیا ہے یا غلط لکھا گیا ہے۔ یہاں سے اپنی منزل چنیں۔',
    usefulLinks: 'مفید لنکس',
  },
  lang: {
    label: 'زبان',
    choose: 'زبان منتخب کریں',
    current: 'زبان: {name}',
    change: 'زبان تبدیل کریں',
  },
  count: {
    people: { zero: 'کوئی نہیں', one: '1 فرد', other: '{count} افراد' },
    days: { one: '1 دن', other: '{count} دن' },
  },
} satisfies Dict['common']
