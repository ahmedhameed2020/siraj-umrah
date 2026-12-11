import { brand } from '@/lib/brand'
import { OfficeMark } from '@/components/papers/Paper'
import { roomLabel } from '@/lib/admin'
import { dateRange, money } from '@/lib/format'
import type { RefundReceipt } from '@/lib/papers'
import { qrSvg, verifyUrl } from '@/lib/qr'
import type { Receipt } from '@/lib/receipts'
import type { RoomType } from '@/lib/rules'
import { amountInWords } from '@/lib/tafqeet'
import { qatarDate } from '@/lib/trips'

type Settings = Record<string, string | undefined>
const real = (v?: string) => !!v && !v.includes('[')
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩'
const arabicDigits = (s: string) => s.replace(/\d/g, (d) => AR_DIGITS[Number(d)])
/** The campaign's numbers as set in the settings page, in the order the printed vouchers list them. */
const phones = (s: Settings) => [s.phone, s.phone_2, s.phone_4, s.phone_3].filter((p): p is string => real(p))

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

/** A tick box as printed on the voucher, ticked when it is the way the money moved. */
function Tick({ ar, en, on }: { ar: string; en: string; on: boolean }) {
  return <span className={on ? 'vch-tick on' : 'vch-tick'}><i aria-hidden="true">{on ? '✓' : ''}</i>{ar} <small dir="ltr">{en}</small></span>
}

/**
 * A leaf of the campaign's voucher book (Dec 2026 design): the bilingual letterhead with the four numbers, the
 * titled amount band, the rounded box of ruled lines and the three signatures. Receipts and payments share it.
 */
function Voucher({ kind, number, at, amount, verify, settings, signer, children, after }: {
  kind: 'receipt' | 'payment'; number: string; at: string; amount: number; verify: string; settings: Settings
  signer: string | null; children: React.ReactNode; after?: React.ReactNode
}) {
  const [d, m, y] = qatarDate(new Date(at)).split('-').reverse()
  const b = brand(settings)
  const nums = phones(settings)
  const rows = [nums.slice(0, 2), nums.slice(2, 4)].filter((r) => r.length)
  return (
    <article className={`vch vch-${kind}`} lang="ar" dir="rtl">
      <header className="vch-top">
        <div className="vch-head ar">
          <b className="vch-name">{b.name_ar}</b>
          {rows.map((r, i) => (
            <div key={i} className="vch-phones"><span>{i === 0 ? 'جوال :' : ''}</span>{r.map((p) => <span key={p} className="vch-num">{arabicDigits(p)}</span>)}</div>
          ))}
          {real(settings.office_address) && <p className="vch-addr">{settings.office_address}</p>}
          {real(settings.license_no) && <small>رقم القيد لدى وزارة الأوقاف: {settings.license_no}</small>}
        </div>
        <div className="vch-logo">
          <img src="/media/emblem.jpg" alt="" width={96} height={101} />
          {real(settings.email) && <span dir="ltr">Email : {settings.email}</span>}
        </div>
        <div className="vch-head en" dir="ltr">
          <b className="vch-name">{b.name_en}</b>
          {rows.map((r, i) => (
            <div key={i} className="vch-phones"><span>{i === 0 ? 'Mob :' : ''}</span>{r.map((p) => <span key={p}>{p}</span>)}</div>
          ))}
          <span className="vch-site">sirajumrah.com</span>
        </div>
      </header>

      <div className="vch-band">
        <div className="vch-title">
          <b>{kind === 'receipt' ? 'سند قبض' : 'سند صرف'}</b>
          <span dir="ltr">{kind === 'receipt' ? 'Receipt Voucher' : 'Payment Voucher'}</span>
        </div>
        <div className="vch-amount">
          <span className="vch-amount-label"><b>المبلغ</b><span dir="ltr">Amount</span></span>
          <span className="vch-cell"><small>درهـم</small><span className="vch-ink">00</span><small dir="ltr">Dhrms</small></span>
          <span className="vch-cell wide"><small>ريال قطري</small><span className="vch-ink">{money(amount)}</span><small dir="ltr">Qrs.</small></span>
        </div>
      </div>

      <div className="vch-box">
        <div className="vch-meta">
          <div className="vch-date"><span>التاريخ :</span><span className="vch-ink" dir="ltr">{d} / {m} / {y}</span><span dir="ltr">Date</span></div>
          <div className="vch-check">
            <span className="vch-qr" title="امسح الرمز للتحقق من صحة السند" dangerouslySetInnerHTML={{ __html: qrSvg(verify) }} />
            <span className="vch-no" dir="ltr">No : {number}</span>
          </div>
        </div>
        {children}
      </div>
      {after}

      <footer className="vch-signs">
        <div className="vch-sign"><span>المستلم</span><b dir="ltr">Receiver</b><span className="vch-ink" /></div>
        <div className="vch-sign">
          <span>المحاسب {signer && <small className="vch-who">({signer})</small>}</span><b dir="ltr">Accountant</b>
          <span className="vch-ink vch-signed"><OfficeMark settings={settings} /></span>
        </div>
        <div className="vch-sign"><span>المدير</span><b dir="ltr">Manager</b><span className="vch-ink" /></div>
      </footer>
      <p className="vch-verify">امسح الرمز للتحقق من صحة السند · <span dir="ltr">sirajumrah.com</span></p>
    </article>
  )
}

