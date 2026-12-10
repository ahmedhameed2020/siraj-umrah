import qrcode from 'qrcode-generator'
import Link from 'next/link'
import { visaChip, type VisaStatus } from '@/lib/portalStage'
import type { Service } from '@/lib/rules'
import { qatarDate } from '@/lib/trips'
import { meetingText, readyVisas, type Wallet } from '@/lib/wallet'
import { getTr } from '@/i18n/server'
import { QrZoom, SavePassImage, WalletOffline } from './WalletClient'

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
export async function PortalWallet({ wallet, number, service, trip, settings, holderId, visaOf = {}, stamp }: Props) {
  const { t, fmt, dir } = await getTr()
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
          <div className="wvisa-head"><b id="wvisa-h">{t('portal.wallet.visas.ready', { count: visas.length })}</b><small>{t('portal.wallet.visas.hint')}</small></div>
          {visas.map((v) => (
            <div className="wvisa-row" key={v.documentId}>
              <span>{v.name_ar}</span>
              <a className="back" href={`/portal/documents/${v.documentId}`}>{t('portal.wallet.visas.view')}</a>
              <a className="btn" href={`/portal/documents/${v.documentId}?download=1`}>{t('portal.wallet.visas.save')}</a>
            </div>
          ))}
        </section>
      )}
      {waiting.length > 0 && (
        <section className="wvisa waiting" aria-labelledby="wvisa-wait-h">
          <div className="wvisa-head"><b id="wvisa-wait-h">{t('portal.wallet.visas.waiting')}</b><small>{t('portal.wallet.visas.waitingHint')}</small></div>
          <ul className="p-chips">
            {waiting.map((p) => { const c = visaChip(p.name_ar, visaOf[p.id], t); return <li key={p.id} className={`p-chip ${c.tone}`}><span>{p.name_ar}</span> <b>{c.label}</b></li> })}
          </ul>
        </section>
      )}

      {wallet.pilgrims.map((p) => (
        <article className="wpass" key={p.id} aria-labelledby={`wpass-${p.id}`}>
          <div className="wpass-main">
            <div className="wpass-top">
              <img src="/media/emblem.jpg" alt="" width={34} height={35} />
              <span>{t('common.brand.full')}</span>
            </div>
            <h3 id={`wpass-${p.id}`}>{p.name_ar}{p.id === holderId && wallet.pilgrims.length > 1 ? <small className="wpass-you"> · {t('portal.labels.you')}</small> : null}</h3>
            {travels && (
              <dl className="wpass-grid">
                <div><dt>{t('portal.wallet.bus')}</dt><dd>{p.bus ? t('portal.wallet.busNo', { no: String(p.bus.no) }) : <span className="later">{t('portal.wallet.busLater')}</span>}</dd></div>
                <div><dt>{t('portal.wallet.seat')}</dt><dd>{p.bus?.seat ?? <span className="later">{t('portal.wallet.seatLater')}</span>}</dd></div>
                <div><dt>{fmt.date(departDate, { day: 'numeric', month: 'long' })}</dt><dd>{p.bus?.depart_time ? <bdi dir="ltr">{p.bus.depart_time}</bdi> : '—'}</dd></div>
                <div><dt>{t('portal.labels.makkah')}</dt><dd>{p.makkah ? <>{p.makkah.hotel} · <span className="nowrap">{t('portal.wallet.room')} <bdi>{p.makkah.room}</bdi></span></> : <span className="later">{t('portal.wallet.hotelLater')}</span>}</dd></div>
                {p.madinah && <div><dt>{t('portal.labels.madinah')}</dt><dd>{p.madinah.hotel} · <span className="nowrap">{t('portal.wallet.room')} <bdi>{p.madinah.room}</bdi></span></dd></div>}
              </dl>
            )}
            {travels && (!p.bus || !p.makkah) && <p className="wpass-note">{t('portal.wallet.passNote')}</p>}
            {travels && <SavePassImage data={{
              name: p.name_ar, booking: number, trip: trip.name, dates: fmt.range(trip.depart_date, trip.return_date), card: p.card, phone,
              bus: p.bus ? String(p.bus.no) : t('portal.wallet.busLater'), seat: p.bus?.seat ? String(p.bus.seat) : t('portal.wallet.seatLater'), time: p.bus?.depart_time || '—',
              makkah: p.makkah ? `${p.makkah.hotel} · ${t('portal.wallet.room')} ${p.makkah.room}` : null,
              madinah: p.madinah ? `${p.madinah.hotel} · ${t('portal.wallet.room')} ${p.madinah.room}` : null,
              supervisor: p.bus?.supervisor_name || null, supervisorPhone: p.bus?.supervisor_name ? p.bus.supervisor_phone || null : null, dir,
            }} />}
            {p.bus?.supervisor_name && (
              <p className="wpass-sup">{t('portal.wallet.supervisor')} <b>{p.bus.supervisor_name}</b>
                {p.bus.supervisor_phone && <a className="wbtn" href={`tel:${p.bus.supervisor_phone.replace(/[^\d+]/g, '')}`}>{t('portal.labels.callSupervisor')}</a>}
              </p>
            )}
          </div>
          {travels && (
            <div className="wpass-stub">
              <QrZoom svg={qrSvg(p.card)} name={p.name_ar} />
              <small>{t('portal.wallet.scan')}</small>
            </div>
          )}

          {p.documents.length > 0 && (
            <ul className="wdocs" aria-label={t('portal.wallet.docsOf', { name: p.name_ar })}>
              {p.documents.map((d) => (
                <li key={d.id}>
                  {/* Same tab: back returns here, and a missing file comes back with a note instead of a bare error. */}
                  <a href={`/portal/documents/${d.id}`} className={`wdoc ${d.kind === 'visa' ? 'visa' : ''}`}>
                    <span>{t(`portal.wallet.kind.${d.kind}`)}</span>
                    <small className={`wdoc-st ${d.status}`}>{t(`portal.wallet.status.${d.status}`)}</small>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </article>
      ))}

      <section className="wsheet" aria-labelledby="wsheet-h">
        <h3 id="wsheet-h">{t('portal.wallet.sheet')}</h3>
        <dl>
          <div><dt>{t('portal.wallet.go')}</dt><dd>{fmt.day(trip.depart_date)}{travels && time ? <> · <bdi dir="ltr">{time}</bdi></> : null}</dd></div>
          <div><dt>{t('portal.wallet.back')}</dt><dd>{fmt.day(trip.return_date)}</dd></div>
          {travels && <div><dt>{t('portal.wallet.meet')}</dt><dd>{meetingText(settings.meeting_point, t('portal.labels.meetingDefault'))}{settings.map_url && <a className="wbtn" href={settings.map_url} target="_blank" rel="noopener noreferrer">{t('portal.labels.openMap')}</a>}</dd></div>}
          {phone && <div><dt>{t('portal.wallet.office')}</dt><dd><span dir="ltr">{phone}</span><span className="wbtns"><a className="wbtn" href={`tel:+${digits}`}>{t('portal.wallet.tel')}</a><a className="wbtn" href={`https://wa.me/${digits}`}>{t('portal.wallet.wa')}</a></span></dd></div>}
        </dl>
        {/* One checklist for everyone: the guide's, which keeps its ticks on the phone. */}
        {travels && <Link className="wbtn" href="/guide#ready">{t('portal.wallet.checklist')}</Link>}
      </section>

      {wallet.receipts.length > 0 && (
        <section className="wreceipts" aria-labelledby="wreceipts-h">
          <h3 id="wreceipts-h">{t('portal.wallet.receipts')}</h3>
          <ul>
            {wallet.receipts.map((r) => (
              <li key={r.id}>
                <a href={`/portal/receipts/${r.id}`}>
                  <span>{t('portal.wallet.receipt')} <bdi dir="ltr">{r.number}</bdi></span>
                  <small>{fmt.date(qatarDate(new Date(r.date)), { day: 'numeric', month: 'short', year: 'numeric' })}</small>
                  <b>{fmt.money(r.amount)}</b>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
