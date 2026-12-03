import { notFound } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { RefundPaper } from '@/components/papers/Papers'
import { getDb } from '@/lib/env'
import { money } from '@/lib/format'
import { refundReceipt } from '@/lib/papers'
import { verifyUrl } from '@/lib/qr'
import { requireStaff } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'إيصال استرداد' }

export default async function RefundPage({ params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  await requireStaff(db, ['admin'])
  const [r, settings] = await Promise.all([refundReceipt(db, (await params).id), getSettings(db)])
  if (!r) notFound()
  const phone = (await db.first<{ phone: string | null }>('SELECT phone FROM pilgrims WHERE booking_id = ? AND is_lead = 1', r.booking_id))?.phone ?? null
  const text = `إيصال استرداد رقم ${r.number}\nحملة سراج الحرمين للعمرة\nرددنا إليكم ${money(r.amount)} ريال من حجز ${r.booking_number}.\nللتحقق: ${verifyUrl('f', r.id)}`
  return <PaperPage back={{ href: `/admin/bookings/${r.booking_id}?tab=pay`, label: 'رجوع للحجز' }} whatsapp={{ phone, text }}><RefundPaper r={r} settings={settings} /></PaperPage>
}
