import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb } from '@/lib/env'
import { ROOM_NAMES, money } from '@/lib/format'
import { ROOM_TYPES, type RoomType } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { listChildBands } from '@/lib/tripAdmin'
import { getPriceTable, getTrip, seatsTaken } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'بيانات الرحلة' }

const FIELD_ERRORS: Record<string, string> = {
  name: 'اكتب اسم الرحلة.', hotel: 'اكتب اسم الفندق.', depart_date: 'اختر تاريخ السفر.', return_date: 'تاريخ العودة يكون يوم السفر أو بعده.',
  register_until: 'آخر موعد للتسجيل يكون يوم السفر أو قبله.', buses: 'عدد الباصات من 1 إلى 20.', seats_per_bus: 'عدد مقاعد الباص من 1 إلى 80.',
  price_no_visa: 'اكتب السعر بدون تأشيرة بالريال.', price_with_visa: 'اكتب السعر مع التأشيرة بالريال.', rooms: 'اختر نوع تسكين واحدًا على الأقل.',
  hold_hours: 'اختر مهلة الدفع.', pay_timing: 'اختر موعد الدفع.', status: 'اختر حالة الرحلة.',
  date_taken: 'توجد رحلة أخرى في نفس يوم السفر.', capacity: 'المقاعد المحجوزة فعلًا أكثر من هذا العدد. زِد الباصات أو المقاعد.',
  band: 'بيانات فئة الأطفال غير صحيحة: الاسم مطلوب، والعمر من 1 إلى 17، والسعر رقم.',
}
const DONE: Record<string, string> = { group: 'حُفظ خصم المجموعة.', band: 'تم حفظ فئة الأطفال.', 'band-removed': 'حُذفت فئة الأطفال.' }
type Query = Record<string, string | undefined>

