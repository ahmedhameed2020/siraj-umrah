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
}
