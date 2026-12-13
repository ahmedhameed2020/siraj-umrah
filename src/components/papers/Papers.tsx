import { roomLabel, serviceLabel, statusLabel } from '@/lib/admin'
import { dateRange, money } from '@/lib/format'
import { ORIGINAL_NAMES, type Confirmation, type OriginalItem, type PaperBooking, type PaperTrip } from '@/lib/papers'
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
