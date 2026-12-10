import { roomLabel, serviceLabel, statusLabel } from '@/lib/admin'
import { dateRange, money } from '@/lib/format'
import { ORIGINAL_NAMES, type Confirmation, type OriginalItem, type PaperBooking, type PaperTrip, type RefundReceipt, type Statement } from '@/lib/papers'
import { verifyUrl } from '@/lib/qr'
import type { RoomType } from '@/lib/rules'
import { qatarDate } from '@/lib/trips'
import { Facts, Paper, type Settings } from './Paper'

const day = (iso: string) => qatarDate(new Date(iso))
const riyal = (n: number | null | undefined) => (n == null ? '—' : `${money(n)} ريال`)
const voidMark = (status: string) => (status === 'cancelled' ? 'ملغي' : status === 'expired' ? 'منتهي' : undefined)

function tripRows(b: PaperBooking, t: PaperTrip): [string, React.ReactNode][] {
  return [
    ['صاحب الحجز', b.lead_name],
    ['الرحلة', `${t.name} · ${dateRange(t.depart_date, t.return_date)}`],
    ['الخدمة', `${serviceLabel(b.service as never)}${b.service !== 'visa_only' && b.room_type ? ` · غرفة ${roomLabel(b.room_type as RoomType)}` : ''}`],
    ...(b.service !== 'visa_only' && t.hotel ? [['الفندق في مكة', t.hotel] as [string, string]] : []),
  ]
}

