import { brand } from '@/lib/brand'
import { OfficeMark } from '@/components/papers/Paper'
import { roomLabel, serviceLabel } from '@/lib/admin'
import { dateRange, money } from '@/lib/format'
import type { RefundReceipt, Statement } from '@/lib/papers'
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

/** A number as the printed book writes it: «+974» then the eight digits, whatever spacing the settings used. */
const intl = (p: string) => {
  const d = p.replace(/\D/g, '')
  return d.length === 11 && d.startsWith('974') ? `+974 ${d.slice(3)}` : d.length === 8 ? `+974 ${d}` : p.trim()
}
const CAMPAIGN = /[\s-]+umrah\s+campaign$/i

/**
 * The voucher book's letterhead, laid out like the printed book: the Arabic name and numbers on the right,
 * the emblem with the typeset name and the email in the middle, the English name and numbers on the left.
 */
function VoucherHead({ settings }: { settings: Settings }) {
  const b = brand(settings)
  const nums = phones(settings).map(intl)
  const rows = [nums.slice(0, 2), nums.slice(2, 4)].filter((r) => r.length)
  const ar = b.name_ar.split(/\s+/)
  const arLines = ar.length > 2 ? [ar.slice(0, -1).join(' '), ar[ar.length - 1]] : [b.name_ar]
  const big = b.name_en.replace(CAMPAIGN, '').replace(/-/g, ' ').split(/\s+/)
  const enLines = big.length > 2 ? [big.slice(0, 2).join(' '), big.slice(2).join(' ')] : [big.join(' ')]
  const campaign = CAMPAIGN.test(b.name_en) ? 'Umrah Campaign' : null
  return (
    <header className="vch-top">
      <div className="vch-head ar">
        <b className="vch-name">{arLines.map((l, i) => <span key={i}>{l}</span>)}</b>
        <div className="vch-nums">
          {rows.map((r, i) => (
            <div key={i} className="vch-phones"><span>{i === 0 ? 'جوال :' : ''}</span>{r.map((p) => <span key={p} className="vch-num">{arabicDigits(p)}</span>)}</div>
          ))}
        </div>
        {real(settings.office_address) && <p className="vch-addr">{settings.office_address}</p>}
        {real(settings.license_no) && <small>رقم القيد لدى وزارة الأوقاف: {settings.license_no}</small>}
      </div>
      <div className="vch-logo">
        <img src="/media/emblem.jpg" alt="" width={96} height={101} />
        {ar.length > 2
          ? <span className="vch-mark"><small>{ar[0]}</small><b>{ar.slice(1, -1).join(' ')}</b><span><i />{ar[ar.length - 1]}<i /></span></span>
          : <span className="vch-mark"><b>{b.name_ar}</b></span>}
        {real(settings.email) && <span className="vch-mail" dir="ltr">Email : {settings.email}</span>}
      </div>
      <div className="vch-head en" dir="ltr">
        <b className="vch-name">{enLines.map((l, i) => <span key={i}>{l}</span>)}</b>
        {campaign && <span className="vch-campaign">{campaign}</span>}
        <div className="vch-nums">
          {rows.map((r, i) => (
            <div key={i} className="vch-phones"><span>{i === 0 ? 'Mob' : ''}</span>{r.map((p, j) => <span key={p}>{j === 0 ? ': ' : ''}{p}</span>)}</div>
          ))}
        </div>
        <span className="vch-site">sirajumrah.com</span>
      </div>
    </header>
  )
}

/** The titled band: «سند قبض», «سند صرف» or «كشف حساب» in the boxed title, and the amount cells beside it. */
function VoucherBand({ ar, en, children }: { ar: string; en: string; children: React.ReactNode }) {
  return (
    <div className="vch-band">
      <div className="vch-title"><b>{ar}</b><span dir="ltr">{en}</span></div>
      <div className="vch-amount">{children}</div>
    </div>
  )
}

/** The date, the code to scan and the red number at the top of the rounded box. */
function VoucherMeta({ at, number, verify }: { at: string; number: string; verify: string }) {
  const [d, m, y] = qatarDate(new Date(at)).split('-').reverse()
  return (
    <div className="vch-meta">
      <div className="vch-date"><span>التاريخ :</span><span className="vch-ink" dir="ltr">{d} / {m} / {y}</span><span dir="ltr">Date</span></div>
      <div className="vch-check">
        <span className="vch-qr" title="امسح الرمز للتحقق من صحة السند" dangerouslySetInnerHTML={{ __html: qrSvg(verify) }} />
        <span className="vch-no" dir="ltr">No : {number}</span>
      </div>
    </div>
  )
}

