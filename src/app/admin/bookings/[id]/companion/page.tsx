import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إضافة مرافق' }
const FIELD_NAMES: Record<string, string> = {
  name_ar: 'الاسم بالعربية', name_en: 'الاسم بالإنجليزية', nationality: 'الجنسية', gender: 'الجنس', birth_date: 'تاريخ الميلاد', qid: 'رقم البطاقة',
  passport_no: 'رقم الجواز', passport_expiry: 'انتهاء الجواز', relation: 'صلة القرابة',
}
const ERRORS: Record<string, string> = {
  duplicate_passport: 'رقم الجواز مسجّل في هذه الرحلة من قبل.', trip_full: 'لا توجد مقاعد كافية في الرحلة.', not_open: 'هذا الحجز لم يعد مفتوحًا للتعديل.',
}
type Query = Record<string, string | undefined>

export default async function AddCompanionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const [{ id }, q] = await Promise.all([params, searchParams])
  const booking = await db.first<{ number: string; lead: string; nationality: string }>(
    'SELECT b.number, l.name_ar AS lead, l.nationality FROM bookings b JOIN pilgrims l ON l.booking_id = b.id AND l.is_lead = 1 WHERE b.id = ?', id)
  if (!booking) notFound()
  const v = (name: string, fallback = '') => q[name] ?? fallback
  const error = q.error
  const message = error ? ERRORS[error] ?? `راجع خانة: ${error.split(',').map((f) => FIELD_NAMES[f] ?? f).join('، ')}` : null
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href={`/admin/bookings/${id}`}>→ رجوع للحجز</Link>
      <header className="adm-top"><div><h1 className="h">إضافة مرافق</h1><p>إلى حجز {booking.lead} · <span dir="ltr">{booking.number}</span>. يُضاف سعره إلى إجمالي الحجز ويُحجز له مقعد.</p></div></header>
      {message && <p className="reg-warn" role="alert">{message} لم يُحفظ شيء.</p>}
      <form method="post" action="/admin/do/companion-add" className="adm-form">
        <input type="hidden" name="bookingId" value={id} />
        <label className="f">صلة القرابة<input name="relation" type="text" defaultValue={v('relation')} placeholder="زوجة، ابن، أخ…" required /></label>
        <label className="f">الاسم الكامل بالعربية<input name="name_ar" type="text" defaultValue={v('name_ar')} required /></label>
        <label className="f">الاسم بالإنجليزية كما في الجواز<input name="name_en" type="text" dir="ltr" className="upper" defaultValue={v('name_en')} required /></label>
        <div className="pair">
          <label className="f">الجنسية<input name="nationality" type="text" defaultValue={v('nationality', booking.nationality)} required /></label>
          <label className="f">الجنس<select name="gender" defaultValue={v('gender', 'male')}><option value="male">ذكر</option><option value="female">أنثى</option></select></label>
        </div>
        <div className="pair">
          <label className="f">تاريخ الميلاد<input name="birth_date" type="date" defaultValue={v('birth_date')} required /></label>
          <label className="f">الإقامة<select name="resident" defaultValue={v('resident', '1')}><option value="1">مقيم في قطر</option><option value="0">زائر بدون إقامة</option></select></label>
        </div>
        <label className="f">رقم البطاقة القطرية <small>يُترك فارغًا للزائر</small><input name="qid" type="text" dir="ltr" inputMode="numeric" defaultValue={v('qid')} /></label>
        <div className="pair">
          <label className="f">رقم الجواز<input name="passport_no" type="text" dir="ltr" className="upper" defaultValue={v('passport_no')} required /></label>
          <label className="f">انتهاء الجواز<input name="passport_expiry" type="date" defaultValue={v('passport_expiry')} required /></label>
        </div>
        <label className="f">الجوال <small>اختياري</small><input name="phone" type="tel" dir="ltr" defaultValue={v('phone')} /></label>
        <label className="check"><input type="checkbox" name="needs_assistance" defaultChecked={q.needs_assistance === 'on'} /><span>يحتاج كرسيًّا متحركًا أو مساعدة في التنقل</span></label>
        <button className="btn" type="submit">إضافة المرافق</button>
      </form>
    </main>
  )
}
