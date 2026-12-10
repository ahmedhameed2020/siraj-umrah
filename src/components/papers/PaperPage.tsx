import Link from 'next/link'
import type { ReactNode } from 'react'
import { PrintButton } from '@/components/PrintButton'
import { whatsappLink } from '@/lib/messages'

/** A paper on its own page: back, print or save as PDF, and (for staff) send it on WhatsApp. */
export function PaperPage({ back, whatsapp, children }: { back: { href: string; label: string }; whatsapp?: { phone: string | null; text: string }; children: ReactNode }) {
  return (
    <main className="paper-page">
      <div className="paper-tools">
        <Link className="back" href={back.href}><span className="ui-mirror" aria-hidden="true">→</span> {back.label}</Link>
        <PrintButton label="طباعة / حفظ PDF" />
        {whatsapp?.phone && <a className="back" href={whatsappLink(whatsapp.phone, whatsapp.text)} target="_blank" rel="noreferrer">أرسله على واتساب</a>}
      </div>
      {children}
    </main>
  )
}