/** The three signatures at the foot: receiver, the accountant with the office mark, the manager. */
function VoucherSigns({ settings, signer, first = ['المستلم', 'Receiver'] }: { settings: Settings; signer: string | null; first?: [string, string] }) {
  return (
    <footer className="vch-signs">
      <div className="vch-sign"><span>{first[0]}</span><b dir="ltr">{first[1]}</b><span className="vch-ink" /></div>
      <div className="vch-sign">
        <span>المحاسب {signer && <small className="vch-who">({signer})</small>}</span><b dir="ltr">Accountant</b>
        <span className="vch-ink vch-signed"><OfficeMark settings={settings} /></span>
      </div>
      <div className="vch-sign"><span>المدير</span><b dir="ltr">Manager</b><span className="vch-ink" /></div>
    </footer>
  )
}

/** The amount cells of a single voucher: dirhams left at 00 as on the printed book, riyals written in. */
function AmountCells({ amount }: { amount: number }) {
  return <>
    <span className="vch-amount-label"><b>المبلغ</b><span dir="ltr">Amount</span></span>
    <span className="vch-cell"><small>درهـم</small><span className="vch-ink">00</span><small dir="ltr">Dhrms</small></span>
    <span className="vch-cell wide"><small>ريال قطري</small><span className="vch-ink">{money(amount)}</span><small dir="ltr">Qrs.</small></span>
  </>
}

/**
 * A leaf of the campaign's voucher book (Dec 2026 design): the bilingual letterhead with the four numbers, the
 * titled amount band, the rounded box of ruled lines and the three signatures. Receipts and payments share it.
 */