export default async function TripPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const [{ id }, q] = await Promise.all([params, searchParams])
  const isNew = id === 'new'
  const trip = isNew ? null : await getTrip(db, id)
  if (!isNew && !trip) notFound()
  const [table, bands, taken] = trip ? await Promise.all([getPriceTable(db, trip.id), listChildBands(db, trip.id), seatsTaken(db, trip.id)]) : [null, [], 0]

  // After a refused save the typed values come back in the address, so nothing is retyped.
  const typed = q.error !== undefined && q.name !== undefined
  const v = (name: string, saved: string | number | null | undefined, fallback = '') => (typed ? q[name] ?? '' : saved == null ? fallback : String(saved))
  const rooms: RoomType[] = typed ? ROOM_TYPES.filter((r) => q[`room_${r}`] === '1') : table ? table.rooms.map((r) => r.room_type) : ['quad']
  const status = v('status', trip?.status === 'full' ? 'open' : trip?.status, 'open')
  const errors = (q.error ?? '').split(',').filter((e) => FIELD_ERRORS[e])
  const bad = (name: string) => (errors.includes(name) ? true : undefined)

  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/trips">→ كل الرحلات</Link>
      <header className="adm-top"><div><h1 className="h">{trip ? trip.name : 'رحلة جديدة'}</h1>{trip && <p>{taken} مقعدًا محجوزًا حتى الآن</p>}</div>{trip && <div className="adm-row"><Link className="back" href={`/admin/trips/${trip.id}/schedule`}>جدول الرحلة</Link><Link className="back" href={`/admin/bookings?trip=${trip.id}`}>المسجلون في هذه الرحلة</Link></div>}</header>
      {q.done && DONE[q.done] && <p className="adm-ok" role="status">{DONE[q.done]}</p>}
      {q.error === 'group' && <p className="reg-warn" role="alert">خصم المجموعة: العدد من 2 إلى 60، والخصم لكل فرد من 1 إلى 10000 ريال.</p>}
      {errors.length > 0 && <div className="reg-warn" role="alert">{errors.map((e) => <p key={e} style={{ margin: 0 }}>{FIELD_ERRORS[e]}</p>)}</div>}

      <form method="post" action="/admin/do/trip-save" className="adm-form">
        <input type="hidden" name="tripId" value={trip?.id ?? ''} />
        <label className="f">اسم الرحلة <small>كما يظهر للناس، مثل: عمرة إجازة نصف العام</small>
          <input name="name" type="text" defaultValue={v('name', trip?.name)} aria-invalid={bad('name')} required />
        </label>
        <div className="adm-grid">
          <label className="f">يوم السفر<input name="depart_date" type="date" defaultValue={v('depart_date', trip?.depart_date)} aria-invalid={bad('depart_date')} required /></label>
          <label className="f">يوم العودة<input name="return_date" type="date" defaultValue={v('return_date', trip?.return_date)} aria-invalid={bad('return_date')} required /></label>
          <label className="f">آخر موعد للتسجيل<input name="register_until" type="date" defaultValue={v('register_until', trip?.register_until)} aria-invalid={bad('register_until')} required /></label>
        </div>
        <label className="f">الفندق في مكة<input name="hotel" type="text" defaultValue={v('hotel', trip?.hotel)} aria-invalid={bad('hotel')} required /></label>
        <label className="adm-check"><input type="checkbox" name="visits_madinah" value="1" defaultChecked={typed ? q.visits_madinah === '1' : trip ? trip.visits_madinah === 1 : true} /> الرحلة تشمل زيارة المدينة المنورة</label>

        <h2>السعر للفرد <small>شامل النقل والسكن، أيًّا كانت الغرفة</small></h2>
        <div className="adm-grid">
          <label className="f">بدون تأشيرة (ريال)<input name="price_no_visa" type="text" inputMode="numeric" dir="ltr" defaultValue={v('price_no_visa', trip?.price_no_visa)} aria-invalid={bad('price_no_visa')} required /></label>
          <label className="f">مع التأشيرة (ريال)<input name="price_with_visa" type="text" inputMode="numeric" dir="ltr" defaultValue={v('price_with_visa', trip?.price_with_visa)} aria-invalid={bad('price_with_visa')} required /></label>
        </div>
        {trip && <p className="reg-hint">تغيير السعر يسري على الحجوزات الجديدة فقط. الحجوزات السابقة تبقى بمبلغها، ويمكن تعديل كل حجز من صفحته.</p>}

        <fieldset className="adm-set" aria-invalid={bad('rooms')}>
          <legend>التسكين المتاح في هذه الرحلة</legend>
          {ROOM_TYPES.map((r) => <label key={r} className="adm-check"><input type="checkbox" name={`room_${r}`} value="1" defaultChecked={rooms.includes(r)} /> {ROOM_NAMES[r]}</label>)}
        </fieldset>

        <h2>المقاعد</h2>
        <div className="adm-grid">
          <label className="f">عدد الباصات<input name="buses" type="text" inputMode="numeric" dir="ltr" defaultValue={v('buses', trip?.buses, '1')} aria-invalid={bad('buses')} required /></label>
          <label className="f">مقاعد الباص الواحد <small>المعتاد، ويُغيَّر لكل حافلة من «الحافلات»</small><input name="seats_per_bus" type="text" inputMode="numeric" dir="ltr" defaultValue={v('seats_per_bus', trip?.seats_per_bus, '49')} aria-invalid={bad('seats_per_bus')} required /></label>
        </div>

        <label className="f">مهلة الدفع <small>كم يبقى المقعد محجوزًا قبل الدفع</small>
          <select name="hold_hours" defaultValue={v('hold_hours', trip ? trip.hold_hours : 48)}>
            <option value="">بدون مهلة (الدفع لاحقًا، بعد التأشيرة مثلًا)</option>
            <option value="24">24 ساعة</option><option value="48">48 ساعة</option><option value="72">3 أيام</option><option value="168">أسبوع</option>
          </select>
        </label>
        <label className="f">متى يدفع المعتمر؟ <small>يحدّد ترتيب المراحل في «مسار المعتمرين»</small>
          <select name="pay_timing" defaultValue={v('pay_timing', trip?.pay_timing, 'after')}>
            <option value="after">بعد صدور التأشيرة</option>
            <option value="deposit">عربون قبل التأشيرة والباقي بعدها</option>
            <option value="before">المبلغ كاملًا قبل تقديم التأشيرة</option>
          </select>
        </label>
        <label className="f">حالة الرحلة
          <select name="status" defaultValue={status}>
            <option value="draft">مسودة · لا تظهر في الموقع</option>
            <option value="open">مفتوحة للتسجيل</option>
            <option value="closed">مغلقة · لا تسجيل جديد</option>
          </select>
        </label>
        <button className="btn" type="submit">{trip ? 'حفظ الرحلة' : 'إضافة الرحلة'}</button>
      </form>

      {trip && (
        <section className="adm-form" style={{ marginTop: 18 }} id="bands">
          <h2>أسعار الأطفال <small>اختياري</small></h2>
          <p className="reg-hint">الطفل الأصغر من العمر المحدَّد يوم السفر يدفع سعر فئته بدل السعر الكامل. إن لم تُضف فئات فالجميع بالسعر الكامل.</p>
          {bands.map((b) => (
            <form key={b.id} method="post" action="/admin/do/trip-band-remove" className="adm-band">
              <input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="bandId" value={b.id} />
              <span><b>{b.label}</b> · أصغر من {b.under_age === 1 ? 'سنة' : b.under_age === 2 ? 'سنتين' : `${b.under_age} ${b.under_age > 10 ? 'سنة' : 'سنوات'}`} · {money(b.price_no_visa)} / {money(b.price_with_visa)} ريال · {b.takes_seat ? 'له مقعد' : 'بدون مقعد'}</span>
              <button className="back danger" type="submit">حذف</button>
            </form>
          ))}
          <form method="post" action="/admin/do/trip-band" className="adm-form" style={{ padding: 0 }}>
            <input type="hidden" name="tripId" value={trip.id} />
            <div className="adm-grid">
              <label className="f">اسم الفئة<input name="label" type="text" placeholder="رضيع، طفل…" required /></label>
              <label className="f">أصغر من (سنة)<input name="under_age" type="text" inputMode="numeric" dir="ltr" placeholder="2" required /></label>
              <label className="f">بدون تأشيرة (ريال)<input name="price_no_visa" type="text" inputMode="numeric" dir="ltr" required /></label>
              <label className="f">مع التأشيرة (ريال)<input name="price_with_visa" type="text" inputMode="numeric" dir="ltr" required /></label>
            </div>
            <label className="adm-check"><input type="checkbox" name="takes_seat" value="1" defaultChecked /> يأخذ مقعدًا في الباص</label>
            <button className="back" type="submit">إضافة الفئة</button>
          </form>
        </section>
      )}

      {trip && (
        <form method="post" action="/admin/do/trip-group" className="adm-form" style={{ marginTop: 18 }} id="group">
          <h2>خصم المجموعات <small>اختياري</small></h2>
          <p className="reg-hint">يُطبَّق وحده عند الحجز: من عدد معيّن من الأفراد الذين يأخذون مقعدًا، يُخصم مبلغ ثابت عن كل فرد. لا يُجمع مع كوبون؛ يأخذ الحجز الأكبر منهما.</p>
          <input type="hidden" name="tripId" value={trip.id} />
          <input type="hidden" name="back" value={`/admin/trips/${trip.id}`} />
          <label className="adm-check"><input type="checkbox" name="on" value="1" defaultChecked={!!trip.group_min} /> تفعيل خصم المجموعات لهذه الرحلة</label>
          <div className="adm-grid">
            <label className="f">من عدد (أفراد)<input name="min" type="text" inputMode="numeric" dir="ltr" defaultValue={trip.group_min ?? 3} /></label>
            <label className="f">الخصم لكل فرد (ريال)<input name="off" type="text" inputMode="numeric" dir="ltr" defaultValue={trip.group_off ?? 50} /></label>
          </div>
          <button className="back" type="submit">حفظ خصم المجموعات</button>
        </form>
      )}
    </main>
  )
}
