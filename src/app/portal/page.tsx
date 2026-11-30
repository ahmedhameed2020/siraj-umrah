import Link from 'next/link'
import { redirect } from 'next/navigation'
import { PortalWallet } from '@/components/PortalWallet'
import { PortalLogout } from '@/components/WalletClient'
import { DocumentUploads } from '@/components/register/DocumentUploads'
import { SiteFooter } from '@/components/SiteFooter'
import { SiteHeader } from '@/components/SiteHeader'
import { roomLabel, serviceLabel } from '@/lib/admin'
import { getDb } from '@/lib/env'
import { dateRange, dayLabel, money } from '@/lib/format'
import { expireHolds } from '@/lib/expiry'
import { getPortal } from '@/lib/portal'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings } from '@/lib/trips'
import { getWallet } from '@/lib/wallet'

export const metadata = { title: 'حجزي' }
export const dynamic = 'force-dynamic'

const STATE: Record<string, { label: string; text: string }> = {
  pending: { label: 'بانتظار الدفع', text: 'حجزك مسجّل. أكمل الدفع ليتأكد مقعدك.' },
  review: { label: 'الإيصال قيد المراجعة', text: 'استلمنا إيصالك ونراجعه.' },
  paid: { label: 'مؤكَّد ومدفوع', text: 'حجزك مؤكَّد. نراك في الرحلة بإذن الله.' },
  expired: { label: 'انتهت المهلة', text: 'انتهت مهلة الدفع. اتصل بنا إن أردت إعادة الحجز.' },
  cancelled: { label: 'ملغي', text: 'هذا الحجز ملغي. اتصل بنا للاستفسار.' },
}

export default async function PortalPage() {
  const db = await getDb()
  const bookingId = await getPilgrimBooking(db)
  await expireHolds(db, new Date())
  const [portal, settings] = await Promise.all([bookingId ? getPortal(db, bookingId) : null, getSettings(db)])
  if (!portal) redirect('/login')
  const live = portal.status === 'pending' || portal.status === 'review' || portal.status === 'paid'
  const wallet = live ? await getWallet(db, portal.id) : null
  const state = portal.status === 'pending' && portal.paid > 0 ? { label: 'دُفع عربون', text: 'مقعدك ثابت. أكمل المتبقي قبل السفر.' } : STATE[portal.status]
  const digits = (settings.phone ?? '').replace(/\D/g, '')
  const initial: Record<string, 'done'> = {}
  const notes: Record<string, string> = {}
  for (const p of portal.pilgrims) for (const [kind, doc] of Object.entries(p.documents)) {
    if (doc && doc.status !== 'unclear') initial[`${p.id}.${kind}`] = 'done'
    if (doc?.status === 'unclear') notes[`${p.id}.${kind}`] = doc.note ?? 'الصورة غير واضحة'
  }

  return (
    <>
      <SiteHeader mini phone={settings.phone} />
      <main className="reg done step">
        <div className="done-head">
          <p style={{ marginTop: 0 }}>رقم حجزك</p>
          <div className="h done-number" dir="ltr">{portal.number}</div>
          <span className={`tag ${portal.status}`}>{state.label}</span>
          <p>{state.text}</p>
        </div>

        <div className="summary">
          <div><span>الرحلة</span><strong>{portal.trip.name}</strong></div>
          <div><span>التاريخ</span><strong>{dateRange(portal.trip.depart_date, portal.trip.return_date)}</strong></div>
          <div><span>الذهاب</span><strong>{dayLabel(portal.trip.depart_date)}</strong></div>
          {portal.service !== 'visa_only' && <div><span>التجمع</span><strong>مقر الحملة في أبو هامور{settings.map_url ? <> · <a href={settings.map_url} target="_blank" rel="noopener noreferrer">الموقع على الخريطة</a></> : null}</strong></div>}
          <div><span>الخدمة</span><strong>{serviceLabel(portal.service)}</strong></div>
          {portal.service !== 'visa_only' && <div><span>الغرفة</span><strong>{portal.room_type ? roomLabel(portal.room_type) : 'يحددها المكتب قبل السفر'}</strong></div>}
          <div><span>الأفراد</span><strong>{portal.pilgrims.map((p) => p.name_ar).join('، ')}</strong></div>
        </div>

        <div className="summary">
          <div><span>الإجمالي</span><strong>{portal.amount != null ? `${money(portal.amount)} ريال` : 'يُؤكَّد عند التواصل'}</strong></div>
          <div><span>المدفوع</span><strong>{money(portal.paid)} ريال</strong></div>
          {portal.remaining != null && <div className="total"><span>المتبقي</span><strong className="h">{money(portal.remaining)} ريال</strong></div>}
        </div>
        {live && portal.remaining != null && portal.remaining > 0 && <Link className="btn wide" href="/pay">طريقة الدفع</Link>}

        {wallet && <PortalWallet wallet={wallet} bookingId={portal.id} number={portal.number} service={portal.service} trip={portal.trip} settings={settings} />}

        {live && <DocumentUploads bookingId={portal.id} pilgrims={portal.pilgrims.map(({ id, name_ar, resident, ownVisa }) => ({ id, name_ar, resident, ownVisa }))} initial={initial} notes={notes} />}

        <a className="back wide" href={`https://wa.me/${digits}?text=${encodeURIComponent(`السلام عليكم، أستفسر عن الحجز رقم ${portal.number}`)}`}>اسأل المكتب على واتساب</a>
        <PortalLogout />
      </main>
      <SiteFooter settings={settings} />
    </>
  )
}