/** The payment receipt («سند قبض») for one confirmed payment, drawn like a leaf of the office's voucher book. */
export function ReceiptCard({ r, settings }: { r: Receipt; settings: Settings }) {
  return (
    <Voucher
      kind="receipt" number={r.number} at={r.decided_at} amount={r.amount} verify={verifyUrl('r', r.payment_id)} settings={settings} signer={r.staff_name}
      after={
        <div className="vch-terms">
          <p dir="rtl">المبلغ المدفوع لا يُرد لأي سبب · يُرجى مراجعة جميع البيانات قبل مغادرة المكتب · في حال التأخر عن موعد الرحلة فإن الحملة غير ملزمة برد المبلغ المدفوع</p>
          <p dir="ltr">Fees once paid will not be refunded · Please review all data before leaving the office · If the participant is late for the scheduled trip, the organizer shall not be liable to issue a refund.</p>
        </div>
      }
    >
      <Line ar="استلمنا من السيد / السادة :" en="Received from Mr. / Messrs">{r.lead_name}</Line>
      <Line ar="مبلغ وقدره (ريال قطري)" en="The Sum of (Qrs.)">فقط {amountInWords(r.amount)} ريال قطري لا غير</Line>
      <div className="vch-line vch-ticks">
        <Tick ar="نقدًا" en="Cash" on={r.method === 'cash'} />
        <Tick ar="تحويل فورًا" en="Fawran Transfer" on={r.method === 'fawran'} />
        <span className="vch-ink">{r.note ?? ''}</span>
      </div>
      {r.service !== 'visa_only' && (
        <Line ar="نوع الغرفة" en="Room Type">{r.room_type ? roomLabel(r.room_type as RoomType) : 'تُحدَّد لاحقًا'} <span className="vch-gap">عدد المقاعد</span> {r.seats}</Line>
      )}
      <Line ar="وذلك عن :" en="Being for">{r.trip_name} ({dateRange(r.depart_date, r.return_date)}) · حجز <span dir="ltr" className="vch-nowrap">{r.booking_number}</span></Line>
      <Line ar="المتبقي" en="Due Amount">{r.total == null ? '' : r.remaining === 0 ? 'لا شيء، سُدِّد كاملًا' : `${money(r.remaining!)} ريال من إجمالي ${money(r.total)}`}</Line>
    </Voucher>
  )
}

/** The payment voucher («سند صرف») for money paid back to a pilgrim: one refund on a booking. */
export function PaymentVoucher({ r, settings }: { r: RefundReceipt; settings: Settings }) {
  return (
    <Voucher kind="payment" number={r.number} at={r.at} amount={r.amount} verify={verifyUrl('f', r.id)} settings={settings} signer={r.staff_name}>
      <Line ar="ادفعوا إلى السيد / السادة :" en="Pay to Mr. / Messrs">{r.lead_name}</Line>
      <Line ar="مبلغ وقدره (ريال قطري)" en="The Sum of (Qrs.)">فقط {amountInWords(r.amount)} ريال قطري لا غير</Line>
      <div className="vch-line vch-ticks">
        <Tick ar="نقدًا" en="Cash" on={r.method === 'cash'} />
        <Tick ar="تحويل بنكي" en="Bank Transfer" on={r.method !== 'cash'} />
        <span className="vch-ink">{r.note ?? ''}</span>
      </div>
      <Line ar="وذلك عن :" en="Being for">استرداد من حجز <span dir="ltr" className="vch-nowrap">{r.booking_number}</span> · {r.trip_name} ({dateRange(r.depart_date, r.return_date)})</Line>
      <Line ar="المدفوع للحجز" en="Paid on Booking">{money(r.paid)} ريال <span className="vch-gap">مجموع المسترد حتى الآن</span> {money(r.refunded_so_far)} ريال</Line>
    </Voucher>
  )
}
