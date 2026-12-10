import { brand } from '@/lib/brand'
import { OfficeMark } from '@/components/papers/Paper'
import { roomLabel } from '@/lib/admin'
import { dateRange, money } from '@/lib/format'
import { qrSvg, verifyUrl } from '@/lib/qr'
import type { Receipt } from '@/lib/receipts'
import type { RoomType } from '@/lib/rules'
import { amountInWords } from '@/lib/tafqeet'
import { qatarDate } from '@/lib/trips'

const real = (v?: string) => !!v && !v.includes('[')

/** One ruled line of the voucher: Arabic label on the right, English on the left, the entry written between. */
function Line({ ar, en, children }: { ar: string; en: string; children?: React.ReactNode }) {
  return (
    <div className="vch-line">
      <span className="vch-ar">{ar}</span>
      <span className="vch-ink">{children}</span>
      <span className="vch-en" dir="ltr">{en}</span>
    </div>
  )
}

/**
 * The payment receipt drawn like a leaf of the office's receipt book («سند قبض»): ruled lines with the
 * entries written in, the amount box in riyals and dirhams, the terms and the two signatures.
 */
export function ReceiptCard({ r, settings }: { r: Receipt; settings: Record<string, string | undefined> }) {
  const [d, m, y] = qatarDate(new Date(r.decided_at)).split('-').reverse()
  return (
    <article className="vch" lang="ar" dir="rtl">
      <header className="vch-top">
        <div className="vch-corner">
        <span className="vch-qr" title="امسح الرمز للتحقق من صحة السند" dangerouslySetInnerHTML={{ __html: qrSvg(verifyUrl('r', r.payment_id)) }} />
        <div className="vch-contact" dir="ltr">
          {real(settings.phone) && <span>Tel: {settings.phone}</span>}
          {real(settings.email) && <span>Email: {settings.email}</span>}
          <span>sirajumrah.com</span>
          <small dir="rtl">امسح الرمز للتحقق من السند</small>
        </div>
        </div>
        <div className="vch-brand">
          <b>{brand(settings).name_ar}</b>
          <span dir="ltr">{brand(settings).name_en}</span>
          {real(settings.license_no) && <small>رقم القيد لدى وزارة الأوقاف: {settings.license_no}</small>}
        </div>
        <img src="/media/emblem.jpg" alt="" width={74} height={78} />
      </header>

      <div className="vch-meta">
        <div className="vch-date"><span>التاريخ</span><span className="vch-ink" dir="ltr">{d} / {m} / {y}</span><span dir="ltr">Date:</span></div>
        <div className="vch-title">
          <span className="vch-pill"><b>سند قبض</b><small dir="ltr">Cash / Transfer Receipt Voucher</small></span>
          <span className="vch-no" dir="ltr">№ {r.number}</span>
        </div>
        <table className="vch-amount">
          <thead><tr><th colSpan={2}><span>المبلغ</span> <span dir="ltr">Amount</span></th></tr></thead>
          <tbody><tr><td className="vch-ink">{money(r.amount)}</td><td className="vch-ink">00</td></tr></tbody>
          <tfoot><tr><td>ريال <small>QR.</small></td><td>درهم <small>Dh.</small></td></tr></tfoot>
        </table>
      </div>

      <div className="vch-box">
        <Line ar="وصلنا من السيد / السادة" en="Received From Mr. / Ms.">{r.lead_name}</Line>
        <Line ar="مبلغ وقدره (ريال قطري)" en="The Sum of (QR)">فقط {amountInWords(r.amount)} ريال قطري لا غير</Line>
        <Line ar={r.method === 'cash' ? 'نقدًا' : 'تحويل فورًا'} en={r.method === 'cash' ? 'Cash' : 'Fawran Transfer'}>{r.note ?? ''}</Line>
        {r.service !== 'visa_only' && (
          <Line ar="نوع الغرفة" en="Room Type">{r.room_type ? roomLabel(r.room_type as RoomType) : 'تُحدَّد لاحقًا'} <span className="vch-gap">عدد المقاعد</span> {r.seats}</Line>
        )}
        <Line ar="وذلك عن" en="Total Amount Being For">{r.trip_name} ({dateRange(r.depart_date, r.return_date)}) · حجز <span dir="ltr" className="vch-nowrap">{r.booking_number}</span></Line>
        <Line ar="المتبقي" en="Due Amount">{r.total == null ? '' : r.remaining === 0 ? 'لا شيء، سُدِّد كاملًا' : `${money(r.remaining!)} ريال من إجمالي ${money(r.total)}`}</Line>
        <Line ar="ملاحظات" en="Notes" />
      </div>

      <footer className="vch-foot">
        <div className="vch-terms">
          <p dir="rtl">المبلغ المدفوع لا يُرد لأي سبب<br />يُرجى مراجعة جميع البيانات قبل مغادرة المكتب</p>
          <p dir="ltr">Fees once paid will not be refunded<br />Please review all data before leaving the office</p>
        </div>
        <div className="vch-signs">
          <div className="vch-sign"><span>توقيع المستلم</span><span className="vch-ink" /><span dir="ltr">Receiver Sign</span></div>
          <p className="vch-pill sm">في حال التأخر عن موعد الرحلة فإن الحملة غير ملزمة برد المبلغ المدفوع<small dir="ltr">If the participant is late for the scheduled trip, the organizer shall not be liable to issue a refund.</small></p>
          <div className="vch-sign"><span>توقيع المحاسب {r.staff_name && <small className="vch-who">({r.staff_name})</small>}</span><span className="vch-ink vch-signed"><OfficeMark settings={settings} /></span><span dir="ltr">Accountant Sign</span></div>
        </div>
      </footer>
    </article>
  )
}
