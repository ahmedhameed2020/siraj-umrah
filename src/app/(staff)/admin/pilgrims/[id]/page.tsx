import Link from 'next/link'
import { missingFields } from '@/lib/format'
import { notFound } from 'next/navigation'
import type { PilgrimRow } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { requireStaff } from '@/lib/session'
import { MARITAL, PASSPORT_TYPE, RELIGION, VISA_DETAIL_NAMES, getVisaDetails, missingVisaDetails } from '@/lib/visaDetails'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'تعديل بيانات المعتمر' }
const FIELD_NAMES: Record<string, string> = {
  name_ar: 'الاسم بالعربية', name_en: 'الاسم بالإنجليزية', nationality: 'الجنسية', gender: 'الجنس', birth_date: 'تاريخ الميلاد', qid: 'رقم البطاقة',
  passport_no: 'رقم الجواز', passport_expiry: 'انتهاء الجواز', phone: 'الجوال', emergency_phone: 'رقم الطوارئ', relation: 'صلة القرابة',
  duplicate_passport: 'رقم الجواز مسجّل لمعتمر آخر في هذه الرحلة',
}

export default async function EditPilgrim({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; vd_error?: string; done?: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin', 'booking'])
  const p = await db.first<PilgrimRow & { booking_id: string }>('SELECT * FROM pilgrims WHERE id = ?', (await params).id)
  if (!p) notFound()
  const { error, vd_error: vdError, done } = await searchParams
  const vd = await getVisaDetails(db, p.id)
  const vdMissing = missingVisaDetails(vd)
  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href={`/admin/bookings/${p.booking_id}`}>→ رجوع للحجز</Link>
      <header className="adm-top"><div><h1 className="h">تعديل بيانات {p.name_ar}</h1><p>اكتب البيانات كما في الجواز تمامًا. كل تعديل يُسجَّل باسمك.</p></div></header>
      {error && <p className="reg-warn" role="alert">{error === 'duplicate_passport' ? FIELD_NAMES[error] : `راجع خانة: ${error.split(',').map((f) => FIELD_NAMES[f] ?? f).join('، ')}`}. لم يُحفظ شيء.</p>}
      <form method="post" action="/admin/do/pilgrim" className="adm-form">
        {missingFields(p).length > 0 && <p className="adm-missing"><mark>بيانات ناقصة</mark> احفظ ما تعرفه الآن، واترك الفارغ حتى يكتمل.</p>}
        <input type="hidden" name="pilgrimId" value={p.id} />
        <input type="hidden" name="bookingId" value={p.booking_id} />
        {!p.is_lead && <label className="f">صلة القرابة<input name="relation" type="text" defaultValue={p.relation ?? ''} required /></label>}
        <label className="f">الاسم الكامل بالعربية<input name="name_ar" type="text" defaultValue={p.name_ar} required /></label>
        <label className="f">الاسم بالإنجليزية كما في الجواز<input name="name_en" type="text" dir="ltr" className="upper" defaultValue={p.name_en} required={!!p.name_en} /></label>
        <div className="pair">
          <label className="f">الجنسية<input name="nationality" type="text" defaultValue={p.nationality} required={!!p.nationality} /></label>
          <label className="f">الجنس<select name="gender" defaultValue={p.gender} required={!!p.gender}><option value="" disabled={!!p.gender}>غير محدد</option><option value="male">ذكر</option><option value="female">أنثى</option></select></label>
        </div>
        <label className="f">تاريخ الميلاد<input name="birth_date" type="date" defaultValue={p.birth_date} required={!!p.birth_date} /></label>
        <label className="f">الإقامة<select name="resident" defaultValue={p.resident ? '1' : '0'}><option value="1">مقيم في قطر</option><option value="0">زائر بدون إقامة</option></select></label>
        <label className="f">رقم البطاقة القطرية <small>يُترك فارغًا للزائر</small><input name="qid" type="text" dir="ltr" inputMode="numeric" defaultValue={p.qid ?? ''} /></label>
        <div className="pair">
          <label className="f">رقم الجواز<input name="passport_no" type="text" dir="ltr" className="upper" defaultValue={p.passport_no} required={!!p.passport_no} /></label>
          <label className="f">انتهاء الجواز<input name="passport_expiry" type="date" defaultValue={p.passport_expiry} required={!!p.passport_expiry} /></label>
        </div>
        <label className="f">الجوال {p.is_lead ? null : <small>اختياري</small>}<input name="phone" type="tel" dir="ltr" defaultValue={p.phone ?? ''} required={!!p.is_lead && !!p.phone} /></label>
        <label className="check"><input type="checkbox" name="has_whatsapp" defaultChecked={!!p.has_whatsapp} /><span>الرقم عليه واتساب</span></label>
        <label className="f">شخص للطوارئ <small>اختياري</small><input name="emergency_name" type="text" defaultValue={p.emergency_name ?? ''} /></label>
        <label className="f">رقم الطوارئ<input name="emergency_phone" type="tel" dir="ltr" defaultValue={p.emergency_phone ?? ''} /></label>
        <label className="check"><input type="checkbox" name="needs_assistance" defaultChecked={!!p.needs_assistance} /><span>يحتاج كرسيًّا متحركًا أو مساعدة في التنقل</span></label>
        <button className="btn" type="submit">حفظ التعديلات</button>
        <p className="reg-hint">تعديل تاريخ الميلاد لا يغيّر السعر تلقائيًّا. إن لزم، عدّل مبلغ الحجز من صفحته.</p>
      </form>

      <form method="post" action="/admin/do/visa-details" className="adm-form" id="visa-details">
        <h2 className="h">بيانات نموذج التأشيرة</h2>
        <p className="reg-hint">يطلبها نموذج التأشيرة الإلكترونية في ksavisa.sa ولا تُطلب عند التسجيل، وتملؤها إضافة كروم «سراج الحرمين». احفظ ما تعرفه الآن.</p>
        {done === 'visa-details' && <p className="adm-ok" role="status">حُفظت بيانات التأشيرة.</p>}
        {vdError && <p className="reg-warn" role="alert">راجع خانة: {vdError.split(',').map((f) => VISA_DETAIL_NAMES[f] ?? f).join('، ')}. لم يُحفظ شيء.</p>}
        {!vdError && vdMissing.length > 0 && <p className="adm-missing"><mark>ناقص {vdMissing.length}</mark> {vdMissing.map((f) => VISA_DETAIL_NAMES[f]).join('، ')}</p>}
        <input type="hidden" name="pilgrimId" value={p.id} />
        <div className="pair">
          <label className="f">الحالة الاجتماعية<select name="marital_status" defaultValue={vd?.marital_status ?? ''}><option value="">غير محدد</option>{Object.entries(MARITAL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="f">الديانة<select name="religion" defaultValue={vd?.religion ?? ''}><option value="">غير محدد</option>{Object.entries(RELIGION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <div className="pair">
          <label className="f">المهنة<input name="occupation" type="text" defaultValue={vd?.occupation ?? ''} /></label>
          <label className="f">مكان الميلاد <small>كما في الجواز</small><input name="birth_place" type="text" defaultValue={vd?.birth_place ?? ''} /></label>
        </div>
        <div className="pair">
          <label className="f">تاريخ إصدار الجواز<input name="passport_issue_date" type="date" defaultValue={vd?.passport_issue_date ?? ''} /></label>
          <label className="f">نوع الجواز<select name="passport_type" defaultValue={vd?.passport_type ?? 'normal'}>{Object.entries(PASSPORT_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        </div>
        <div className="pair">
          <label className="f">انتهاء الإقامة<input name="residence_expiry" type="date" defaultValue={vd?.residence_expiry ?? ''} /></label>
          <label className="f">البريد الإلكتروني<input name="email" type="email" dir="ltr" defaultValue={vd?.email ?? ''} /></label>
        </div>
        <div className="pair">
          <label className="f">المدينة<input name="city" type="text" defaultValue={vd?.city ?? ''} placeholder="الدوحة" /></label>
          <label className="f">صندوق البريد<input name="po_box" type="text" dir="ltr" defaultValue={vd?.po_box ?? ''} /></label>
        </div>
        <label className="f">العنوان في قطر <small>اختياري. عنوان السكن في السعودية يُؤخذ من فندق مكة للرحلة</small><input name="address" type="text" defaultValue={vd?.address ?? ''} /></label>
        <label className="f">الرمز البريدي <small>البوابة تطلبه؛ اكتب ما يعتمده المكتب لقطر</small><input name="postcode" type="text" dir="ltr" defaultValue={vd?.postcode ?? ''} /></label>
        <button className="btn" type="submit">حفظ بيانات التأشيرة</button>
      </form>
    </main>
  )
}
