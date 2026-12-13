import Link from 'next/link'
import { Field, Section } from '@/components/form/Form'
import { AdmIcon } from '@/components/AdmIcon'
import { genderLabel, missingFields } from '@/lib/format'
import { StaffDocUpload } from '@/components/StaffDocUpload'
import { notFound } from 'next/navigation'
import { getBookingDetail, markSeen, roomLabel, serviceLabel, statusLabel } from '@/lib/admin'
import { KIND_NAMES, documentsFor, requiredKinds } from '@/lib/documents'
import { getDb } from '@/lib/env'
import { dateRange, dayLabel, money, qatarStamp } from '@/lib/format'
import { getTemplates, renderTemplate, whatsappLink } from '@/lib/messages'
import { bookingActivity } from '@/lib/activity'
import { VISA_NAMES, VISA_STATUSES, tripProgress } from '@/lib/pipeline'
import { Steps } from '@/components/Steps'
import { ageOn, passportOk } from '@/lib/rules'
import { PROBLEM_NAMES, visaChecks, visaNeed } from '@/lib/visa'
import VisaAutoRead from '@/components/VisaAutoRead'
import type { DocumentKind } from '@/lib/documents'
import { requireStaff } from '@/lib/session'
import { ORIGINAL_NAMES, originalsReceipt, type OriginalKind } from '@/lib/papers'
import { verifyUrl } from '@/lib/qr'
import { bookingContracts } from '@/lib/contracts'
import { groupReview } from '@/lib/discounts'
import { pendingCredit } from '@/lib/referrals'
import { getPriceTable, getSettings, getTrip, qatarDate } from '@/lib/trips'
import { CLAIM_WORDS, claimsForBooking } from '@/lib/claims'
import { DeviceMarks } from '@/components/DeviceMarks'
import { deviceStatus } from '@/lib/device'

export const dynamic = 'force-dynamic'
const MONEY_LOG = ['booking.refund', 'booking.payment', 'booking.amount', 'booking.paid', 'payment.confirmed', 'payment.rejected', 'payment.submitted']
const DONE: Record<string, string> = { coupon: 'طُبّق كود الخصم على الحجز.', credit: 'خُصم رصيد «ادعُ أهلك» من الحجز.', 'signed-out': 'خرجت كل الأجهزة من حجز المعتمر، وتوقفت تنبيهاتها. يدخل من جديد ببطاقته وجواله.', regroup: 'أُعيد حساب خصم المجموعة.', reopen: 'أُعيد فتح الحجز بمهلة دفع جديدة.', note: 'حُفظت الملاحظة.', companion: 'أُضيف المرافق وعُدِّل إجمالي الحجز.', 'companion-removed': 'حُذف المرافق وعُدِّل إجمالي الحجز.', visa: 'تم تحديث حالة التأشيرة.', unlocked: 'فُتح دخول المعتمر، ويستطيع الدخول الآن.', pilgrim: 'تم حفظ بيانات المعتمر.', payment: 'تم تسجيل الدفعة.', doc: 'تم تحديث حالة المستند.', room: 'تم تحديد الغرفة.', paid: 'تم تأكيد الدفع.', amount: 'تم تعديل المبلغ.', cancelled: 'تم إلغاء الحجز.', 'visa-match': 'التأشيرة مطابقة، وقُبلت صورتها.', 'visa-mismatch': 'سُجّلت التأشيرة غير مطابقة، والأسباب ظاهرة عند صورتها.', refund: 'سُجّل الاسترداد.', 'originals-in': 'سُجّل استلام المستندات الأصلية.', 'originals-out': 'سُجّل تسليم المستند لصاحبه.', 'claim-accepted': 'اعتُمد الإيصال.', 'claim-rejected': 'رُفض الإيصال، وعاد الحجز بانتظار الدفع.' }
const ERRORS: Record<string, string> = {
  'visa-visa_no': 'لتسجيل «صدرت» اكتب رقم التأشيرة، لمعتمر واحد في كل مرة. للمجموعة استخدم مركز التأشيرات.',
  'visa-forbidden': 'ليست لديك صلاحية هذه الخطوة في التأشيرات. يمنحها المدير من صفحة الموظفين.',
  'visa-state': 'لا يمكن هذا التغيير: الطلب قُدِّم أو صدر. راجع مركز التأشيرات.', 'visa-locked': 'شخص آخر يقدّم هذا الطلب الآن.',
  'visa-no_visa': 'هذا الحجز بدون تأشيرة.', 'visa-same': 'لم يتغير شيء.',
  not_sure: 'علِّم على «متأكد» لحذف الحجز.',
  has_payments: 'لا يُحذف حجز سُجّلت عليه دفعة. ألغِه بدلًا من ذلك.',
  has_documents: 'لا يُحذف حجز رُفعت له مستندات. ألغِه بدلًا من ذلك.',
  not_open: 'هذا الحجز لم يعد مفتوحًا للتعديل.',
  no_amount: 'حدّد المبلغ أولًا ثم أكّد الدفع.',
  invalid: 'المبلغ غير صحيح: لا يزيد عن المتبقي ولا يقل عن المدفوع، ومع السبب عند تعديل الإجمالي.',
  doc: 'اكتب سبب عدم وضوح المستند.',
  'doc-changed': 'رُفع ملف جديد بعد فتحك الصفحة، فلم يُعتمد القرار. افتح الملف الجديد وراجعه.', 'visa-changed': 'رُفعت صورة تأشيرة جديدة بعد فتحك الصفحة، فلم تُسجّل المطابقة. راجع الصورة الجديدة.', 'visa-no_image': 'ارفع صورة التأشيرة أولًا ثم طابقها.', 'visa-invalid': 'اكتب تاريخي بداية التأشيرة ونهايتها، والنهاية بعد البداية.', 'visa-not_found': 'المعتمر غير موجود.',
  not_found: 'الحجز غير موجود.',
  note: 'اكتب الملاحظة (حتى 500 حرف).', lead: 'صاحب الحجز لا يُحذف. ألغِ الحجز كله إن لزم.', reason: 'اكتب سبب الحذف.',
  trip_full: 'لا توجد مقاعد كافية في الرحلة لإعادة فتح الحجز.', duplicate_passport: 'أحد جوازات هذا الحجز مسجّل في حجز آخر الآن.',
  has_originals: 'المكتب يحتفظ بمستندات أصلية هنا. سلِّمها لأصحابها أولًا من قسم «المستندات»، ثم احذف.',
  'refund-too_much': 'مبلغ الاسترداد أكبر من المدفوع الباقي على الحجز.', 'refund-invalid': 'اكتب مبلغ الاسترداد رقمًا صحيحًا، وسبب التسوية إن اخترتها.',
  'originals-none': 'اختر مستندًا واحدًا على الأقل.',
  'claim-invalid': 'اكتب سبب رفض الإيصال (حتى 300 حرف).', 'claim-decided': 'هذا الإيصال رُوجع من قبل.', 'claim-not_found': 'الإيصال غير موجود.',
  paid_more: 'المدفوع أكثر من قيمة الحجز بعد الحذف. عدّل المبلغ أو سجّل الاسترداد أولًا.',
  'credit-none': 'لا رصيد «ادعُ أهلك» يمكن خصمه من هذا الحجز الآن.', 'coupon-invalid': 'الكود غير صالح لهذا الحجز.', 'coupon-paid': 'الحجز مدفوع بالكامل، فلا يُطبَّق عليه كود.', 'coupon-closed': 'هذا الحجز ليس قائمًا.',
  'coupon-smaller': 'خصم المجموعة على هذا الحجز أكبر من الكود، فأُبقي.', 'coupon-not_found': 'الحجز غير موجود.',
}

