import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb } from '@/lib/env'
import { ROOM_NAMES, dateRange, money } from '@/lib/format'
import { Affix, Chips, Field, Notice, PageHead, PageTabs, Row, Section, Segmented, Switch } from '@/components/form/Form'
import { DateField, SaveBar } from '@/components/form/FormClient'
import { Wizard } from '@/components/form/Wizard'
import { ROOM_TYPES, capacity, type RoomType } from '@/lib/rules'
import { requireStaff } from '@/lib/session'
import { listChildBands } from '@/lib/tripAdmin'
import { defaultDetails, getTripContract, nights, type Stay } from '@/lib/contracts'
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
const DONE: Record<string, string> = { contract: 'حُفظت بيانات العقد، وتظهر الآن في عقود معتمري الرحلة.', group: 'حُفظ خصم المجموعة.', band: 'تم حفظ فئة الأطفال.', 'band-removed': 'حُذفت فئة الأطفال.' }
type Query = Record<string, string | undefined>

export default async function TripPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const [{ id }, q] = await Promise.all([params, searchParams])
  const isNew = id === 'new'
  const trip = isNew ? null : await getTrip(db, id)
  if (!isNew && !trip) notFound()
  const [table, bands, taken, saved] = trip ? await Promise.all([getPriceTable(db, trip.id), listChildBands(db, trip.id), seatsTaken(db, trip.id), getTripContract(db, trip.id)]) : [null, [], 0, null]

  // After a refused save the typed values come back in the address, so nothing is retyped.
  const typed = q.error !== undefined && q.name !== undefined
  const v = (name: string, saved: string | number | null | undefined, fallback = '') => (typed ? q[name] ?? '' : saved == null ? fallback : String(saved))
  const rooms: RoomType[] = typed ? ROOM_TYPES.filter((r) => q[`room_${r}`] === '1') : table ? table.rooms.map((r) => r.room_type) : ['quad']
  const status = v('status', trip?.status === 'full' ? 'open' : trip?.status, 'open')
  const errors = (q.error ?? '').split(',').filter((e) => FIELD_ERRORS[e])
  const bad = (name: string) => (errors.includes(name) ? true : undefined)

  // «معاينة العقد»: the first live booking's lead pilgrim, as the contract will really print.
  const sample = trip && saved ? await db.first<{ booking_id: string; pilgrim_id: string }>(
    `SELECT b.id AS booking_id, p.id AS pilgrim_id FROM bookings b JOIN pilgrims p ON p.booking_id = b.id
     WHERE b.trip_id = ? AND b.service <> 'visa_only' AND b.status NOT IN ('expired', 'cancelled')
     ORDER BY b.created_at, p.is_lead DESC, p.created_at LIMIT 1`, trip.id) : null

  const tab = !trip ? 'info' : q.tab === 'contract' ? 'contract' : q.tab === 'bands' || q.done === 'band' || q.done === 'band-removed' || q.error === 'band' ? 'bands' : q.tab === 'group' || q.done === 'group' || q.error === 'group' ? 'group' : 'info'
  // A refused save opens the step that holds the first field to fix.
  const STEP_OF: Record<string, number> = { name: 0, depart_date: 0, return_date: 0, register_until: 0, hotel: 0, date_taken: 0, price_no_visa: 1, price_with_visa: 1, rooms: 1, buses: 2, seats_per_bus: 2, capacity: 2, hold_hours: 3, pay_timing: 3, status: 3 }
  const firstBadStep = errors.length ? Math.min(...errors.map((e) => STEP_OF[e] ?? 0)) : 0
  const err = (name: string) => (errors.includes(name) ? FIELD_ERRORS[name] : undefined)
  const pill = !trip ? undefined : trip.status === 'open' ? { text: 'مفتوحة للتسجيل' } : trip.status === 'full' ? { text: 'مكتملة', tone: 'warn' as const } : trip.status === 'draft' ? { text: 'مسودة', tone: 'off' as const } : { text: 'مغلقة', tone: 'off' as const }

  return (
    <main className="adm-main">
      <PageHead back={{ href: '/admin/trips', label: 'الرحلات' }} title={trip ? trip.name : 'رحلة جديدة'} pill={pill}
        sub={trip ? `${dateRange(trip.depart_date, trip.return_date)} · ${taken} مقعدًا محجوزًا من ${capacity(trip)}` : 'تظهر في الموقع حين تكون مفتوحة للتسجيل.'}
        actions={trip && <><Link href={`/admin/trips/${trip.id}/schedule`}>جدول الرحلة</Link><Link href={`/admin/bookings?trip=${trip.id}`}>المسجلون</Link></>} />
      {q.done && DONE[q.done] && <Notice tone="ok">{DONE[q.done]}</Notice>}
      {q.error === 'contract' && <Notice tone="bad">تعذّر حفظ بيانات العقد. حاول مرة أخرى.</Notice>}
      {q.error === 'group' && <Notice tone="bad">خصم المجموعة: العدد من 2 إلى 60، والخصم لكل فرد من 1 إلى 10000 ريال.</Notice>}
      {errors.length > 0 && <Notice tone="bad">{errors.map((e) => <p key={e}>{FIELD_ERRORS[e]}</p>)}</Notice>}

      {trip && <PageTabs current={tab} tabs={[
        { id: 'info', label: 'بيانات الرحلة', href: `/admin/trips/${trip.id}` },
        { id: 'bands', label: 'أسعار الأطفال', href: `/admin/trips/${trip.id}?tab=bands`, badge: bands.length ? String(bands.length) : undefined },
        { id: 'group', label: 'خصم المجموعات', href: `/admin/trips/${trip.id}?tab=group`, badge: trip.group_min ? 'مفعّل' : undefined },
        { id: 'contract', label: 'بيانات العقد', href: `/admin/trips/${trip.id}?tab=contract`, badge: saved ? undefined : 'غير معبأة' },
      ]} />}

      {tab === 'info' && (
        <form method="post" action="/admin/do/trip-save">
          <input type="hidden" name="tripId" value={trip?.id ?? ''} />
          <Wizard mode={trip ? 'edit' : 'create'} submitLabel="إضافة الرحلة" start={firstBadStep}
            footer={<SaveBar label="حفظ الرحلة" />}
            steps={[
              { id: 'basics', title: 'الأساسيات', hint: 'ما يراه الناس في صفحة الرحلة وفي الإعلانات.', content: <>
                <Field label="اسم الرحلة" hint="كما يظهر للناس، مثل: عمرة إجازة نصف العام" error={err('name')}>
                  <input name="name" type="text" defaultValue={v('name', trip?.name)} aria-invalid={bad('name')} required />
                </Field>
                <Row>
                  <Field as="div" label="يوم السفر" error={err('depart_date')}><DateField name="depart_date" defaultValue={v('depart_date', trip?.depart_date)} invalid={bad('depart_date')} required /></Field>
                  <Field as="div" label="يوم العودة" error={err('return_date')}><DateField name="return_date" defaultValue={v('return_date', trip?.return_date)} invalid={bad('return_date')} required /></Field>
                  <Field as="div" label="آخر موعد للتسجيل" error={err('register_until')}><DateField name="register_until" defaultValue={v('register_until', trip?.register_until)} invalid={bad('register_until')} required /></Field>
                </Row>
                <Field label="الفندق في مكة" error={err('hotel')}><input name="hotel" type="text" defaultValue={v('hotel', trip?.hotel)} aria-invalid={bad('hotel')} required /></Field>
                <Switch name="visits_madinah" label="تشمل زيارة المدينة المنورة" hint="تظهر في البرنامج وخريطة الرحلة في الإعلانات." defaultChecked={typed ? q.visits_madinah === '1' : trip ? trip.visits_madinah === 1 : true} />
              </> },
              { id: 'price', title: 'السعر والسكن', hint: 'السعر للفرد، شامل النقل والسكن، أيًّا كانت الغرفة.', content: <>
                <Row>
                  <Field label="بدون تأشيرة" size="m" error={err('price_no_visa')}><Affix unit="ر.ق" name="price_no_visa" defaultValue={v('price_no_visa', trip?.price_no_visa)} aria-invalid={bad('price_no_visa')} required /></Field>
                  <Field label="مع التأشيرة" size="m" error={err('price_with_visa')}><Affix unit="ر.ق" name="price_with_visa" defaultValue={v('price_with_visa', trip?.price_with_visa)} aria-invalid={bad('price_with_visa')} required /></Field>
                </Row>
                {trip && <p className="fx-note">تغيير السعر يسري على الحجوزات الجديدة فقط. الحجوزات السابقة تبقى بمبلغها، ويُعدَّل كل حجز من صفحته.</p>}
                <Chips label="الغرف المتاحة" error={err('rooms')} items={ROOM_TYPES.map((r) => ({ name: `room_${r}`, label: ROOM_NAMES[r], defaultChecked: rooms.includes(r) }))} />
              </> },
              { id: 'seats', title: 'المقاعد', hint: 'السعة = الباصات × مقاعد الباص. تُعدَّل كل حافلة وحدها من «التسكين والحافلات».', content: <>
                <Row>
                  <Field label="عدد الباصات" size="s" error={err('buses')}><Affix unit="باص" name="buses" defaultValue={v('buses', trip?.buses, '1')} aria-invalid={bad('buses')} required /></Field>
                  <Field label="مقاعد الباص الواحد" size="s" error={err('seats_per_bus') || err('capacity')}><Affix unit="مقعدًا" name="seats_per_bus" defaultValue={v('seats_per_bus', trip?.seats_per_bus, '49')} aria-invalid={bad('seats_per_bus') || bad('capacity')} required /></Field>
                </Row>
              </> },
              { id: 'pay', title: 'الدفع والنشر', hint: 'متى يدفع المعتمر، وكم يبقى مقعده محجوزًا قبل الدفع، وهل تظهر الرحلة في الموقع.', content: <>
                <Segmented name="hold_hours" label="مهلة الدفع" defaultValue={v('hold_hours', trip ? trip.hold_hours : 48)}
                  options={[{ value: '24', label: 'يوم' }, { value: '48', label: 'يومان' }, { value: '72', label: '3 أيام' }, { value: '168', label: 'أسبوع' }, { value: '', label: 'بلا مهلة' }]} />
                <Segmented name="pay_timing" label="متى يدفع المعتمر؟" defaultValue={v('pay_timing', trip?.pay_timing, 'after')}
                  options={[{ value: 'after', label: 'بعد التأشيرة' }, { value: 'deposit', label: 'عربون ثم الباقي', hint: 'عربون قبل التأشيرة والباقي بعدها' }, { value: 'before', label: 'كاملًا قبلها', hint: 'المبلغ كاملًا قبل تقديم التأشيرة' }]} />
                <Segmented name="status" label="حالة الرحلة" defaultValue={status}
                  options={[{ value: 'draft', label: 'مسودة', hint: 'لا تظهر في الموقع' }, { value: 'open', label: 'مفتوحة للتسجيل' }, { value: 'closed', label: 'مغلقة', hint: 'لا تسجيل جديد' }]} />
              </> },
            ]} />
        </form>
      )}

      {trip && tab === 'bands' && (
        <div className="fx-form">
          <Section id="bands" title="أسعار الأطفال" hint="اختياري. الطفل الأصغر من العمر المحدَّد يوم السفر يدفع سعر فئته. بلا فئات يدفع الجميع السعر الكامل.">
            {bands.length > 0 ? (
              <div className="fx-list">
                {bands.map((b) => (
                  <form key={b.id} method="post" action="/admin/do/trip-band-remove" className="fx-list-item">
                    <input type="hidden" name="tripId" value={trip.id} /><input type="hidden" name="bandId" value={b.id} />
                    <span><b>{b.label}</b><small>أصغر من {b.under_age === 1 ? 'سنة' : b.under_age === 2 ? 'سنتين' : `${b.under_age} ${b.under_age > 10 ? 'سنة' : 'سنوات'}`} · {money(b.price_no_visa)} / {money(b.price_with_visa)} ر.ق · {b.takes_seat ? 'له مقعد' : 'بدون مقعد'}</small></span>
                    <button className="fx-btn danger" type="submit">حذف</button>
                  </form>
                ))}
              </div>
            ) : <p className="fx-note">لا فئات بعد: يدفع الجميع السعر الكامل.</p>}
            <form method="post" action="/admin/do/trip-band" className="fx-sub">
              <b>فئة جديدة</b>
              <input type="hidden" name="tripId" value={trip.id} />
              <Row>
                <Field label="اسم الفئة"><input name="label" type="text" placeholder="رضيع، طفل…" required /></Field>
                <Field label="أصغر من" size="s"><Affix unit="سنة" name="under_age" placeholder="2" required /></Field>
              </Row>
              <Row>
                <Field label="بدون تأشيرة" size="m"><Affix unit="ر.ق" name="price_no_visa" required /></Field>
                <Field label="مع التأشيرة" size="m"><Affix unit="ر.ق" name="price_with_visa" required /></Field>
              </Row>
              <Switch name="takes_seat" label="يأخذ مقعدًا في الباص" defaultChecked />
              <div><button className="fx-btn" type="submit">إضافة الفئة</button></div>
            </form>
          </Section>
        </div>
      )}

      {trip && tab === 'group' && (
        <form method="post" action="/admin/do/trip-group" className="fx-form" id="group">
          <input type="hidden" name="tripId" value={trip.id} />
          <input type="hidden" name="back" value={`/admin/trips/${trip.id}?tab=group`} />
          <Section title="خصم المجموعات" hint="اختياري. يُطبَّق وحده عند الحجز، ولا يُجمع مع كوبون: يأخذ الحجز الأكبر منهما.">
            <Switch name="on" label="تفعيل خصم المجموعات" hint="من عدد معيّن من الأفراد الذين يأخذون مقعدًا، يُخصم مبلغ ثابت عن كل فرد." defaultChecked={!!trip.group_min} />
            <Row>
              <Field label="من عدد" size="s"><Affix unit="أفراد" name="min" defaultValue={trip.group_min ?? 3} /></Field>
              <Field label="الخصم لكل فرد" size="s"><Affix unit="ر.ق" name="off" defaultValue={trip.group_off ?? 50} /></Field>
            </Row>
          </Section>
          <SaveBar label="حفظ خصم المجموعات" />
        </form>
      )}
      {trip && tab === 'contract' && <ContractForm tripId={trip.id} saved={saved} d={saved?.details ?? defaultDetails(trip)} sample={sample} />}
    </main>
  )
}

