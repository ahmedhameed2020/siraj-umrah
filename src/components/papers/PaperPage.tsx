import Link from 'next/link'
import type { ReactNode } from 'react'
import { PrintButton } from '@/components/PrintButton'
import { getT } from '@/i18n/server'
import { whatsappLink } from '@/lib/messages'

/** The words of the bar above a paper. Pilgrim pages pass them in their language; the staff panel gets Arabic. */
export interface PaperLabels { print: string; whatsapp: string }

/** A paper on its own page: back, print or save as PDF, and (for staff) send it on WhatsApp. The paper itself stays Arabic. */
export function PaperPage({ back, whatsapp, labels, children }: { back: { href: string; label: string }; whatsapp?: { phone: string | null; text: string }; labels?: PaperLabels; children: ReactNode }) {
  const t = getT('ar')
  const words = labels ?? { print: t('portal.papers.print'), whatsapp: t('portal.papers.whatsapp') }
  return (
    <main className="paper-page">
      <div className="paper-tools">
        <Link className="back" href={back.href}><span className="ui-mirror" aria-hidden="true">→</span> {back.label}</Link>
        <PrintButton label={words.print} />
        {whatsapp?.phone && <a className="back" href={whatsappLink(whatsapp.phone, whatsapp.text)} target="_blank" rel="noreferrer">{words.whatsapp}</a>}
      </div>
      {children}
    </main>
  )
}