/** The first paper a pilgrim gets: their booking, who travels, and (for the owner and the pilgrim) the money. */
export function ConfirmationPaper({ c, settings, withMoney }: { c: Confirmation; settings: Settings; withMoney: boolean }) {
  const { booking: b, trip: t } = c
  return (
    <Paper title="تأكيد حجز" number={b.number} date={day(b.created_at)} verify={verifyUrl('c', b.id)} settings={settings} void={voidMark(b.status)}>
      <Facts rows={[...tripRows(b, t), ['حالة الحجز', statusLabel(b.status as never)], ['عدد الأفراد', `${b.people_count}${b.service !== 'visa_only' ? ` · ${b.seats} مقعد` : ''}`]]} />
      <table className="paper-table stack">
        <thead><tr><th>#</th><th>الاسم</th><th>الجنسية</th><th>رقم الجواز</th>{withMoney && <th>السعر</th>}</tr></thead>
        <tbody>
          {c.people.map((p, i) => (
            <tr key={i}>
              <td className="n">{i + 1}</td>
              <td className="lead"><b>{p.name_ar}</b>{p.name_en && <small dir="ltr">{p.name_en}</small>}<small>{p.is_lead ? 'صاحب الحجز' : p.relation ?? 'مرافق'}{!p.takes_seat && b.service !== 'visa_only' ? ' · بدون مقعد' : ''}</small></td>
              <td data-label="الجنسية">{p.nationality || '—'}</td>
              <td data-label="رقم الجواز"><bdi dir="ltr">{p.passport_no || '—'}</bdi></td>
              {withMoney && <td data-label="السعر">{riyal(p.price)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {withMoney && (
        <table className="paper-sum">
          <tbody>
            <tr><th>إجمالي الحجز</th><td>{c.total == null ? 'يُؤكَّد عند التواصل' : riyal(c.total)}</td></tr>
            <tr><th>المدفوع</th><td>{riyal(c.paid)}</td></tr>
            {c.refunded > 0 && <tr><th>المسترد</th><td>{riyal(c.refunded)}</td></tr>}
            {c.remaining != null && <tr className="strong"><th>المتبقي</th><td>{c.remaining === 0 ? 'لا شيء · سُدِّد كاملًا' : riyal(c.remaining)}</td></tr>}
          </tbody>
        </table>
      )}
      {withMoney && b.hold_until && c.paid === 0 && b.status === 'pending' && <p className="paper-note">المقعد محجوز حتى <b dir="ltr">{day(b.hold_until)}</b>، ويُثبَّت بدفع العربون.</p>}
      <p className="paper-note">تتابع الحجز وترفع المستندات من «متابعة حجزي» على sirajumrah.com برقم البطاقة أو الجواز مع رقم الجوال. تسري شروط الحملة وسياسة الإلغاء المنشورة على الموقع.</p>
    </Paper>
  )
}

/** Every payment and refund on the booking, with the balance. */
export function StatementPaper({ s, settings }: { s: Statement; settings: Settings }) {
  const { booking: b, trip: t } = s
  let balance = 0
  return (
    <Paper title="كشف حساب" number={b.number} date={qatarDate(new Date())} verify={verifyUrl('s', b.id)} settings={settings} void={voidMark(b.status)}>
      <Facts rows={[...tripRows(b, t), ['إجمالي الحجز', s.total == null ? 'يُؤكَّد عند التواصل' : riyal(s.total)]]} />
      <table className="paper-table stack">
        <thead><tr><th>التاريخ</th><th>البيان</th><th>رقم الإيصال</th><th>المبلغ</th><th>الرصيد المدفوع</th></tr></thead>
        <tbody>
          {s.entries.length === 0 && <tr><td colSpan={5} className="empty">لا توجد دفعات بعد.</td></tr>}
          {s.entries.map((e) => {
            balance += e.kind === 'payment' ? e.amount : -e.amount
            return (
              <tr key={e.id} className={e.kind}>
                <td data-label="التاريخ"><bdi dir="ltr">{day(e.at)}</bdi></td>
                <td className="lead">{e.kind === 'payment' ? `دفعة ${e.method === 'cash' ? 'نقدًا' : 'تحويل (فورًا)'}` : `استرداد ${e.method === 'cash' ? 'نقدًا' : 'بتحويل'}`}{e.note && <small>{e.note}</small>}</td>
                <td data-label="رقم الإيصال"><bdi dir="ltr">{e.number}</bdi></td>
                <td data-label="المبلغ">{e.kind === 'refund' ? '−' : ''}{riyal(e.amount)}</td>
                <td data-label="الرصيد المدفوع">{riyal(balance)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <table className="paper-sum">
        <tbody>
          {s.adjustments.length > 0 && s.original != null && <>
            <tr><th>قيمة الحجز الأصلية</th><td>{riyal(s.original)}</td></tr>
            {s.adjustments.map((a) => <tr key={a.id}><th>{a.kind === 'settlement' ? 'تسوية' : a.kind === 'group' ? 'خصم مجموعة' : a.kind === 'coupon' ? (a.reason.startsWith('دعوة') ? 'خصم دعوة' : 'كوبون') : a.kind === 'referral' ? 'رصيد دعوة' : 'تعديل القيمة'} <small>{a.reason}</small></th><td>{a.amount < 0 ? '−' : '+'}{riyal(Math.abs(a.amount))}</td></tr>)}
            {s.total != null && <tr><th>قيمة الحجز النهائية</th><td>{riyal(s.total)}</td></tr>}
          </>}
          <tr><th>مجموع المدفوع</th><td>{riyal(s.paid)}</td></tr>
          {s.refunded > 0 && <><tr><th>مجموع المسترد</th><td>{riyal(s.refunded)}</td></tr><tr><th>صافي التحصيل</th><td>{riyal(s.net)}</td></tr></>}
          {s.remaining != null && b.status !== 'cancelled' && <tr className="strong"><th>المتبقي</th><td>{s.remaining === 0 ? 'لا شيء · سُدِّد كاملًا' : riyal(s.remaining)}</td></tr>}
        </tbody>
      </table>
    </Paper>
  )
}

export function RefundPaper({ r, settings }: { r: RefundReceipt; settings: Settings }) {
  return (
    <Paper title="إيصال استرداد" number={r.number} date={day(r.at)} verify={verifyUrl('f', r.id)} settings={settings} sign={{ label: 'سلّمه', name: r.staff_name }}>
      <Facts rows={[
        ['دفعنا إلى', r.lead_name],
        ['مبلغًا وقدره', <span key="a" className="big">{riyal(r.amount)} قطري</span>],
        ['طريقة الرد', r.method === 'cash' ? 'نقدًا' : 'تحويل بنكي'],
        ['وذلك عن', <>استرداد من حجز <span dir="ltr">{r.booking_number}</span> · {r.trip_name} · {dateRange(r.depart_date, r.return_date)}</>],
        ...(r.note ? [['ملاحظة', r.note] as [string, string]] : []),
      ]} />
      <table className="paper-sum">
        <tbody>
          <tr><th>مجموع ما دُفع للحجز</th><td>{riyal(r.paid)}</td></tr>
          <tr><th>مجموع المسترد حتى هذا الإيصال</th><td>{riyal(r.refunded_so_far)}</td></tr>
        </tbody>
      </table>
      <div className="paper-sign two"><div><small>توقيع المستلم</small><span className="sign-line" /></div></div>
    </Paper>
  )
}

export function OriginalsPaper({ o, settings }: { o: { booking: PaperBooking; trip: PaperTrip; items: OriginalItem[]; held: number }; settings: Settings }) {
  const { booking: b, trip: t } = o
  const first = o.items.reduce<string | null>((m, i) => (!m || i.received_at < m ? i.received_at : m), null)
  return (
    <Paper title="إيصال استلام مستندات" number={b.number} date={first ? day(first) : qatarDate(new Date())} verify={verifyUrl('o', b.id)} settings={settings} sign={{ label: 'استلمها', name: o.items[0]?.received_by ?? null }}>
      <Facts rows={tripRows(b, t)} />
      <table className="paper-table stack">
        <thead><tr><th>#</th><th>صاحب المستند</th><th>المستند</th><th>استُلم</th><th>سُلِّم</th></tr></thead>
        <tbody>
          {o.items.length === 0 && <tr><td colSpan={5} className="empty">لا توجد مستندات أصلية لدى المكتب.</td></tr>}
          {o.items.map((i, n) => (
            <tr key={i.id} className={i.returned_at ? 'back' : ''}>
              <td className="n">{n + 1}</td><td className="lead"><b>{i.name_ar}</b></td>
              <td data-label="المستند">{ORIGINAL_NAMES[i.kind]}{i.detail && <small>{i.detail}</small>}</td>
              <td data-label="استُلم"><bdi dir="ltr">{day(i.received_at)}</bdi></td>
              <td data-label="سُلِّم">{i.returned_at ? <span dir="ltr">{day(i.returned_at)}</span> : <span className="held">لدى المكتب</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="paper-note">{o.held ? `لدى المكتب ${o.held} من المستندات أعلاه، وتُسلَّم لأصحابها بإبراز هذا الإيصال.` : 'سُلِّمت جميع المستندات لأصحابها.'}</p>
      <div className="paper-sign two"><div><small>توقيع صاحب المستندات</small><span className="sign-line" /></div></div>
    </Paper>
  )
}
