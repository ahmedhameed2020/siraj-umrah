import { notFound } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { ReceiptCard } from '@/components/ReceiptCard'
import { getDb } from '@/lib/env'
import { money } from '@/lib/format'
import { verifyUrl } from '@/lib/qr'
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
    <PaperPage back={{ href: `/admin/bookings/${r.booking_id}?tab=pay`, label: 'رجوع للحجز' }} whatsapp={{ phone: r.lead_phone, text: `${message}\nللتحقق: ${verifyUrl('r', r.payment_id)}` }}>
      <ReceiptCard r={r} settings={settings} />
    </PaperPage>
  )
}
