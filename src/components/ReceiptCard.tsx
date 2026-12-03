import { Facts, Paper } from '@/components/papers/Paper'
import { dateRange, money } from '@/lib/format'
import { verifyUrl } from '@/lib/qr'
import type { Receipt } from '@/lib/receipts'
import { qatarDate } from '@/lib/trips'

/** One payment receipt, as printed by the office and as the pilgrim keeps it in their wallet. */
export function ReceiptCard({ r, settings }: { r: Receipt; settings: Record<string, string | undefined> }) {
  return (
    <Paper title="إيصال استلام" number={r.number} date={qatarDate(new Date(r.decided_at))} verify={verifyUrl('r', r.payment_id)} settings={settings} sign={{ label: 'المستلم', name: r.staff_name }}>
      <Facts rows={[
        ['استلمنا من', r.lead_name],
        ['مبلغًا وقدره', <span key="a" className="big">{money(r.amount)} ريال قطري</span>],
        ['طريقة الدفع', `${r.method === 'cash' ? 'نقدًا' : 'تحويل (فورًا)'}${r.note ? ` · ${r.note}` : ''}`],
        ['وذلك عن', <>{r.trip_name} · {dateRange(r.depart_date, r.return_date)} · {r.people_count > 1 ? `${r.people_count} أفراد` : 'فرد واحد'} · حجز <span dir="ltr">{r.booking_number}</span></>],
      ]} />
      {r.total != null && (
        <table className="paper-sum">
          <tbody>
            <tr><th>إجمالي الحجز</th><td>{money(r.total)} ريال</td></tr>
            <tr><th>المدفوع حتى هذا الإيصال</th><td>{money(r.paid_so_far)} ريال</td></tr>
            <tr className="strong"><th>المتبقي</th><td>{r.remaining === 0 ? 'لا شيء · سُدِّد كاملًا' : `${money(r.remaining!)} ريال`}</td></tr>
          </tbody>
        </table>
      )}
    </Paper>
  )
}
