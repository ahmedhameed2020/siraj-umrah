import qrcode from 'qrcode-generator'
import { KIND_NAMES, type DocumentStatus } from '@/lib/documents'
import { dayMonth, money } from '@/lib/format'
import { qatarDate } from '@/lib/trips'
import type { Wallet } from '@/lib/wallet'

const STATUS: Record<DocumentStatus, string> = { accepted: 'مقبول', uploaded: 'قيد المراجعة', unclear: 'يحتاج إعادة' }
const KIND_SHORT = { ...KIND_NAMES, visa: 'التأشيرة', passport: 'الجواز', residence: 'الإقامة', photo: 'الصورة الشخصية' }

function qrSvg(text: string): string {
  const qr = qrcode(0, 'M'); qr.addData(text); qr.make()
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true }).replace(/fill="black"/g, 'fill="#14402F"')
}

/** The pilgrim's wallet: a travel pass per person, their own documents, and the receipts. */
export function PortalWallet({ wallet, departDate }: { wallet: Wallet; departDate: string }) {
  return (
    <section className="wallet" id="wallet" aria-labelledby="wallet-h">
      <div className="wallet-head">
        <h2 className="h" id="wallet-h">حافظتي</h2>
        <p>كل ما تحتاجه في الرحلة في مكان واحد. أبقِ هذه الصفحة على جوالك.</p>
      </div>

      {wallet.pilgrims.map((p) => (
        <article className="wpass" key={p.id}>
          <div className="wpass-main">
            <div className="wpass-top">
              <img src="/media/emblem.jpg" alt="" width={34} height={35} />
              <span>حملة سراج الحرمين للعمرة</span>
            </div>
            <h3>{p.name_ar}</h3>
            <dl className="wpass-grid">
              <div><dt>الحافلة</dt><dd>{p.bus ? `رقم ${p.bus.no}` : '—'}</dd></div>
              <div><dt>المقعد</dt><dd>{p.bus?.seat ?? '—'}</dd></div>
              <div><dt>{dayMonth(departDate)}</dt><dd>{p.bus?.depart_time ? <bdi dir="ltr">{p.bus.depart_time}</bdi> : '—'}</dd></div>
              <div><dt>مكة المكرمة</dt><dd>{p.makkah ? <>{p.makkah.hotel} · <span className="nowrap">غرفة <bdi>{p.makkah.room}</bdi></span></> : '—'}</dd></div>
              {p.madinah && <div><dt>المدينة المنورة</dt><dd>{p.madinah.hotel} · <span className="nowrap">غرفة <bdi>{p.madinah.room}</bdi></span></dd></div>}
            </dl>
            {!p.bus && !p.makkah && <p className="wpass-note">يحدد المكتب الحافلة والغرفة قبل السفر، وتظهر هنا تلقائيًا.</p>}
            {p.bus?.supervisor_name && (
              <p className="wpass-sup">مشرف الحافلة: <b>{p.bus.supervisor_name}</b>
                {p.bus.supervisor_phone && <> · <a className="nowrap" href={`tel:${p.bus.supervisor_phone.replace(/[^\d+]/g, '')}`} dir="ltr">{p.bus.supervisor_phone}</a></>}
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
