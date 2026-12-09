import type { Role } from '@/lib/auth'

/** What each role can do, in the owner's words. Money stays with the admin. */
export const ROLE_LINE = 'المدير: كل شيء، ومنه المال والحسابات · موظف الحجز: الحجوزات وبيانات المعتمرين والوثائق والغرف والحافلات وتجهيز التأشيرات، بلا مبالغ ولا مدفوعات · مشرف الرحلة: يطّلع فقط.'
export const ROLE_HINTS: Record<Role, string> = {
  admin: 'كل شيء، ومنه المال وإدارة الحسابات',
  booking: 'الحجوزات والمعتمرون والوثائق والغرف، بلا مبالغ',
  supervisor: 'يطّلع على الرحلات والمعتمرين فقط',
}
export const STAFF_ERRORS: Record<string, string> = {
  email_taken: 'هذا البريد مسجّل لحساب آخر.', name: 'اكتب الاسم.', email: 'اكتب بريدًا إلكترونيًّا صحيحًا.', role: 'اختر الدور.',
  phone: 'رقم الجوال غير مكتمل.', password: 'كلمة المرور المؤقتة 10 أحرف على الأقل.', invalid: 'راجع ما كتبته، لم يُحفظ شيء.',
  self: 'حسابك تعدّله من صفحة «كلمة المرور»، لا من هنا.', last_admin: 'لا بد أن يبقى مدير واحد فعّال على الأقل.', not_found: 'الحساب غير موجود.',
}
