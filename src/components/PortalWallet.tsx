import qrcode from 'qrcode-generator'
import Link from 'next/link'
import { KIND_NAMES, type DocumentStatus } from '@/lib/documents'
import { dateRange, dayLabel, dayMonth, money } from '@/lib/format'
import { visaChip, type VisaStatus } from '@/lib/portalStage'
import type { Service } from '@/lib/rules'
import { qatarDate } from '@/lib/trips'
import { meetingText, readyVisas, type Wallet } from '@/lib/wallet'
import { QrZoom, SavePassImage, WalletOffline } from './WalletClient'

/** Every word of the wallet in one place (Phase 2 adds English and Urdu). */
const WORDS = {
  status: { accepted: 'مقبول', uploaded: 'قيد المراجعة', unclear: 'يحتاج إعادة' } as Record<DocumentStatus, string>,
  kind: { ...KIND_NAMES, visa: 'التأشيرة', passport: 'الجواز', residence: 'الإقامة', photo: 'الصورة الشخصية' },
  visas: { one: 'التأشيرة جاهزة', many: 'التأشيرات جاهزة', hint: 'اعرضها عند المنفذ، أو احفظها في جوالك.', view: 'عرض', save: 'تحميل', waiting: 'التأشيرة', waitingHint: 'نبلغك على واتساب حين تصدر.' },
  campaign: 'حملة سراج الحرمين للعمرة', you: 'أنت',
  bus: 'الحافلة', busNo: (n: number) => `رقم ${n}`, busLater: 'يوم السفر', seat: 'المقعد', seatLater: 'عند الركوب',
  makkah: 'مكة المكرمة', madinah: 'المدينة المنورة', room: 'غرفة', hotelLater: 'عند الوصول للفندق',
  passNote: 'الحافلة والمقعد قد تُحدَّد يوم السفر، والغرفة عند الوصول للفندق. تظهر هنا تلقائيًا حين يحددها المشرف.',
  supervisor: 'مشرف الحافلة:', call: 'اتصل بالمشرف', scan: 'اضغط الرمز لتكبيره · يمسحه المشرف عند الصعود',
  docsOf: (name: string) => `مستندات ${name}`,
  sheet: 'ورقة الرحلة', go: 'الذهاب', back: 'العودة', meet: 'التجمع', map: 'افتح الخريطة', office: 'المكتب', tel: 'اتصال', wa: 'واتساب',
  checklist: 'قائمة التجهيز في الدليل', receipts: 'إيصالات الدفع', receipt: 'إيصال', riyal: 'ريال',
}

function qrSvg(text: string): string {
  const qr = qrcode(0, 'M'); qr.addData(text); qr.make()
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace(/fill="black"/g, 'fill="#14402F"')
}

interface Props {
  /** People in the order to show them: the one holding the phone first. */
  wallet: Wallet; number: string; service: Service
  trip: { name: string; depart_date: string; return_date: string }
  settings: Record<string, string | undefined>
  /** Who signed in on this phone, to mark their pass. */
  holderId?: string | null
  /** Visa status per pilgrim whose visa the campaign gets. */
  visaOf?: Record<string, VisaStatus>
  /** When this copy was made, for «آخر تحديث» when it is shown without a connection. */
  stamp?: string
}

