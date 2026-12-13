import { notFound } from 'next/navigation'
import { PaperPage } from '@/components/papers/PaperPage'
import { ConfirmationPaper, OriginalsPaper } from '@/components/papers/Papers'
import { StatementVoucher, VoucherBook } from '@/components/ReceiptCard'
import { getDb } from '@/lib/env'
import { confirmation, originalsReceipt, statement, voucherBook } from '@/lib/papers'
import { verifyUrl } from '@/lib/qr'
import { contract } from '@/lib/contracts'
import { ContractPaper } from '@/components/papers/ContractPaper'
import { requireStaff } from '@/lib/session'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
const TITLES = { contract: 'عقد خدمات العمرة', confirmation: 'تأكيد حجز', statement: 'كشف حساب', vouchers: 'سندات القبض والصرف', originals: 'إيصال استلام مستندات' } as const
export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }) {
  return { title: TITLES[(await params).kind as keyof typeof TITLES] ?? 'ورقة' }
}

/** The booking's papers for the office to print or send. Amounts are the owner's: staff get the confirmation without them. */
export default async function AdminPaper({ params, searchParams }: { params: Promise<{ booking: string; kind: string }>; searchParams: Promise<{ p?: string }> }) {
  const db = await getDb()
  const staff = await requireStaff(db)
  const { booking: id, kind } = await params
  const fin = staff.role === 'admin'
  const settings = await getSettings(db)
  const back = { href: `/admin/bookings/${id}`, label: 'رجوع للحجز' }
  if (kind === 'confirmation') {
    const c = await confirmation(db, id)
    if (!c) notFound()
    const text = `السلام عليكم ${c.booking.lead_name}،\nتأكيد حجزكم مع حملة سراج الحرمين للعمرة\nرقم الحجز: ${c.booking.number}\nالرحلة: ${c.trip.name}\nتحققوا من الحجز ونسخته: ${verifyUrl('c', id)}\nوتابعوا الحجز من «متابعة حجزي»: https://sirajumrah.com/login`
    return <PaperPage back={back} whatsapp={{ phone: c.booking.lead_phone, text }}><ConfirmationPaper c={c} settings={settings} withMoney={fin} /></PaperPage>
  }
  if (kind === 'contract') {
    // One pilgrim's contract. The price is the owner's: other staff print it without the money.
    const k = await contract(db, id, (await searchParams).p ?? '')
    if (!k) notFound()
    const text = `السلام عليكم ${k.pilgrim.name_ar}،\nعقد العمرة مع حملة سراج الحرمين للعمرة جاهز.\nاطّلع عليه ووافق من «متابعة حجزي»: https://sirajumrah.com/login`
    return <PaperPage back={back} whatsapp={{ phone: k.pilgrim.phone, text }}><ContractPaper c={k} settings={settings} withMoney={fin} /></PaperPage>
  }
  if (kind === 'statement') {
    if (!fin) notFound()
    const s = await statement(db, id)
    if (!s) notFound()
    return <PaperPage back={back}><StatementVoucher s={s} settings={settings} links="admin" /></PaperPage>
  }
  if (kind === 'vouchers') {
    // Every payment as a «سند قبض» and every refund as a «سند صرف», one to a printed page. Owner only, like the money.
    if (!fin) notFound()
    const v = await voucherBook(db, id)
    if (!v) notFound()
    return <PaperPage back={back}><VoucherBook receipts={v.receipts} refunds={v.refunds} settings={settings} /></PaperPage>
  }
  if (kind === 'originals') {
    const o = await originalsReceipt(db, id)
    if (!o) notFound()
    return <PaperPage back={back}><OriginalsPaper o={o} settings={settings} /></PaperPage>
  }
  notFound()
}
