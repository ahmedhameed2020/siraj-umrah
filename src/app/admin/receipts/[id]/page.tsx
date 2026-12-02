import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PrintButton } from '@/components/PrintButton'
import { ReceiptCard } from '@/components/ReceiptCard'
import { getDb } from '@/lib/env'
import { money } from '@/lib/format'
import { whatsappLink } from '@/lib/messages'
import { receipt } from '@/lib/receipts'
import { requireStaff } from '@/lib/session'
import { getSettings, qatarDate } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إيصال استلام' }

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const [r, settings] = await Promise.all([receipt(db, (await params).id), getSettings(db)])
  if (!r) notFound()
  const date = qatarDate(new Date(r.decided_at))
  const method = r.method === 'cash' ? 'نقدًا' : 'تحويل (فورًا)'
  const message = [
    `إيصال استلام رقم ${r.number}`, `حملة سراج الحرمين للعمرة`, '',
    `استلمنا من: ${r.lead_name}`, `المبلغ: ${money(r.amount)} ريال (${method})`, `التاريخ: ${date}`, `الرحلة: ${r.trip_name}`,
    r.remaining != null ? (r.remaining > 0 ? `المدفوع حتى الآن: ${money(r.paid_so_far)} · المتبقي: ${money(r.remaining)} ريال` : 'تم سداد المبلغ كاملًا، جزاكم الله خيرًا.') : '',
  ].filter((line, i) => line || i === 2).join('\n')
  return (
    <main className="roster receipt-page">
      <div className="roster-tools">
        <Link className="adm-link" href={`/admin/bookings/${r.booking_id}?tab=pay`}>→ رجوع للحجز</Link>
        <PrintButton label="طباعة / حفظ PDF" />
        {r.lead_phone && <a className="back" href={whatsappLink(r.lead_phone, message)} target="_blank" rel="noreferrer">أرسله على واتساب</a>}
      </div>
      <ReceiptCard r={r} settings={settings} />
    </main>
  )
}
