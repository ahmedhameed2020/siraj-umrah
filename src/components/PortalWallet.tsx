import qrcode from 'qrcode-generator'
import { KIND_NAMES, type DocumentStatus } from '@/lib/documents'
import { dateRange, dayLabel, dayMonth, money } from '@/lib/format'
import type { Service } from '@/lib/rules'
import { qatarDate } from '@/lib/trips'
import { meetingText, readyVisas, type Wallet } from '@/lib/wallet'
import { SavePassImage, TripChecklist, WalletOffline } from './WalletClient'

const STATUS: Record<DocumentStatus, string> = { accepted: 'مقبول', uploaded: 'قيد المراجعة', unclear: 'يحتاج إعادة' }
const KIND_SHORT = { ...KIND_NAMES, visa: 'التأشيرة', passport: 'الجواز', residence: 'الإقامة', photo: 'الصورة الشخصية' }

function qrSvg(text: string): string {
  const qr = qrcode(0, 'M'); qr.addData(text); qr.make()
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace(/fill="black"/g, 'fill="#14402F"')
}

/** The pilgrim's wallet: a travel pass per person, their own documents, and the receipts. */
interface Props {
  wallet: Wallet; bookingId: string; number: string; service: Service
  trip: { name: string; depart_date: string; return_date: string }
  settings: Record<string, string | undefined>
}