/** One city's hotel in the contract form. */
function StayFields({ prefix, s }: { prefix: string; s: Stay }) {
  const n = nights(s.from, s.to)
  return <>
    <Row>
      <Field label="اسم الفندق"><input name={`${prefix}_hotel`} type="text" defaultValue={s.hotel} /></Field>
      <Field label="التصنيف" size="m" hint="مثل: نجمتان"><input name={`${prefix}_stars`} type="text" defaultValue={s.stars} /></Field>
    </Row>
    <Row>
      <Field label="البعد عن الحرم" size="m" hint="مثل: 2000 متر"><input name={`${prefix}_distance`} type="text" defaultValue={s.distance} /></Field>
      <Field label="العنوان"><input name={`${prefix}_address`} type="text" defaultValue={s.address} /></Field>
    </Row>
    <Row>
      <Field as="div" label="من تاريخ"><DateField name={`${prefix}_from`} defaultValue={s.from} /></Field>
      <Field as="div" label="إلى تاريخ" hint={n ? `${n} ليلة` : 'تُحسب الليالي تلقائيًا'}><DateField name={`${prefix}_to`} defaultValue={s.to} /></Field>
    </Row>
  </>
}

/** The trip's travel and lodging, filled once and printed on every pilgrim's contract. */
function ContractForm({ tripId, saved, d, sample }: { tripId: string; saved: { updated_at: string } | null; d: ReturnType<typeof defaultDetails>; sample: { booking_id: string; pilgrim_id: string } | null }) {
  return (
    <form method="post" action="/admin/do/trip-contract" className="fx-form" id="contract">
      <input type="hidden" name="tripId" value={tripId} />
      {!saved && <p className="fx-note">لن يظهر العقد للمعتمرين حتى تحفظ هذه البيانات مرة واحدة. الاسم والجنسية والسعر تُؤخذ من كل حجز تلقائيًا. بعد الحفظ يظهر هنا زر «معاينة العقد».</p>}
      {saved && (sample
        ? <p className="fx-note">محفوظة. <Link href={`/admin/papers/${sample.booking_id}/contract?p=${sample.pilgrim_id}`}>معاينة العقد</Link> على أول معتمر في الرحلة، كما سيطبع ويظهر له.</p>
        : <p className="fx-note">محفوظة. تظهر «معاينة العقد» هنا بعد أول حجز في الرحلة.</p>)}
      <Section title="رحلة الذهاب" hint="اترك رقم الرحلة فارغًا إن كان السفر برًّا.">
        <Row>
          <Field as="div" label="تاريخ الذهاب"><DateField name="go_date" defaultValue={d.go.date} /></Field>
          <Field label="التوقيت" size="m" hint="مثل: الرابعة عصرًا"><input name="go_time" type="text" defaultValue={d.go.time} /></Field>
        </Row>
        <Row>
          <Field label="الشركة الناقلة"><input name="go_carrier" type="text" defaultValue={d.go.carrier} /></Field>
          <Field label="رقم الرحلة" size="m"><input name="go_flight_no" type="text" dir="ltr" defaultValue={d.go.flight_no} /></Field>
        </Row>
      </Section>
      <Section title="رحلة العودة">
        <Row>
          <Field as="div" label="تاريخ العودة"><DateField name="back_date" defaultValue={d.back.date} /></Field>
          <Field label="التوقيت" size="m" hint="مثل: السابعة مساءً"><input name="back_time" type="text" defaultValue={d.back.time} /></Field>
        </Row>
        <Row>
          <Field label="الشركة الناقلة"><input name="back_carrier" type="text" defaultValue={d.back.carrier} /></Field>
          <Field label="رقم الرحلة" size="m"><input name="back_flight_no" type="text" dir="ltr" defaultValue={d.back.flight_no} /></Field>
        </Row>
        <Row>
          <Field label="وسيلة السفر" hint="مثل: حافلة سوبر جيت 49 راكبًا"><input name="vehicle" type="text" defaultValue={d.vehicle} /></Field>
          <Field label="التذاكر" size="m" hint="مثل: سياحية"><input name="tickets" type="text" defaultValue={d.tickets} /></Field>
        </Row>
      </Section>
      <Section title="الإقامة في مكة المكرمة"><StayFields prefix="makkah" s={d.makkah} /></Section>
      <Section title="الإقامة في المدينة المنورة">
        <Switch name="madinah_none" label="لا يوجد سكن في المدينة" hint="يُكتب في العقد «لا يوجد»." defaultChecked={!d.madinah} />
        <StayFields prefix="madinah" s={d.madinah ?? { hotel: '', stars: '', distance: '', address: '', from: '', to: '' }} />
      </Section>
      <Section title="ملاحظات" hint="اختياري. تظهر في آخر العقد.">
        <Field label="ملاحظات"><textarea name="notes" rows={3} defaultValue={d.notes} /></Field>
      </Section>
      <SaveBar label="حفظ بيانات العقد" />
    </form>
  )
}