/** The pilgrim's wallet: visa files, a travel pass per person (QR full screen on tap), the trip sheet, and the receipts. */
export function PortalWallet({ wallet, number, service, trip, settings, holderId, visaOf = {}, stamp }: Props) {
  const departDate = trip.depart_date
  const visas = readyVisas(wallet)
  const waiting = wallet.pilgrims.filter((p) => visaOf[p.id] && visaOf[p.id] !== 'issued' && !visas.some((v) => v.pilgrimId === p.id))
  const travels = service !== 'visa_only'
  const phone = settings.phone ?? ''
  const digits = phone.replace(/\D/g, '')
  const time = wallet.pilgrims.find((p) => p.bus?.depart_time)?.bus?.depart_time
  // What the phone keeps for use without a connection: every document and receipt behind the wallet.
  const saved = [...wallet.pilgrims.flatMap((p) => p.documents.map((d) => `/portal/documents/${d.id}`)), ...wallet.receipts.map((r) => `/portal/receipts/${r.id}`)]
  return (
    <div className="wallet" id="wallet">
      <div className="wallet-head">
        <WalletOffline urls={saved} stamp={stamp} />
      </div>

      {visas.length > 0 && (
        <section className="wvisa" aria-labelledby="wvisa-h">
          <div className="wvisa-head"><b id="wvisa-h">{visas.length > 1 ? WORDS.visas.many : WORDS.visas.one}</b><small>{WORDS.visas.hint}</small></div>
          {visas.map((v) => (
            <div className="wvisa-row" key={v.documentId}>
              <span>{v.name_ar}</span>
              <a className="back" href={`/portal/documents/${v.documentId}`}>{WORDS.visas.view}</a>
              <a className="btn" href={`/portal/documents/${v.documentId}?download=1`}>{WORDS.visas.save}</a>
            </div>
          ))}
        </section>
      )}
      {waiting.length > 0 && (
        <section className="wvisa waiting" aria-labelledby="wvisa-wait-h">
          <div className="wvisa-head"><b id="wvisa-wait-h">{WORDS.visas.waiting}</b><small>{WORDS.visas.waitingHint}</small></div>
          <ul className="p-chips">
            {waiting.map((p) => { const c = visaChip(p.name_ar, visaOf[p.id]); return <li key={p.id} className={`p-chip ${c.tone}`}><span>{p.name_ar}</span> <b>{c.label}</b></li> })}
          </ul>
        </section>
      )}

      {wallet.pilgrims.map((p) => (
        <article className="wpass" key={p.id} aria-labelledby={`wpass-${p.id}`}>
          <div className="wpass-main">
            <div className="wpass-top">
              <img src="/media/emblem.jpg" alt="" width={34} height={35} />
              <span>{WORDS.campaign}</span>
            </div>
            <h3 id={`wpass-${p.id}`}>{p.name_ar}{p.id === holderId && wallet.pilgrims.length > 1 ? <small className="wpass-you"> · {WORDS.you}</small> : null}</h3>
            {travels && (
              <dl className="wpass-grid">
                <div><dt>{WORDS.bus}</dt><dd>{p.bus ? WORDS.busNo(p.bus.no) : <span className="later">{WORDS.busLater}</span>}</dd></div>
                <div><dt>{WORDS.seat}</dt><dd>{p.bus?.seat ?? <span className="later">{WORDS.seatLater}</span>}</dd></div>
                <div><dt>{dayMonth(departDate)}</dt><dd>{p.bus?.depart_time ? <bdi dir="ltr">{p.bus.depart_time}</bdi> : '—'}</dd></div>
                <div><dt>{WORDS.makkah}</dt><dd>{p.makkah ? <>{p.makkah.hotel} · <span className="nowrap">{WORDS.room} <bdi>{p.makkah.room}</bdi></span></> : <span className="later">{WORDS.hotelLater}</span>}</dd></div>
                {p.madinah && <div><dt>{WORDS.madinah}</dt><dd>{p.madinah.hotel} · <span className="nowrap">{WORDS.room} <bdi>{p.madinah.room}</bdi></span></dd></div>}
              </dl>
            )}
            {travels && (!p.bus || !p.makkah) && <p className="wpass-note">{WORDS.passNote}</p>}
            {travels && <SavePassImage data={{
              name: p.name_ar, booking: number, trip: trip.name, dates: dateRange(trip.depart_date, trip.return_date), card: p.card, phone,
              bus: p.bus ? String(p.bus.no) : WORDS.busLater, seat: p.bus?.seat ? String(p.bus.seat) : WORDS.seatLater, time: p.bus?.depart_time || '—',
              makkah: p.makkah ? `${p.makkah.hotel} · ${WORDS.room} ${p.makkah.room}` : null,
              madinah: p.madinah ? `${p.madinah.hotel} · ${WORDS.room} ${p.madinah.room}` : null,
              supervisor: p.bus?.supervisor_name || null, supervisorPhone: p.bus?.supervisor_name ? p.bus.supervisor_phone || null : null,
            }} />}
            {p.bus?.supervisor_name && (
              <p className="wpass-sup">{WORDS.supervisor} <b>{p.bus.supervisor_name}</b>
                {p.bus.supervisor_phone && <a className="wbtn" href={`tel:${p.bus.supervisor_phone.replace(/[^\d+]/g, '')}`}>{WORDS.call}</a>}
              </p>
            )}
          </div>
          {travels && (
            <div className="wpass-stub">
              <QrZoom svg={qrSvg(p.card)} name={p.name_ar} />
              <small>{WORDS.scan}</small>
            </div>
          )}

          {p.documents.length > 0 && (
            <ul className="wdocs" aria-label={WORDS.docsOf(p.name_ar)}>
              {p.documents.map((d) => (
                <li key={d.id}>
                  {/* Same tab: back returns here, and a missing file comes back with a note instead of a bare error. */}
                  <a href={`/portal/documents/${d.id}`} className={`wdoc ${d.kind === 'visa' ? 'visa' : ''}`}>
                    <span>{WORDS.kind[d.kind]}</span>
                    <small className={`wdoc-st ${d.status}`}>{WORDS.status[d.status]}</small>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}

      <section className="wsheet" aria-labelledby="wsheet-h">
        <h3 id="wsheet-h">{WORDS.sheet}</h3>
        <dl>
          <div><dt>{WORDS.go}</dt><dd>{dayLabel(trip.depart_date)}{travels && time ? <> · <bdi dir="ltr">{time}</bdi></> : null}</dd></div>
          <div><dt>{WORDS.back}</dt><dd>{dayLabel(trip.return_date)}</dd></div>
          {travels && <div><dt>{WORDS.meet}</dt><dd>{meetingText(settings.meeting_point)}{settings.map_url && <a className="wbtn" href={settings.map_url} target="_blank" rel="noopener noreferrer">{WORDS.map}</a>}</dd></div>}
          {phone && <div><dt>{WORDS.office}</dt><dd><span dir="ltr">{phone}</span><span className="wbtns"><a className="wbtn" href={`tel:+${digits}`}>{WORDS.tel}</a><a className="wbtn" href={`https://wa.me/${digits}`}>{WORDS.wa}</a></span></dd></div>}
        </dl>
        {/* One checklist for everyone: the guide's, which keeps its ticks on the phone. */}
        {travels && <Link className="wbtn" href="/guide#ready">{WORDS.checklist}</Link>}
      </section>

      {wallet.receipts.length > 0 && (
        <section className="wreceipts" aria-labelledby="wreceipts-h">
          <h3 id="wreceipts-h">{WORDS.receipts}</h3>
          <ul>
            {wallet.receipts.map((r) => (
              <li key={r.id}>
                <a href={`/portal/receipts/${r.id}`}>
                  <span>{WORDS.receipt} <bdi dir="ltr">{r.number}</bdi></span>
                  <small>{qatarDate(new Date(r.date))}</small>
                  <b>{money(r.amount)} {WORDS.riyal}</b>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