function Voucher({ kind, number, at, amount, verify, settings, signer, children, after }: {
  kind: 'receipt' | 'payment'; number: string; at: string; amount: number; verify: string; settings: Settings
  signer: string | null; children: React.ReactNode; after?: React.ReactNode
}) {
  return (
    <article className={`vch vch-${kind}`} lang="ar" dir="rtl">
      <VoucherHead settings={settings} />
      <VoucherBand ar={kind === 'receipt' ? 'سند قبض' : 'سند صرف'} en={kind === 'receipt' ? 'Receipt Voucher' : 'Payment Voucher'}>
        <AmountCells amount={amount} />
      </VoucherBand>
      <div className="vch-box">
        <VoucherMeta at={at} number={number} verify={verify} />
        {children}
      </div>
      {after}
      <VoucherSigns settings={settings} signer={signer} />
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

const ADJUSTED: Record<Statement['adjustments'][number]['kind'], string> = { price: 'تعديل القيمة', settlement: 'تسوية', group: 'خصم مجموعة', coupon: 'كوبون', referral: 'رصيد دعوة' }

/**
 * The account statement («كشف حساب») on the voucher book's letterhead: the booking's lines in the rounded box,
 * then a ledger where every payment is a «سند قبض» and every refund a «سند صرف», each with its own number,
 * so the statement and the vouchers in the pilgrim's hand tie up line for line.
 */
export function StatementVoucher({ s, settings, links }: { s: Statement; settings: Settings; links?: 'admin' | 'portal' }) {
  const { booking: b, trip: t } = s
  const cancelled = b.status === 'cancelled' ? 'ملغي' : b.status === 'expired' ? 'منتهي' : undefined
  const href = (kind: 'payment' | 'refund', id: string) => links && `/${links}/${kind === 'payment' ? 'receipts' : 'refunds'}/${id}`
  const due = s.remaining == null || cancelled ? null : s.remaining
  let balance = 0
  return (
    <article className={`vch vch-statement${cancelled ? ' is-void' : ''}`} lang="ar" dir="rtl">
      {cancelled && <span className="paper-void" aria-label={cancelled}>{cancelled}</span>}
      <VoucherHead settings={settings} />
      <VoucherBand ar="كشف حساب" en="Statement of Account">
        <span className="vch-amount-label"><b>الرصيد</b><span dir="ltr">Balance</span></span>
        <span className="vch-cell"><small>صافي المدفوع</small><span className="vch-ink">{money(s.net)}</span><small dir="ltr">Paid (Qrs.)</small></span>
        <span className="vch-cell wide"><small>المتبقي (ريال قطري)</small><span className="vch-ink">{due == null ? '—' : due === 0 ? 'سُدِّد كاملًا' : money(due)}</span><small dir="ltr">Due (Qrs.)</small></span>
      </VoucherBand>

      <div className="vch-box">
        <VoucherMeta at={new Date().toISOString()} number={b.number} verify={verifyUrl('s', b.id)} />
        <Line ar="السيد / السادة :" en="Mr. / Messrs">{b.lead_name}</Line>
        <Line ar="الرحلة :" en="Trip">{t.name} ({dateRange(t.depart_date, t.return_date)})</Line>
        <Line ar="الخدمة :" en="Service">
          {serviceLabel(b.service as never)}{b.service !== 'visa_only' && b.room_type ? ` · غرفة ${roomLabel(b.room_type as RoomType)}` : ''}
          <span className="vch-gap">عدد الأفراد</span> {b.people_count}
        </Line>
        <Line ar="إجمالي الحجز" en="Booking Total">{s.total == null ? 'يُؤكَّد عند التواصل' : `${money(s.total)} ريال قطري`}</Line>

        <table className="vch-ledger">
          <thead>
            <tr>
              <th>التاريخ<small dir="ltr">Date</small></th>
              <th className="what">البيان<small dir="ltr">Particulars</small></th>
              <th>رقم السند<small dir="ltr">Voucher No.</small></th>
              <th>قبض<small dir="ltr">Received</small></th>
              <th>صرف<small dir="ltr">Paid out</small></th>
              <th>الرصيد<small dir="ltr">Balance</small></th>
            </tr>
          </thead>
          <tbody>
            {s.entries.length === 0 && <tr><td colSpan={6} className="empty">لا توجد سندات بعد.</td></tr>}
            {s.entries.map((e) => {
              balance += e.kind === 'payment' ? e.amount : -e.amount
              const [d, m, y] = qatarDate(new Date(e.at)).split('-').reverse()
              const link = href(e.kind, e.id)
              const no = <bdi dir="ltr">{e.number}</bdi>
              return (
                <tr key={e.id} className={e.kind}>
                  <td data-label="التاريخ"><bdi dir="ltr">{d}/{m}/{y}</bdi></td>
                  <td className="what">
                    <b>{e.kind === 'payment' ? 'سند قبض' : 'سند صرف'}</b> · {e.kind === 'payment' ? (e.method === 'cash' ? 'نقدًا' : 'تحويل فورًا') : (e.method === 'cash' ? 'نقدًا' : 'تحويل بنكي')}
                    {e.note && <small>{e.note}</small>}
                  </td>
                  <td data-label="رقم السند">{link ? <a href={link}>{no}</a> : no}</td>
                  <td data-label="قبض">{e.kind === 'payment' ? money(e.amount) : ''}</td>
                  <td data-label="صرف">{e.kind === 'refund' ? money(e.amount) : ''}</td>
                  <td data-label="الرصيد">{money(balance)}</td>
                </tr>
              )
            })}
          </tbody>
          {s.entries.length > 0 && (
            <tfoot>
              <tr><th colSpan={3}>المجموع <small dir="ltr">Total (Qrs.)</small></th><td data-label="قبض">{money(s.paid)}</td><td data-label="صرف">{s.refunded ? money(s.refunded) : ''}</td><td data-label="الرصيد">{money(s.net)}</td></tr>
            </tfoot>
          )}
        </table>

        {s.adjustments.length > 0 && s.original != null && <>
          <Line ar="قيمة الحجز الأصلية" en="Original Value">{money(s.original)} ريال</Line>
          {s.adjustments.map((a) => (
            <Line key={a.id} ar={`${ADJUSTED[a.kind]} :`} en="Adjustment">{a.amount < 0 ? '−' : '+'}{money(Math.abs(a.amount))} ريال <span className="vch-gap">{a.reason}</span></Line>
          ))}
        </>}
        <Line ar="المتبقي" en="Due Amount">
          {due == null ? (cancelled ? `الحجز ${cancelled}` : 'يُحدَّد بعد تأكيد قيمة الحجز') : due === 0 ? 'لا شيء، سُدِّد كاملًا' : `${money(due)} ريال قطري · فقط ${amountInWords(due)} ريال قطري لا غير`}
        </Line>
      </div>

      <VoucherSigns settings={settings} signer={null} first={['صاحب الحجز', 'Client']} />
      <p className="vch-verify">امسح الرمز للتحقق من صحة الكشف · <span dir="ltr">sirajumrah.com</span></p>
    </article>
  )
}

/** Every voucher of one booking, one to a printed page: each payment as a «سند قبض», each refund as a «سند صرف». */
export function VoucherBook({ receipts, refunds, settings }: { receipts: Receipt[]; refunds: RefundReceipt[]; settings: Settings }) {
  const leaves = [
    ...receipts.map((r) => ({ at: r.decided_at, node: <ReceiptCard key={r.payment_id} r={r} settings={settings} /> })),
    ...refunds.map((r) => ({ at: r.at, node: <PaymentVoucher key={r.id} r={r} settings={settings} /> })),
  ].sort((a, b) => a.at.localeCompare(b.at))
  if (!leaves.length) return <p className="paper-note">لا توجد سندات على هذا الحجز بعد.</p>
  return <div className="vch-book">{leaves.map((l) => l.node)}</div>
}