export default async function BookingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string; error?: string; tab?: string; refund?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const detail = await getBookingDetail(db, (await params).id)
  if (!detail) notFound()
  const { booking, pilgrims, payments, paid, remaining } = detail
  // Opening the booking takes the «new» mark off it in the list.
  await markSeen(db, booking.id, new Date())
  const trip = await getTrip(db, booking.trip_id)
  const flash = await searchParams
  // Money is for the owner only: booking staff and supervisors never see amounts or payments.
  const fin = staff.role === 'admin'
  // Results of actions taken on the «الإجراءات» tab come back to it.
  const MANAGE_DONE = ['coupon', 'credit', 'signed-out', 'regroup', 'room', 'unlocked', 'reopen', 'cancelled']
  const tab = flash.tab === 'docs' || (fin && flash.tab === 'pay') || flash.tab === 'log' || flash.tab === 'manage' ? flash.tab
    : (flash.done && MANAGE_DONE.includes(flash.done)) || (flash.error ?? '').startsWith('coupon-') || flash.error === 'credit-none' || flash.error === 'not_sure' ? 'manage' : 'info'
  const activity = tab === 'log' ? (await bookingActivity(db, booking.id)).filter((e) => fin || !MONEY_LOG.includes(e.action)) : []
  const docs = await documentsFor(db, booking.id)
  const checks = await visaChecks(db, booking.id)
  /** The papers shown for one pilgrim: their own, plus the visa image when they travel on a visa. */
  const kindsFor = (p: { resident: number; nationality: string }): DocumentKind[] => {
    const need = visaNeed(booking.service, p.nationality)
    return [...requiredKinds(!!p.resident, need === 'own'), ...(need === 'campaign' ? ['visa' as const] : [])]
  }
  const progress = (await tripProgress(db, booking.trip_id)).filter((r) => r.booking_id === booking.id)
  const places = await db.all<{ id: string; visa_status: string; bus_no: number | null; room: string | null; hotel: string | null; madinah_room: string | null; madinah_hotel: string | null }>(
    `SELECT p.id, p.visa_status, p.bus_no, r.label AS room, h.name AS hotel, mr.label AS madinah_room, mh.name AS madinah_hotel
     FROM pilgrims p LEFT JOIN rooms r ON r.id = p.room_id LEFT JOIN hotels h ON h.id = r.hotel_id
     LEFT JOIN rooms mr ON mr.id = p.madinah_room_id LEFT JOIN hotels mh ON mh.id = mr.hotel_id WHERE p.booking_id = ?`, booking.id)
  // Madinah lines appear once the trip has a hotel there.
  const hasMadinah = !!(await db.first(`SELECT 1 FROM hotels WHERE trip_id = ? AND city = 'madinah'`, booking.trip_id))
  const rooms = booking.service === 'visa_only' ? [] : (await getPriceTable(db, booking.trip_id)).rooms
  const live = ['pending', 'review', 'paid'].includes(booking.status) && staff.role !== 'supervisor'
  const open = booking.status === 'pending' || booking.status === 'review'
  const canEdit = open && staff.role !== 'supervisor'
  const toReview = docs.filter((d) => d.status !== 'accepted' && d.status !== 'unclear').length
  const missingDocs = pilgrims.reduce((n, p) => n + requiredKinds(!!p.resident, visaNeed(booking.service, p.nationality) === 'own').filter((kind) => !docs.some((d) => d.pilgrim_id === p.id && d.kind === kind)).length, 0)
  const wa = booking.lead_phone ? `https://wa.me/${booking.lead_phone.replace(/\D/g, '')}` : null
  const [templates, settings, devices] = await Promise.all([getTemplates(db), getSettings(db), deviceStatus(db, [booking.id])])
  const refunds = fin && tab === 'pay' ? await db.all<{ id: string; amount: number; method: string; note: string | null; created_at: string; staff_name: string | null }>(
    'SELECT r.id, r.amount, r.method, r.note, r.created_at, s.name AS staff_name FROM refunds r LEFT JOIN staff s ON s.id = r.staff_id WHERE r.booking_id = ? ORDER BY r.created_at, r.rowid', booking.id) : []
  const refunded = fin ? (await db.first<{ n: number }>('SELECT COALESCE(SUM(amount), 0) AS n FROM refunds WHERE booking_id = ?', booking.id))?.n ?? 0 : 0
  const claims = fin && tab === 'pay' ? await claimsForBooking(db, booking.id) : []
  const discountRow = tab === 'manage' ? await db.first<{ kind: 'group' | 'coupon'; amount: number; reason: string }>(`SELECT kind, amount, reason FROM booking_adjustments WHERE booking_id = ? AND kind IN ('group', 'coupon')`, booking.id) : null
  const regroup = tab === 'manage' && fin ? await groupReview(db, booking.id) : null
  const credit = tab === 'manage' && fin ? await pendingCredit(db, booking.id, new Date()) : null
  const originals = tab === 'docs' || tab === 'info' ? (await originalsReceipt(db, booking.id))?.items ?? [] : []
  const contracts = tab === 'info' ? await bookingContracts(db, booking.id) : []
  const held = originals.filter((o) => !o.returned_at)
  // Right after money changes hands, the paper for it is one tap away.
  const lastPay = fin && (flash.done === 'payment' || flash.done === 'paid') ? payments[payments.length - 1] : undefined
  const justRefunded = fin && flash.done === 'refund' && flash.refund && /^[\w-]{8,64}$/.test(flash.refund) ? flash.refund : undefined
  const values: Record<string, string> = {
    'الاسم': booking.lead_name, 'رقم_الحجز': booking.number, 'الرحلة': trip?.name ?? '', 'تاريخ_السفر': trip ? dayLabel(trip.depart_date) : '',
    'المبلغ': booking.amount != null ? money(booking.amount) : '—', 'المدفوع': money(paid), 'المتبقي': remaining != null ? money(remaining) : '—',
    'مكان_التجمع': settings.meeting_point ?? '', 'رقم_المكتب': settings.phone ?? '',
    'رابط_التقييم': settings.review_url ?? '', 'قناة_واتساب': settings.whatsapp_channel ?? '',
  }
  // The review request is offered once the trip is back, and then it comes first.
  const back = !!trip && qatarDate(new Date()) >= trip.return_date
  // A message that carries amounts is the owner's to send.
  const usable = templates.filter((t) => fin || !/\{(المبلغ|المدفوع|المتبقي)\}/.test(t.body))
  const offered = back ? [...usable.filter((t) => t.key === 'review'), ...usable.filter((t) => t.key !== 'review')] : usable.filter((t) => t.key !== 'review')

  return (
    <main className="adm-main">
      <Link className="adm-link adm-back" href="/admin/bookings">→ كل المسجلين</Link>
      <header className="adm-top">
        <div>
          <h1 className="h" dir="ltr" style={{ textAlign: 'right' }}>{booking.number}</h1>
          <p>{serviceLabel(booking.service)}{booking.service === 'visa_only' ? '' : booking.room_type ? ` · غرفة ${roomLabel(booking.room_type)}` : ' · الغرفة لم تُحدَّد'} · {booking.pay_method === 'cash' ? 'نقدًا' : 'فورًا'} · سُجّل {new Date(booking.created_at).toLocaleDateString('ar-QA-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Qatar' })}</p>
        </div>
        <span className={`tag ${booking.status}`}>{booking.status === 'pending' && paid > 0 ? 'دفع عربونًا' : statusLabel(booking.status)}</span>
      </header>
      {flash.done && DONE[flash.done] && <p className="adm-ok" role="status">{DONE[flash.done]}</p>}
      {flash.error && ERRORS[flash.error] && <p className="reg-warn" role="alert">{ERRORS[flash.error]}</p>}
      {lastPay && (
        <div className="paper-prompt" role="status">
          <p><b>أعطِ المعتمر سند القبض.</b> دفعة {money(lastPay.amount)} ريال سُجّلت.</p>
          <div>
            <Link className="btn" href={`/admin/receipts/${lastPay.id}`}>اطبع سند القبض</Link>
            {booking.lead_phone && <a className="back" href={whatsappLink(booking.lead_phone, `السلام عليكم ${booking.lead_name}،\nاستلمنا منكم ${money(lastPay.amount)} ريال لحجز ${booking.number}. جزاكم الله خيرًا.\nسند القبض والتحقق منه: ${verifyUrl('r', lastPay.id)}`)} target="_blank" rel="noreferrer">أرسله على واتساب</a>}
          </div>
        </div>
      )}
      {justRefunded && (
        <div className="paper-prompt" role="status">
          <p><b>سند الصرف جاهز.</b> يوقّع عليه المعتمر عند الاستلام.</p>
          <div><Link className="btn" href={`/admin/refunds/${justRefunded}`}>اطبع سند الصرف</Link></div>
        </div>
      )}

      <section className="adm-summary" aria-label="ملخص الحجز">
        {!fin && <dl className="three">
          <div><dt>الحالة</dt><dd>{booking.status === 'pending' && paid > 0 ? 'دفع عربونًا' : statusLabel(booking.status)}</dd></div>
          <div><dt>الأفراد</dt><dd>{booking.people_count}</dd></div>
          <div><dt>المقاعد</dt><dd>{booking.seats}</dd></div>
        </dl>}
        {fin && <dl className="three">
          <div><dt>الإجمالي</dt><dd>{booking.amount != null ? money(booking.amount) : '—'}</dd></div>
          <div><dt>المدفوع</dt><dd>{money(paid)}</dd></div>
          {refunded > 0 && <div><dt>المسترد</dt><dd>{money(refunded)}</dd></div>}
          <div><dt>المتبقي</dt><dd className={remaining ? 'due' : undefined}>{remaining != null ? money(remaining) : '—'}</dd></div>
        </dl>}
        <p className="reg-hint">{booking.people_count > 1 ? `${booking.people_count} أفراد` : 'فرد واحد'} · {booking.seats} {booking.seats === 1 ? 'مقعد' : 'مقاعد'}{booking.hold_until && paid === 0 ? <> · مهلة الدفع تنتهي {new Date(booking.hold_until).toLocaleString('ar-QA-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })}</> : null}</p>
        {booking.service !== 'visa_only' && <p className="reg-hint"><DeviceMarks status={devices.get(booking.id)} long /></p>}
      </section>
      <nav className="adm-seg" aria-label="أقسام الحجز">
        <Link href={`/admin/bookings/${booking.id}`} replace scroll={false} aria-current={tab === 'info' ? 'page' : undefined}>البيانات</Link>
        <Link href={`/admin/bookings/${booking.id}?tab=docs`} replace scroll={false} aria-current={tab === 'docs' ? 'page' : undefined}>المستندات{toReview + missingDocs > 0 && <b>{toReview + missingDocs}</b>}</Link>
        {fin && <Link href={`/admin/bookings/${booking.id}?tab=pay`} replace scroll={false} aria-current={tab === 'pay' ? 'page' : undefined}>الدفع</Link>}
        {staff.role !== 'supervisor' && <Link href={`/admin/bookings/${booking.id}?tab=manage`} replace scroll={false} aria-current={tab === 'manage' ? 'page' : undefined}>الإجراءات</Link>}
        <Link href={`/admin/bookings/${booking.id}?tab=log`} replace scroll={false} aria-current={tab === 'log' ? 'page' : undefined}>السجل</Link>
      </nav>

      <div className="bk-cols">
      <div className="bk-main">
      {(tab === 'info' || tab === 'docs') && pilgrims.map((p) => (
        <section key={p.id} className="adm-person">
          <h2>{p.name_ar} <small>{p.is_lead ? 'صاحب الحجز' : p.relation}</small>{tab === 'info' && staff.role !== 'supervisor' && <Link className="back sm adm-edit" href={`/admin/pilgrims/${p.id}`}><AdmIcon name="edit" size={16} />تعديل البيانات</Link>}</h2>
          {tab === 'info' && missingFields(p).length > 0 && (
            <p className="adm-missing"><mark>بيانات ناقصة</mark> {missingFields(p).join('، ')}{staff.role !== 'supervisor' && <Link className="back sm" href={`/admin/pilgrims/${p.id}`}>أكملها</Link>}</p>
          )}
          {progress.find((r) => r.pilgrim_id === p.id) && <p className="adm-steps"><Steps p={progress.find((r) => r.pilgrim_id === p.id)!} /></p>}
          {tab === 'info' && <dl>
            <div><dt>بالإنجليزية</dt><dd dir="ltr">{p.name_en || '—'}</dd></div>
            <div><dt>الجنسية</dt><dd>{p.nationality || '—'} · {genderLabel(p.gender)} · {p.resident ? 'مقيم' : <mark>زائر بدون إقامة</mark>}</dd></div>
            <div><dt>الميلاد</dt><dd>{p.birth_date ? <><span dir="ltr">{p.birth_date}</span>{trip ? ` · ${ageOn(p.birth_date, trip.depart_date)} سنة يوم السفر` : ''}</> : '—'}</dd></div>
            {p.qid && <div><dt>البطاقة</dt><dd dir="ltr">{p.qid}</dd></div>}
            <div><dt>الجواز</dt><dd><span dir="ltr">{p.passport_no || '—'}</span> · ينتهي <span dir="ltr">{p.passport_expiry || '—'}</span> {p.passport_warning ? <mark>أقل من 6 أشهر</mark> : null}</dd></div>
            {p.phone && <div><dt>الجوال</dt><dd><span dir="ltr">{p.phone}</span>{p.has_whatsapp ? ' · واتساب' : ''}</dd></div>}
            {p.emergency_name && <div><dt>الطوارئ</dt><dd>{p.emergency_name} · <span dir="ltr">{p.emergency_phone}</span></dd></div>}
            <div><dt>{fin ? 'السعر' : 'المقعد'}</dt><dd>{fin ? (p.price != null ? `${money(p.price)} ريال` : '—') : p.takes_seat ? 'له مقعد' : 'بدون مقعد'}{fin && !p.takes_seat ? ' · بدون مقعد' : ''}{p.needs_assistance ? <> · <mark>يحتاج مساعدة في التنقل</mark></> : null}</dd></div>
            {booking.service !== 'visa_only' && (() => {
              const at = places.find((x) => x.id === p.id)
              const room = (label: string | null | undefined, hotel: string | null | undefined) => label ? <>غرفة <span dir="ltr">{label}</span> · {hotel}</> : <mark>لم يُسكَّن بعد</mark>
              return (
                <>
                  <div><dt>{hasMadinah ? 'السكن في مكة' : 'السكن'}</dt><dd>{room(at?.room, at?.hotel)}</dd></div>
                  {hasMadinah && <div><dt>السكن في المدينة</dt><dd>{room(at?.madinah_room, at?.madinah_hotel)}</dd></div>}
                  <div><dt>الحافلة</dt><dd>{at?.bus_no ? `حافلة ${at.bus_no}` : <mark>لم تُحدَّد بعد</mark>}</dd></div>
                </>
              )
            })()}
          </dl>}
          {tab === 'info' && booking.service !== 'trip' && live && (
            <form method="post" action="/admin/do/visa-set" className="visa-row">
              <input type="hidden" name="pilgrimId" value={p.id} /><input type="hidden" name="back" value={`/admin/bookings/${booking.id}`} />
              <label>التأشيرة
                <select name="status" defaultValue={places.find((x) => x.id === p.id)?.visa_status ?? 'none'}>{VISA_STATUSES.map((v) => <option key={v} value={v}>{VISA_NAMES[v]}</option>)}</select>
              </label>
              <label>رقم التأشيرة <small>لـ«صدرت»</small><input name="visaNo" type="text" dir="ltr" maxLength={30} /></label>
              <button className="back" type="submit">حفظ</button>
            </form>
          )}
          {tab === 'info' && !p.is_lead && canEdit && (
            <details className="adm-menu inline">
              <summary className="adm-link danger">حذف هذا المرافق</summary>
              <div>
                <form method="post" action="/admin/do/companion-remove" className="menu-form">
                  <input type="hidden" name="bookingId" value={booking.id} /><input type="hidden" name="pilgrimId" value={p.id} />
                  <label>سبب الحذف<input name="note" type="text" placeholder="مثل: لن يسافر" required /></label>
                  <p className="reg-hint">يُحرَّر مقعده، وينقص سعره من الإجمالي، وتُحذف مستنداته نهائيًّا.</p>
                  <button className="back danger" type="submit">حذف {p.name_ar}</button>
                </form>
              </div>
            </details>
          )}
          {tab === 'docs' && <div className="adm-docs" id="docs">
            {kindsFor(p).map((kind) => {
              const doc = docs.find((d) => d.pilgrim_id === p.id && d.kind === kind)
              if (!doc) return (
                <div key={kind} className="adm-doc missing">
                  <span>{KIND_NAMES[kind]} <span className="tag">{kind === 'visa' && p.visa_status !== 'issued' && visaNeed(booking.service, p.nationality) === 'campaign' ? 'تُرفع بعد صدورها' : 'لم تُرفع'}</span></span>
                  {staff.role !== 'supervisor' && <span className="adm-doc-actions"><StaffDocUpload pilgrimId={p.id} kind={kind} label="رفع" className="back" /></span>}
                </div>
              )
              return (
                <div key={kind} className="adm-doc">
                  <span>{KIND_NAMES[kind]} <span className={`tag ${doc.status === 'accepted' ? 'paid' : doc.status === 'unclear' ? 'cancelled' : ''}`}>{kind === 'visa' ? (doc.status === 'accepted' ? 'مطابقة' : doc.status === 'unclear' ? 'غير مطابقة' : 'بانتظار المطابقة') : doc.status === 'accepted' ? 'مقبولة' : doc.status === 'unclear' ? 'غير واضحة' : 'للمراجعة'}</span></span>
                  <span className="adm-doc-actions">
                    <a className="back" href={`/admin/documents/${doc.id}`} target="_blank" rel="noreferrer">عرض</a>
                    {staff.role !== 'supervisor' && (
                      <details className="adm-menu">
                        <summary className="back" aria-label={`إجراءات ${KIND_NAMES[kind]}`}>إجراء</summary>
                        <div>
                          {doc.status !== 'accepted' && kind !== 'visa' && (
                            <form method="post" action="/admin/do/doc-accepted">
                              <input type="hidden" name="bookingId" value={booking.id} /><input type="hidden" name="documentId" value={doc.id} /><input type="hidden" name="version" value={doc.created_at} />
                              <button className="menu-item ok" type="submit">قبول المستند<small>الصورة واضحة وصحيحة</small></button>
                            </form>
                          )}
                          <StaffDocUpload pilgrimId={p.id} kind={kind} label="استبدال الصورة" className="menu-item" />
                          <form method="post" action="/admin/do/doc-unclear" className="menu-form">
                            <input type="hidden" name="bookingId" value={booking.id} /><input type="hidden" name="documentId" value={doc.id} /><input type="hidden" name="version" value={doc.created_at} />
                            <label>غير واضحة؟ اكتب السبب<input name="note" type="text" placeholder="مثل: الصورة مقطوعة" required /></label>
                            <button className="back danger" type="submit">طلب صورة أوضح</button>
                          </form>
                        </div>
                      </details>
                    )}
                  </span>
                  {doc.note && <small>{doc.note}</small>}
                  {kind === 'visa' && <VisaMatch p={p} docId={doc.id} docVersion={doc.created_at} check={checks.find((c) => c.pilgrim_id === p.id)} bookingId={booking.id} depart={trip?.depart_date ?? ''} back={trip?.return_date ?? ''} canEdit={staff.role !== 'supervisor'} />}
                </div>
              )
            })}
          </div>}
        </section>
      ))}
      </div>

      <aside className="bk-side">
        {tab === 'info' && (
          <section className="adm-form bk-papers">
            <h2>الأوراق <small>للطباعة أو الإرسال</small></h2>
            <div className="paper-links">
              <Link className="back" href={`/admin/papers/${booking.id}/confirmation`}>تأكيد الحجز</Link>
              {fin && <Link className="back" href={`/admin/papers/${booking.id}/statement`}>كشف الحساب</Link>}
              {fin && (payments.length > 0 || refunded > 0) && <Link className="back" href={`/admin/papers/${booking.id}/vouchers`}>سندات القبض والصرف</Link>}
              {originals.length > 0 && <Link className="back" href={`/admin/papers/${booking.id}/originals`}>إيصال المستندات{held.length > 0 && <b>{held.length}</b>}</Link>}
            </div>
            {contracts.length > 0 && <>
              <h3 className="bk-sub">العقود <small>{contracts.filter((c) => c.accepted_at).length} من {contracts.length} وافقوا</small></h3>
              <div className="paper-links">
                {contracts.map((c) => <Link key={c.pilgrim_id} className="back" href={`/admin/papers/${booking.id}/contract?p=${c.pilgrim_id}`}>عقد {c.name_ar}{c.accepted_at ? ' ✓' : ''}</Link>)}
              </div>
            </>}
            {contracts.length === 0 && booking.service !== 'visa_only' && (
              <p className="reg-hint">العقود تظهر هنا بعد تعبئة «بيانات العقد» للرحلة مرة واحدة.{fin && <> <Link href={`/admin/trips/${booking.trip_id}?tab=contract`}>عبّها الآن</Link></>}</p>
            )}
            {fin && payments.length > 0 && <p className="reg-hint">سند القبض لكل دفعة وسند الصرف لكل استرداد في قسم «الدفع».</p>}
          </section>
        )}
        {tab === 'docs' && (
          <section className="adm-form bk-originals" id="originals">
            <h2>الأصول عند المكتب <small>{held.length ? `${held.length} محفوظ` : 'لا شيء محفوظ'}</small></h2>
            {originals.length > 0 && (
              <ul className="orig-list">
                {originals.map((o) => (
                  <li key={o.id} className={o.returned_at ? 'out' : undefined}>
                    <span><b>{ORIGINAL_NAMES[o.kind]}</b> · {o.name_ar}{o.detail ? ` · ${o.detail}` : ''}<small>{o.returned_at ? `سُلِّم ${o.returned_at.slice(0, 10)}` : `استُلم ${o.received_at.slice(0, 10)}`}</small></span>
                    {!o.returned_at && staff.role !== 'supervisor' && (
                      <form method="post" action="/admin/do/originals-out">
                        <input type="hidden" name="bookingId" value={booking.id} /><input type="hidden" name="originalId" value={o.id} />
                        <button className="back sm" type="submit">سُلِّم لصاحبه</button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {originals.length > 0 && <p className="adm-contact"><Link className="back" href={`/admin/papers/${booking.id}/originals`}>طباعة إيصال الاستلام</Link></p>}
            {staff.role !== 'supervisor' && (
              <details className="bk-orig-in" open={originals.length === 0}>
                <summary className="back">استلام أصول</summary>
                <form method="post" action="/admin/do/originals-in">
                  <input type="hidden" name="bookingId" value={booking.id} />
                  {pilgrims.map((p) => (
                    <fieldset key={p.id} className="orig-person">
                      <legend>{p.name_ar}</legend>
                      <div className="chips">
                        {(Object.keys(ORIGINAL_NAMES) as OriginalKind[]).map((k) => (
                          <label key={k} className="chip-check"><input type="checkbox" name="item" value={`${p.id}:${k}`} /><span>{ORIGINAL_NAMES[k]}</span></label>
                        ))}
                      </div>
                      <label className="f">تفاصيل <small>اختياري، مثل: صورتان، شهادة تطعيم</small><input name={`detail-${p.id}`} type="text" maxLength={120} /></label>
                    </fieldset>
                  ))}
                  <button className="btn" type="submit">تسجيل الاستلام</button>
                </form>
              </details>
            )}
          </section>
        )}
        {tab === 'info' && wa && (
          <section className="adm-form bk-contact">
            <h2>التواصل <small dir="ltr">{booking.lead_phone}</small></h2>
            <p className="bk-quick"><a className="fx-btn primary" href={wa}>واتساب</a><a className="fx-btn" href={`tel:${booking.lead_phone}`}>اتصال</a></p>
            {offered.length > 0 && (
              <details className="bk-wa">
                <summary className="back">رسالة واتساب جاهزة</summary>
                <div className="chips">
                  {offered.map((t) => (
                    <a key={t.key} className={`chip${t.key === 'review' ? ' gold' : ''}`} href={whatsappLink(booking.lead_phone!, renderTemplate(t.body, values))} target="_blank" rel="noreferrer">{t.name}</a>
                  ))}
                </div>
                <p className="reg-hint">يفتح واتساب والرسالة مكتوبة باسم المعتمر وبيانات حجزه. راجعها ثم اضغط إرسال.</p>
              </details>
            )}
          </section>
        )}

      </aside>
      </div>

      {tab === 'manage' && (
        <div className="fx-form bk-manage">
          {(booking.status === 'expired' || booking.status === 'cancelled') && (
            <form method="post" action="/admin/do/reopen">
              <input type="hidden" name="bookingId" value={booking.id} />
              <Section title={booking.status === 'expired' ? 'انتهت مهلة الدفع' : 'الحجز ملغي'} hint="إن دفع المعتمر متأخرًا أو تراجع عن الإلغاء، أعِد فتح الحجز بمهلة جديدة، ما دامت المقاعد متاحة.">
                <div><button className="fx-btn primary" type="submit">إعادة فتح الحجز</button></div>
              </Section>
            </form>
          )}

          {live && (
            <Section title="الغرفة والأفراد" hint="تحديد الغرفة لا يغيّر السعر. إضافة مرافق أو حذفه يعدّل الإجمالي.">
              {rooms.length > 0 && (
                <form method="post" action="/admin/do/room" className="fx-chips-wrap">
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <span className="fx-label">الغرفة</span>
                  <div className="fx-seg">
                    {rooms.map((r) => (
                      <button key={r.room_type} className={`bk-seg${booking.room_type === r.room_type ? ' on' : ''}`} type="submit" name="room" value={r.room_type} aria-pressed={booking.room_type === r.room_type}>{roomLabel(r.room_type)}</button>
                    ))}
                  </div>
                </form>
              )}
              <div className="bk-links">
                <Link className="fx-btn" href={`/admin/bookings/${booking.id}/companion`}>＋ إضافة مرافق</Link>
                {booking.service !== 'visa_only' && <Link className="fx-btn" href={`/admin/rooms?trip=${booking.trip_id}`}>توزيع الغرف والحافلات</Link>}
                {booking.service !== 'visa_only' && <Link className="fx-btn" href={`/admin/cards?booking=${booking.id}`}>بطاقات هذا الحجز</Link>}
              </div>
            </Section>
          )}

          {live && booking.amount != null && (
            <Section title="الخصم" hint="كوبون أو خصم مجموعة، لا يُجمعان: يأخذ الحجز الأكبر.">
              {discountRow
                ? <p className="fx-note">{discountRow.kind === 'group' ? 'خصم المجموعة' : discountRow.reason}{fin ? ` · ${money(-discountRow.amount)} ر.ق` : ''} مطبَّق على هذا الحجز.</p>
                : <p className="fx-note">لا خصم على هذا الحجز.</p>}
              {regroup && (
                <form method="post" action="/admin/do/booking-regroup" className="fx-list-item">
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <span>تغيّر عدد الأفراد: خصم المجموعة الآن {money(regroup.now)} ر.ق، ويستحق {money(regroup.should)} ر.ق.</span>
                  <button className="fx-btn" type="submit">أعد الحساب</button>
                </form>
              )}
              {credit && (
                <form method="post" action="/admin/do/booking-credit" className="fx-list-item">
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <span>لجوال صاحب الحجز رصيد «ادعُ أهلك» {money(credit.amount)} ر.ق لم يُخصم، لأن الحجز لم يأتِ من دخوله بهذا الجوال. تأكّد من صاحب الجوال قبل الخصم.</span>
                  <button className="fx-btn" type="submit">اخصم الرصيد</button>
                </form>
              )}
              {discountRow?.kind !== 'coupon' && (fin ? remaining == null || remaining > 0 : booking.status !== 'paid') && (
                <form method="post" action="/admin/do/booking-coupon" className="fx-row bk-inline">
                  <input type="hidden" name="bookingId" value={booking.id} />
                  <Field label="كود الخصم" size="m"><input name="code" type="text" dir="ltr" autoComplete="off" spellCheck={false} maxLength={24} placeholder="RAJAB100" required style={{ textTransform: 'uppercase' }} /></Field>
                  <div className="bk-inline-btn"><button className="fx-btn" type="submit">تطبيق</button></div>
                </form>
              )}
            </Section>
          )}

          <form method="post" action="/admin/do/code">
            <input type="hidden" name="bookingId" value={booking.id} />
            <Section title="دخول المعتمر" hint="يدخل إلى «حجزي» برقم بطاقته أو جوازه مع جوال أي فرد في الحجز. بعد خمس محاولات خاطئة يُقفل الدخول ربع ساعة.">
              <div><button className="fx-btn" type="submit">فتح الدخول الآن</button></div>
            </Section>
          </form>
          <form method="post" action="/admin/do/signout-all">
            <input type="hidden" name="bookingId" value={booking.id} />
            <Section title="إخراج كل الأجهزة" hint="لجوال ضاع، أو شخص لم يعد له أن يرى الحجز: يخرج كل جهاز دخل إلى «حجزي» وتتوقف تنبيهاته، ويتغيّر رمز رفع المستندات. يدخل المعتمر من جديد ببطاقته وجواله.">
              <div><button className="fx-btn" type="submit">أخرج كل الأجهزة</button></div>
            </Section>
          </form>

          {(live || (fin && payments.length === 0 && docs.length === 0)) && (
            <Section title="منطقة الخطر" hint="خطوات لا يُتراجع عنها بسهولة. تأكد قبل الضغط.">
              {live && (
                <details className="bk-danger">
                  <summary>إلغاء الحجز وتحرير المقاعد</summary>
                  <form method="post" action="/admin/do/cancelled" className="fx-body">
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <Field label="سبب الإلغاء"><input name="note" type="text" required /></Field>
                    <div><button className="fx-btn danger" type="submit">إلغاء الحجز</button></div>
                  </form>
                </details>
              )}
              {fin && payments.length === 0 && docs.length === 0 && (
                <details className="bk-danger">
                  <summary>حذف الحجز نهائيًا</summary>
                  <form method="post" action="/admin/do/booking-delete" className="fx-body">
                    <input type="hidden" name="bookingId" value={booking.id} />
                    <p className="fx-note">للحجز المُدخل بالخطأ أو المكرر فقط. يُمسح الحجز ومن فيه ولا يمكن استرجاعه، ويبقى ذكره في سجل الرحلة. متاح لأن الحجز بلا دفعات ولا مستندات.</p>
                    <label className="check"><input type="checkbox" name="sure" required /><span>متأكد، احذف {booking.number} نهائيًا</span></label>
                    <div><button className="fx-btn danger" type="submit">حذف نهائي</button></div>
                  </form>
                </details>
              )}
            </Section>
          )}
        </div>
      )}

      {tab === 'pay' && claims.length > 0 && (
        <section className="adm-person" id="claims">
          <h2>إيصالات المعتمر</h2>
          <div className="adm-docs">
            {claims.map((c) => (
              <div key={c.id} className={`adm-doc claim-${c.status}`}>
                <span>
                  <span className={`tag ${c.status === 'accepted' ? 'paid' : c.status === 'rejected' ? 'cancelled' : ''}`}>{CLAIM_WORDS.status[c.status]}</span>
                  {' '}{qatarStamp(c.created_at)}
                  {c.amount != null && <> · <b>{money(c.amount)} ريال</b></>}
                  {c.note && <> · {c.note}</>}
                  {c.status !== 'new' && <small> · {c.decided_name ?? ''}{c.decision_note ? ` · ${c.decision_note}` : ''}</small>}
                </span>
                <span className="adm-doc-actions">
                  <a className="back" href={`/admin/claims/${c.id}`} target="_blank" rel="noreferrer">عرض الإيصال</a>
                  {c.status === 'new' && (
                    <details className="adm-menu">
                      <summary className="back" aria-label="إجراءات الإيصال">إجراء</summary>
                      <div>
                        <form method="post" action="/admin/do/claim-accept">
                          <input type="hidden" name="bookingId" value={booking.id} /><input type="hidden" name="claimId" value={c.id} />
                          <button className="menu-item ok" type="submit">اعتمدتُ الدفعة<small>سجّل الدفعة أولًا من «تسجيل دفعة»، فالاعتماد لا يسجّل مالًا</small></button>
                        </form>
                        <form method="post" action="/admin/do/claim-reject" className="menu-form">
                          <input type="hidden" name="bookingId" value={booking.id} /><input type="hidden" name="claimId" value={c.id} />
                          <label className="f">سبب الرفض<input name="note" type="text" maxLength={300} required /></label>
                          <button className="menu-item" type="submit">رفض<small>يعود الحجز بانتظار الدفع</small></button>
                        </form>
                      </div>
                    </details>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
      {tab === 'pay' && payments.length === 0 && <p className="adm-empty">لم تُسجَّل دفعات بعد.</p>}
      {tab === 'pay' && payments.length > 0 && (
        <section className="adm-person">
          <h2>الدفعات</h2>
          <dl>
            {payments.map((p) => (
              <div key={p.id}><dt>{money(p.amount)} ريال</dt><dd>{p.method === 'cash' ? 'نقدًا' : 'فورًا'} · <span dir="ltr">{p.decided_at.slice(0, 10)}</span>{p.staff_name ? ` · ${p.staff_name}` : ''}{p.note ? ` · ${p.note}` : ''} · <Link href={`/admin/receipts/${p.id}`}>سند قبض</Link></dd></div>
            ))}
          </dl>
        </section>
      )}

      {tab === 'pay' && refunds.length > 0 && (
        <section className="adm-person">
          <h2>المبالغ المستردة</h2>
          <dl>
            {refunds.map((r) => (
              <div key={r.id}><dt>{money(r.amount)} ريال</dt><dd>{r.method === 'cash' ? 'نقدًا' : 'تحويل'} · <span dir="ltr">{r.created_at.slice(0, 10)}</span>{r.staff_name ? ` · ${r.staff_name}` : ''}{r.note ? ` · ${r.note}` : ''} · <Link href={`/admin/refunds/${r.id}`}>سند صرف</Link></dd></div>
            ))}
          </dl>
        </section>
      )}
      {tab === 'pay' && fin && paid - refunded > 0 && (
        <details className="adm-form bk-refund">
          <summary>استرداد مبلغ للمعتمر</summary>
          <form method="post" action="/admin/do/refund">
            <input type="hidden" name="bookingId" value={booking.id} />
            <p className="reg-hint">يُطبع للمعتمر سند صرف يوقّع عليه. الحد الأقصى {money(paid - refunded)} ريال.</p>
            <label className="f">المبلغ بالريال<input name="amount" type="text" inputMode="numeric" dir="ltr" required /></label>
            <label className="f">الطريقة<select name="method" defaultValue="transfer"><option value="transfer">تحويل</option><option value="cash">نقدًا</option></select></label>
            <label className="f">السبب<input name="note" type="text" required /></label>
            <fieldset className="f"><legend>أثره على قيمة الحجز</legend>
              <label className="chip-check"><input type="radio" name="effect" value="refund" defaultChecked /><span>رد مبلغ فقط: القيمة كما هي، والمبلغ يصبح مستحقًا مرة أخرى</span></label>
              <label className="chip-check"><input type="radio" name="effect" value="settle" /><span>رد مع تسوية: تنخفض قيمة الحجز بنفس المبلغ (اعتماد صاحب الحملة)</span></label>
            </fieldset>
            <label className="f">سبب التسوية <small>مطلوب عند اختيار التسوية</small><input name="settleReason" type="text" maxLength={200} /></label>
            <button className="back" type="submit">تسجيل الاسترداد</button>
          </form>
        </details>
      )}
      {tab === 'pay' && !canEdit && <p className="reg-hint">{staff.role === 'supervisor' ? 'تسجيل الدفعات من صلاحية موظف الحجز.' : 'هذا الحجز مغلق، لا تُسجَّل عليه دفعات.'}</p>}
      {tab === 'pay' && canEdit && (
        <section className="adm-actions">
          <form method="post" action="/admin/do/payment" className="adm-form">
            <h2>تسجيل دفعة</h2>
            <input type="hidden" name="bookingId" value={booking.id} />
            {remaining == null ? <p className="reg-hint">حدّد المبلغ الإجمالي أولًا.</p> : (
              <>
                <label className="f">المبلغ المستلم بالريال <small>عربون أو الباقي كله ({money(remaining)})</small>
                  <input name="amount" type="text" inputMode="numeric" dir="ltr" defaultValue={remaining} required />
                </label>
                <label className="f">طريقة الدفع
                  <select name="method" defaultValue={booking.pay_method}><option value="fawran">فورًا / تحويل</option><option value="cash">نقدًا</option></select>
                </label>
                <label className="f">ملاحظة <small>اختياري، مثل رقم الإيصال</small><input name="note" type="text" /></label>
                <button className="btn" type="submit">تسجيل الدفعة</button>
              </>
            )}
          </form>
          <form method="post" action="/admin/do/amount" className="adm-form">
            <h2>{booking.amount == null ? 'تحديد المبلغ' : 'تعديل المبلغ (خصم مجموعة مثلًا)'}</h2>
            <input type="hidden" name="bookingId" value={booking.id} />
            <label className="f">المبلغ الإجمالي بالريال<input name="amount" type="text" inputMode="numeric" dir="ltr" defaultValue={booking.amount ?? ''} required /></label>
            <label className="f">السبب<input name="note" type="text" required /></label>
            <button className="back" type="submit">حفظ المبلغ</button>
          </form>
        </section>
      )}
      {tab === 'log' && (
        <>
          {staff.role !== 'supervisor' && (
            <form method="post" action="/admin/do/note" className="adm-form">
              <h2>ملاحظة داخلية <small>لا يراها المعتمر</small></h2>
              <input type="hidden" name="bookingId" value={booking.id} />
              <label className="f"><textarea name="text" rows={2} maxLength={500} placeholder="مثل: اتصل وطلب مهلة حتى آخر الشهر" aria-label="الملاحظة" required /></label>
              <button className="back" type="submit">حفظ الملاحظة</button>
            </form>
          )}
          <ol className="timeline">
            {activity.map((e, i) => (
              <li key={i} className={e.action === 'booking.note' ? 'note' : e.action === 'booking.payment' ? 'pay' : e.action === 'booking.cancelled' || e.action === 'booking.expired' ? 'stop' : undefined}>
                <p>{e.text}</p>
                <small>{e.who ?? (e.action === 'booking.created' ? 'المعتمر' : 'النظام')} · <span dir="ltr">{new Date(Date.parse(e.at) + 3 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')}</span></small>
              </li>
            ))}
          </ol>
        </>
      )}
    </main>
  )
}

/** Staff compare the visa image with the pilgrim's own details and record the result; dates and passport validity are checked by the system. */
function VisaMatch({ p, docId, docVersion, check, bookingId, depart, back, canEdit }: {
  p: { id: string; name_en: string; passport_no: string; passport_expiry: string; nationality: string; birth_date: string }
  docId: string; docVersion: string; check?: Awaited<ReturnType<typeof visaChecks>>[number]; bookingId: string; depart: string; back: string; canEdit: boolean
}) {
  const passportFine = depart ? passportOk(p.passport_expiry, depart) : true
  const points: [string, string, string, number | undefined][] = [
    ['name_ok', 'الاسم في التأشيرة', p.name_en.toUpperCase(), check?.name_ok],
    ['passport_ok', 'رقم الجواز', p.passport_no, check?.passport_ok],
    ['nationality_ok', 'الجنسية', p.nationality, check?.nationality_ok],
    ['birth_ok', 'تاريخ الميلاد', p.birth_date, check?.birth_ok],
    ['umrah_ok', 'نوع التأشيرة', 'عمرة', check?.umrah_ok],
  ]
  return (
    <details className={`visa-match${check ? ` ${check.result}` : ''}`} id={`visa-${p.id}`} open={!check || check.result === 'mismatch'}>
      <summary>
        <b>مطابقة التأشيرة</b>
        <span className={`tag ${check?.result === 'match' ? 'paid' : check ? 'cancelled' : ''}`}>{!check ? 'لم تُطابق بعد' : check.result === 'match' ? 'مطابقة ✓' : 'غير مطابقة'}</span>
      </summary>
      {check?.result === 'mismatch' && <ul className="vm-problems">{check.problems.map((x) => <li key={x}>{PROBLEM_NAMES[x]}</li>)}</ul>}
      {canEdit ? (
        <form method="post" action="/admin/do/visa-check">
          <input type="hidden" name="bookingId" value={bookingId} /><input type="hidden" name="pilgrimId" value={p.id} /><input type="hidden" name="version" value={docVersion} />
          <p className="reg-hint">اقرأ التأشيرة تلقائيًا أو افتح صورتها، وعلِّم على كل بند يطابق بيانات المعتمر.</p>
          <VisaAutoRead docId={docId} pilgrim={{ name_en: p.name_en, passport_no: p.passport_no, nationality: p.nationality, birth_date: p.birth_date }} />
          <div className="vm-points">
            {points.map(([name, label, value, was]) => (
              <label key={name} className="adm-check"><input type="checkbox" name={name} defaultChecked={was === 1} /> <span>{label}</span> <b dir="ltr">{value}</b></label>
            ))}
          </div>
          <div className="vm-dates">
            <label className="f">رقم التأشيرة<input name="visa_no" type="text" dir="ltr" inputMode="numeric" defaultValue={check?.visa_no} /></label>
            <label className="f">صالحة من<input name="valid_from" type="date" dir="ltr" defaultValue={check?.valid_from} required /></label>
            <label className="f">صالحة حتى<input name="valid_until" type="date" dir="ltr" defaultValue={check?.valid_until} required /></label>
          </div>
          <ul className="vm-auto">
            <li>يتحقق النظام أن مدة التأشيرة تغطي الرحلة: {depart ? dateRange(depart, back) : '—'}.</li>
            <li className={passportFine ? 'ok' : 'bad'}>{passportFine ? '✓' : '✗'} الجواز ينتهي في <bdi dir="ltr">{p.passport_expiry}</bdi>: {passportFine ? 'صالح ستة أشهر بعد السفر' : 'أقل من ستة أشهر بعد السفر'}</li>
          </ul>
          <button className="btn" type="submit">حفظ المطابقة</button>
        </form>
      ) : check ? null : <p className="reg-hint">لم تُطابق بعد.</p>}
    </details>
  )
}
