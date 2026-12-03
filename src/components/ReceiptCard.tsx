import { Paper } from '@/components/papers/Paper'
import { roomLabel } from '@/lib/admin'
import { dateRange, money } from '@/lib/format'
import { verifyUrl } from '@/lib/qr'
import type { Receipt } from '@/lib/receipts'
import type { RoomType } from '@/lib/rules'
import { amountInWords } from '@/lib/tafqeet'
import { qatarDate } from '@/lib/trips'

/** One line of the voucher: the Arabic label, its English twin, and what was written in. */
function Line({ ar, en, children }: { ar: string; en: string; children: React.ReactNode }) {
  return <div className="v-line"><dt><b>{ar}</b><small dir="ltr">{en}</small></dt><dd>{children}</dd></div>
}

/**
 * The payment receipt, laid out like the office's printed receipt book («سند قبض»): bilingual lines,
 * the amount boxed and in words, the campaign's terms, and the two signatures.
 */
export function ReceiptCard({ r, settings }: { r: Receipt; settings: Record<string, string | undefined> }) {
  return (
    <Paper title="سند قبض · Receipt Voucher" number={r.number} date={qatarDate(new Date(r.decided_at))} verify={verifyUrl('r', r.payment_id)} settings={settings}
      sign={[{ label: 'توقيع المحاسب · Accountant', name: r.staff_name }, { label: 'توقيع المستلم · Receiver', name: null }]}>
      <div className="voucher">
        <div className="v-amount"><small>المبلغ · Amount</small><b>{money(r.amount)}</b><span>ريال قطري · QR</span></div>
        <dl className="v-lines">
          <Line ar="وصلنا من السيد / السادة" en="Received from Mr. / Ms.">{r.lead_name}</Line>
          <Line ar="مبلغ وقدره (ريال قطري)" en="The sum of (QR)">فقط {amountInWords(r.amount)} ريال قطري لا غير</Line>
          <Line ar="نقدًا / تحويل" en="Cash / Transfer">{r.method === 'cash' ? 'نقدًا · Cash' : 'تحويل فورًا · Fawran transfer'}</Line>
          {r.service !== 'visa_only' && <Line ar="نوع الغرفة" en="Room type">{r.room_type ? roomLabel(r.room_type as RoomType) : 'تُحدَّد لاحقًا'} · عدد المقاعد {r.seats}</Line>}
          <Line ar="وذلك عن" en="Being for">{r.trip_name} · {dateRange(r.depart_date, r.return_date)} · حجز <span dir="ltr" className="nowrap">{r.booking_number}</span></Line>
          {r.total != null && <Line ar="المتبقي" en="Due amount">{r.remaining === 0 ? 'لا شيء · سُدِّد كاملًا' : `${money(r.remaining!)} ريال`} <small className="v-sub">(الإجمالي {money(r.total)} · المدفوع حتى الآن {money(r.paid_so_far)})</small></Line>}
          <Line ar="ملاحظات" en="Notes">{r.note ?? ''}</Line>
        </dl>
        <div className="v-terms">
          <p>المبلغ المدفوع لا يُرد لأي سبب. <span dir="ltr">Fees once paid will not be refunded.</span></p>
          <p>في حال التأخر عن موعد الرحلة فإن الحملة غير ملزمة برد المبلغ المدفوع. <span dir="ltr">If the participant is late for the scheduled trip, the organizer shall not be liable to issue a refund.</span></p>
          <p>يُرجى مراجعة جميع البيانات قبل مغادرة المكتب. <span dir="ltr">Please review all data before leaving the office.</span></p>
        </div>
      </div>
    </Paper>
  )
}
