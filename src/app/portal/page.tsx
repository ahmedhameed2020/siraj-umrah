import Link from 'next/link'
import { CompleteDetails } from '@/components/CompleteDetails'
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
import { askForReview, getPortal, nextStep, type NextStepInput } from '@/lib/portal'
import { getPilgrimBooking } from '@/lib/session'
import { getSettings, qatarDate } from '@/lib/trips'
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

  const missing: NextStepInput['missing'] = portal.pilgrims.flatMap((p) => Object.entries(p.documents)
    .filter(([, doc]) => !doc || doc.status === 'unclear')
    .map(([kind, doc]) => ({ name: p.name_ar, kind: kind as NextStepInput['missing'][number]['kind'], unclear: doc?.status === 'unclear' })))
  const step = nextStep({ ...portal, depart_date: portal.trip.depart_date, missing })
  const docsDone = live && missing.length === 0
  const gappy = portal.pilgrims.filter((p) => p.gaps.length).map(({ id, name_ar, gaps }) => ({ id, name_ar, gaps }))
  const review = askForReview({ status: portal.status, returnDate: portal.trip.return_date, today: qatarDate(new Date()), reviewUrl: settings.review_url ?? '' })
  const holdText = portal.hold_until && portal.paid === 0 ? `مقعدك محجوز مؤقتًا حتى ${new Date(portal.hold_until).toLocaleString('ar-QA', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Qatar' })}.` : ''

  return (
    <>
      <SiteHeader mini phone={settings.phone} />
      <main className="reg done step portal">
        <div className="p-head">
          <span>حجز رقم <b dir="ltr">{portal.number}</b></span>
          <span className={`tag ${portal.status}`}>{state.label}</span>
        </div>

        {live && gappy.length > 0 && (
          <section className="p-complete" id="complete">
            <small>خطوة مهمة</small>
            <h2>أكمل بيانات جوازك</h2>
            <p>صوّر صفحة الجواز وتتعبّأ البيانات وحدها، ثم احفظ. نحتاجها لاستخراج التأشيرة وكشوف السفر.</p>
            {gappy.map((p) => <CompleteDetails key={p.id} pilgrim={p} today={qatarDate(new Date())} departYear={Number(portal.trip.depart_date.slice(0, 4))} />)}
          </section>
        )}

        {review && step?.kind !== 'pay' ? (
          <section className="p-next review">
            <small>{portal.service === 'visa_only' ? 'تقبّل الله منك' : 'حمدًا لله على السلامة'}</small>
            <h1>شاركنا رأيك في رحلتك</h1>
            <p>رأيك يهمنا ويساعدنا نخدمك أحسن، ويساعد غيرك يختار عن معرفة.</p>
            <a className="btn" href={settings.review_url} target="_blank" rel="noopener noreferrer">اكتب رأيك على خرائط جوجل</a>
            {settings.whatsapp_channel && <a className="p-channel" href={settings.whatsapp_channel} target="_blank" rel="noopener noreferrer">تابع قناتنا لمواعيد الرحلات القادمة</a>}
          </section>
        ) : step ? (
          <section className={`p-next ${step.kind}`} aria-live="polite">
            <small>{step.kind === 'ready' ? 'حجزك جاهز' : 'خطوتك التالية'}</small>
            <h1>{step.title}</h1>
            <p>{step.kind === 'pay' ? (portal.paid > 0 ? 'مقعدك ثابت بالعربون. أكمل الباقي قبل السفر.' : holdText || 'ادفع عربونًا أو المبلغ كله ليثبت مقعدك.')
              : step.kind === 'wait' ? 'استلمنا إيصالك، ونبلغك حين يتأكد.'
              : step.kind === 'docs' ? 'صوّرها بجوالك وارفعها من الأسفل.'
              : portal.service === 'visa_only' ? 'نبلغك على واتساب حين تصدر التأشيرة.' : `نراك ${dayLabel(portal.trip.depart_date)} في مقر الحملة بإذن الله.`}</p>
            {step.kind === 'pay' && <Link className="btn" href="/pay">طريقة الدفع</Link>}
            {step.kind === 'docs' && <a className="btn" href="#docs">ارفع الآن</a>}
          </section>
        ) : <p className="p-closed">{state.text}</p>}

        <div className="p-sum">
          <p><b>{portal.trip.name}</b> · {dateRange(portal.trip.depart_date, portal.trip.return_date)}</p>
          <p className="soft">{serviceLabel(portal.service)}{portal.service !== 'visa_only' ? ` · ${portal.room_type ? roomLabel(portal.room_type) : 'الغرفة يحددها المكتب'}` : ''} · {portal.pilgrims.length > 1 ? `${portal.pilgrims.length} أفراد` : 'فرد واحد'}</p>
          <dl>
            <div><dt>الإجمالي</dt><dd>{portal.amount != null ? money(portal.amount) : '—'}</dd></div>
            <div><dt>المدفوع</dt><dd>{money(portal.paid)}</dd></div>
            <div><dt>المتبقي</dt><dd className={portal.remaining ? 'due' : undefined}>{portal.remaining != null ? money(portal.remaining) : '—'}</dd></div>
          </dl>
        </div>

        {wallet && <PortalWallet wallet={wallet} bookingId={portal.id} number={portal.number} service={portal.service} trip={portal.trip} settings={settings} />}

        {live && (
          <details className="p-docs" id="docs" open={!docsDone}>
            <summary>{docsDone ? <>المستندات كاملة <span aria-hidden="true">✓</span></> : 'المستندات المطلوبة'}<small>{docsDone ? 'عرض أو تغيير' : `${missing.length} ${missing.length === 1 ? 'صورة' : 'صور'} باقية`}</small></summary>
            <DocumentUploads bookingId={portal.id} pilgrims={portal.pilgrims.map(({ id, name_ar, resident, ownVisa }) => ({ id, name_ar, resident, ownVisa }))} initial={initial} notes={notes} />
          </details>
        )}

        <a className="back wide" href={`https://wa.me/${digits}?text=${encodeURIComponent(`السلام عليكم، أستفسر عن الحجز رقم ${portal.number}`)}`}>اسأل المكتب على واتساب</a>
        <PortalLogout />
      </main>
      <SiteFooter settings={settings} />
    </>
  )
}
