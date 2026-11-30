import { dateRange, money } from '@/lib/format'
import type { Receipt } from '@/lib/receipts'
import { qatarDate } from '@/lib/trips'

/** One receipt, as printed by the office and as the pilgrim keeps it in their wallet. */
export function ReceiptCard({ r, settings }: { r: Receipt; settings: Record<string, string | undefined> }) {
  const date = qatarDate(new Date(r.decided_at))
  const method = r.method === 'cash' ? 'نقدًا' : 'تحويل (فورًا)'
  return (
  <article className="receipt">
    <header>
      <img src="/media/emblem.jpg" alt="" width={70} height={73} />
      <div>
        <h1>حملة سراج الحرمين للعمرة</h1>
        <p>{settings.company_name_ar ?? ''}{settings.license_no && !settings.license_no.includes('[') ? ` · رقم القيد لدى وزارة الأوقاف ${settings.license_no}` : ''}</p>
      </div>
      <div className="receipt-no"><small>إيصال استلام</small><b dir="ltr">{r.number}</b></div>
    </header>
    <dl>
      <div><dt>استلمنا من</dt><dd>{r.lead_name}</dd></div>
      <div><dt>مبلغًا وقدره</dt><dd className="big">{money(r.amount)} ريال قطري</dd></div>
      <div><dt>طريقة الدفع</dt><dd>{method}{r.note ? ` · ${r.note}` : ''}</dd></div>
      <div><dt>وذلك عن</dt><dd>{r.trip_name} · {dateRange(r.depart_date, r.return_date)} · {r.people_count > 1 ? `${r.people_count} أفراد` : 'فرد واحد'} · حجز <span dir="ltr">{r.booking_number}</span></dd></div>
      <div><dt>التاريخ</dt><dd dir="ltr" style={{ textAlign: 'right' }}>{date}</dd></div>
    </dl>
    {r.total != null && (
      <table>
        <tbody>
          <tr><th>إجمالي الحجز</th><td>{money(r.total)} ريال</td></tr>
          <tr><th>المدفوع حتى هذا الإيصال</th><td>{money(r.paid_so_far)} ريال</td></tr>
          <tr><th>المتبقي</th><td>{r.remaining === 0 ? 'لا شيء · سُدِّد كاملًا' : `${money(r.remaining!)} ريال`}</td></tr>
        </tbody>
      </table>
    )}
    <footer>
      <div><small>المستلم</small><b>{r.staff_name ?? '—'}</b></div>
      <div><small>التوقيع والختم</small><span className="sign-line" /></div>
    </footer>
    <p className="receipt-foot">{settings.office_address && !settings.office_address.includes('[') ? `${settings.office_address} · ` : ''}<span dir="ltr">{settings.phone}</span></p>
  </article>
  )
}