export function PortalWallet({ wallet, bookingId, number, service, trip, settings }: Props) {
  const departDate = trip.depart_date
  const visas = readyVisas(wallet)
  const travels = service !== 'visa_only'
  const phone = settings.phone ?? ''
  const digits = phone.replace(/\D/g, '')
  const time = wallet.pilgrims.find((p) => p.bus?.depart_time)?.bus?.depart_time
  // What the phone keeps for use without a connection: every document and receipt behind the wallet.
  const saved = [...wallet.pilgrims.flatMap((p) => p.documents.map((d) => `/portal/documents/${d.id}`)), ...wallet.receipts.map((r) => `/portal/receipts/${r.id}`)]
  return (
    <section className="wallet" id="wallet" aria-labelledby="wallet-h">
      <div className="wallet-head">
        <h2 className="h" id="wallet-h">حافظتي</h2>
        <p>كل ما تحتاجه في الرحلة في مكان واحد.</p>
        <WalletOffline urls={saved} />
      </div>

      {visas.length > 0 && (
        <div className="wvisa">
          <div className="wvisa-head"><b>{visas.length > 1 ? 'التأشيرات جاهزة' : 'التأشيرة جاهزة'}</b><small>اعرضها عند المنفذ، أو احفظها في جوالك.</small></div>
          {visas.map((v) => (
            <div className="wvisa-row" key={v.documentId}>
              <span>{v.name_ar}</span>
              <a className="back" href={`/portal/documents/${v.documentId}`} target="_blank" rel="noopener">عرض</a>
              <a className="btn" href={`/portal/documents/${v.documentId}?download=1`}>تحميل</a>
            </div>
          ))}
        </div>
      )}

      {wallet.pilgrims.map((p) => (
        <article className="wpass" key={p.id}>
          <div className="wpass-main">
            <div className="wpass-top">
              <img src="/media/emblem.jpg" alt="" width={34} height={35} />
              <span>حملة سراج الحرمين للعمرة</span>
            </div>
            <h3>{p.name_ar}</h3>
            <dl className="wpass-grid">
              <div><dt>الحافلة</dt><dd>{p.bus ? `رقم ${p.bus.no}` : <span className="later">يوم السفر</span>}</dd></div>
              <div><dt>المقعد</dt><dd>{p.bus?.seat ?? <span className="later">عند الركوب</span>}</dd></div>
              <div><dt>{dayMonth(departDate)}</dt><dd>{p.bus?.depart_time ? <bdi dir="ltr">{p.bus.depart_time}</bdi> : '—'}</dd></div>
              <div><dt>مكة المكرمة</dt><dd>{p.makkah ? <>{p.makkah.hotel} · <span className="nowrap">غرفة <bdi>{p.makkah.room}</bdi></span></> : <span className="later">عند الوصول للفندق</span>}</dd></div>
              {p.madinah && <div><dt>المدينة المنورة</dt><dd>{p.madinah.hotel} · <span className="nowrap">غرفة <bdi>{p.madinah.room}</bdi></span></dd></div>}
            </dl>
            {(!p.bus || !p.makkah) && <p className="wpass-note">الحافلة والمقعد قد تُحدَّد يوم السفر، والغرفة عند الوصول للفندق. تظهر هنا تلقائيًا حين يحددها المشرف.</p>}
            <SavePassImage data={{
              name: p.name_ar, booking: number, trip: trip.name, dates: dateRange(trip.depart_date, trip.return_date), card: p.card, phone,
              bus: p.bus ? String(p.bus.no) : 'يوم السفر', seat: p.bus?.seat ? String(p.bus.seat) : 'عند الركوب', time: p.bus?.depart_time || '—',
              makkah: p.makkah ? `${p.makkah.hotel} · غرفة ${p.makkah.room}` : null,
              madinah: p.madinah ? `${p.madinah.hotel} · غرفة ${p.madinah.room}` : null,
              supervisor: p.bus?.supervisor_name || null, supervisorPhone: p.bus?.supervisor_name ? p.bus.supervisor_phone || null : null,
            }} />
            {p.bus?.supervisor_name && (
              <p className="wpass-sup">مشرف الحافلة: <b>{p.bus.supervisor_name}</b>
                {p.bus.supervisor_phone && <a className="wbtn" href={`tel:${p.bus.supervisor_phone.replace(/[^\d+]/g, '')}`}>اتصل بالمشرف</a>}
              </p>
            )}
          </div>
          <div className="wpass-stub">
            <span className="wpass-qr" dangerouslySetInnerHTML={{ __html: qrSvg(p.card) }} />
            <small>يمسحه المشرف عند الصعود</small>
          </div>

          {p.documents.length > 0 && (
            <ul className="wdocs" aria-label={`مستندات ${p.name_ar}`}>
              {p.documents.map((d) => (
                <li key={d.id}>
                  <a href={`/portal/documents/${d.id}`} target="_blank" rel="noopener" className={`wdoc ${d.kind === 'visa' ? 'visa' : ''}`}>
                    <span>{KIND_SHORT[d.kind]}</span>
                    <small className={`wdoc-st ${d.status}`}>{STATUS[d.status]}</small>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}

      <div className="wsheet">
        <h3>ورقة الرحلة</h3>
        <dl>
          <div><dt>الذهاب</dt><dd>{dayLabel(trip.depart_date)}{travels && time ? <> · <bdi dir="ltr">{time}</bdi></> : null}</dd></div>
          <div><dt>العودة</dt><dd>{dayLabel(trip.return_date)}</dd></div>
          {travels && <div><dt>التجمع</dt><dd>{meetingText(settings.meeting_point)}{settings.map_url && <a className="wbtn" href={settings.map_url} target="_blank" rel="noopener noreferrer">افتح الخريطة</a>}</dd></div>}
          {phone && <div><dt>المكتب</dt><dd><span dir="ltr">{phone}</span><span className="wbtns"><a className="wbtn" href={`tel:+${digits}`}>اتصال</a><a className="wbtn" href={`https://wa.me/${digits}`}>واتساب</a></span></dd></div>}
        </dl>
        {travels && (<>
          <h4>لا تنسَ</h4>
          <TripChecklist bookingId={bookingId} />
        </>)}
      </div>

      {wallet.receipts.length > 0 && (
        <div className="wreceipts">
          <h3>إيصالات الدفع</h3>
          <ul>
            {wallet.receipts.map((r) => (
              <li key={r.id}>
                <a href={`/portal/receipts/${r.id}`}>
                  <span>إيصال <bdi dir="ltr">{r.number}</bdi></span>
                  <small>{qatarDate(new Date(r.date))}</small>
                  <b>{money(r.amount)} ريال</b>
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
