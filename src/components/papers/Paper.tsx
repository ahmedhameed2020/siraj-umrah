import { brand } from '@/lib/brand'
import type { ReactNode } from 'react'
import { qrSvg } from '@/lib/qr'

export type Settings = Record<string, string | undefined>
/** One who signs at the foot: the line holds the office mark for the first, or what `mark` gives; `foot` replaces «التوقيع». */
export interface Signer { label: string; name: string | null; mark?: ReactNode; foot?: ReactNode }
const real = (v?: string) => !!v && !v.includes('[')
/** Where the office signature or stamp is served, if the owner has uploaded it. */
export const sealSrc = (settings: Settings, kind: 'signature' | 'stamp') => {
  const key = settings[`seal_${kind}`]
  return key ? `/seal/${kind}?v=${encodeURIComponent(key.slice(-12))}` : null
}

/**
 * The frame every printed paper shares: the campaign's emblem and licence on top, the paper's name, number
 * and date, and at the bottom a code anyone can scan to check the paper is genuine.
 */
export function Paper({ title, number, date, verify, settings, void: cancelled, children, sign }: {
  title: string; number: string; date: string; verify: string; settings: Settings; void?: string; children: ReactNode
  /** Who signs at the foot, if the paper is signed: one signer, or several side by side. */
  sign?: Signer | Signer[]
}) {
  return (
    <article className={`paper${cancelled ? ' is-void' : ''}`} lang="ar" dir="rtl">
      {cancelled && <span className="paper-void" aria-label={cancelled}>{cancelled}</span>}
      <header className="paper-head">
        <img src="/media/emblem.jpg" alt="" width={64} height={67} />
        <div className="paper-org">
          <b>{brand(settings).name_ar}</b>
          {real(settings.license_no) && <span>رقم القيد لدى وزارة الأوقاف والشؤون الإسلامية: {settings.license_no}</span>}
        </div>
        <div className="paper-id">
          <small>{title}</small>
          <b dir="ltr">{number}</b>
          <span dir="ltr">{date}</span>
        </div>
      </header>
      <div className="paper-body">{children}</div>
      <footer className="paper-foot">
        <div className="paper-check">
          <span className="paper-qr" dangerouslySetInnerHTML={{ __html: qrSvg(verify) }} />
          <small>امسح الرمز للتحقق من صحة هذه الورقة</small>
        </div>
        {sign && <div className="paper-signs">{(Array.isArray(sign) ? sign : [sign]).map((x, i) => (
          <div key={x.label} className="paper-sign"><small>{x.label}</small><b>{x.name ?? ''}</b>
            <span className="sign-line">{x.mark ?? (i === 0 && <OfficeMark settings={settings} />)}</span><small>{x.foot ?? 'التوقيع'}</small></div>
        ))}</div>}
        {!sign && sealSrc(settings, 'stamp') && <div className="paper-sign"><span className="sign-line bare"><OfficeMark settings={settings} /></span><small>ختم الحملة</small></div>}
      </footer>
      <p className="paper-contact">
        {real(settings.office_address) && <>{settings.office_address} · </>}
        <span dir="ltr">{settings.phone}</span>{real(settings.email) && <> · <span dir="ltr">{settings.email}</span></>} · sirajumrah.com
      </p>
    </article>
  )
}

/** Rows of label and value. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return <dl className="paper-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
}

/** The office signature with the stamp pressed over it, as the owner uploaded them. */
export function OfficeMark({ settings }: { settings: Settings }) {
  const sig = sealSrc(settings, 'signature'), stamp = sealSrc(settings, 'stamp')
  if (!sig && !stamp) return null
  return (
    <span className="office-mark">
      {sig && <img className="mark-sig" src={sig} alt="التوقيع" />}
      {stamp && <img className="mark-stamp" src={stamp} alt="ختم الحملة" />}
    </span>
  )
}
