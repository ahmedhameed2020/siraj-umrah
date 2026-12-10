/** «push»: push texts sent to pilgrims (trip day: bus change, night before, review ask; ready-made reminders). Chosen by bookings.lang. */
export const push = {
  /** The ready-made reminders staff send (PUSH_TEMPLATES) and the automatic night-before one share the title. */
  nightBefore: {
    title: 'رحلتك غدًا بإذن الله',
    body: 'نلتقي غدًا في مقر الحملة. راجع قائمة التجهيز قبل النوم: الجواز، والإحرام، والأدوية.',
    bus: 'الحافلة {n}',
    time: 'تتحرك {time}',
    seat: 'مقعدك {n}',
    join: '، ',
    tail: 'راجع قائمة التجهيز قبل النوم.',
  },
  miqat: {
    title: 'اقتربنا من الميقات',
    body: 'استعدّ للإحرام: البس الإحرام، وانوِ العمرة عند الميقات وقل «لبيك عمرة». رفيق العمرة معك خطوة بخطوة.',
  },
  busChange: {
    title: 'تغيّر موعد تحرك الحافلة {bus}',
    bodyTime: 'الموعد الجديد للتحرك: {time}. التفاصيل في «حجزي».',
    body: 'تغيّر موعد التحرك. التفاصيل في «حجزي».',
  },
  review: {
    title: 'حمدًا لله على السلامة',
    body: 'تقبّل الله عمرتك. شاركنا رأيك في الرحلة، فهو يعيننا ويعين غيرك على الاختيار.',
  },
  /** Automatic countdown (ADR-013): a week and three days before departure, and two hours before the bus. */
  countdown: {
    title7: 'باقي أسبوع على رحلتك',
    title3: 'باقي 3 أيام على رحلتك',
    needs: 'ينقص حجزك: {items}. أكمله من «حجزي».',
    docs: 'مستندات',
    pay: 'باقي المبلغ',
    and: ' و',
    ready7: 'أوراقك مكتملة. راجع قائمة التجهيز في «الدليل».',
    ready3: 'جهّز حقيبتك: الإحرام، والأدوية، والشاحن. بطاقتك ومستنداتك في «حافظتي».',
  },
  busSoon: {
    title: 'الحافلة {bus} تتحرك الساعة {time}',
    body: 'بقيت قرابة ساعتين. بطاقة الصعود في «حافظتي».',
  },
}
