import { brand } from '@/lib/brand'
import Link from 'next/link'
import { getDb } from '@/lib/env'
import { money } from '@/lib/format'
import { verifyPaper } from '@/lib/papers'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'التحقق من ورقة', robots: { index: false, follow: false } }

const day = (iso: string) => new Date(iso).toLocaleDateString('ar-QA-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Qatar' })

/** Where a paper's QR leads: says whether the paper is genuine, with as little personal detail as possible. */
export default async function VerifyPage({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params
  const db = await getDb()
  const [v, settings] = await Promise.all([/^[\w-]{8,64}$/.test(id) ? verifyPaper(db, kind, id) : null, getSettings(db)])
  const digits = (settings.phone ?? '').replace(/\D/g, '')
  return (
    <main className="verify">
      <img src="/media/emblem.jpg" alt="" width={72} height={75} />
      <p className="verify-org">{brand(settings).name_ar}</p>
      {!v && (
        <section className="verify-card bad">
          <h1>لم نجد هذه الورقة</h1>
          <p>الرمز لا يطابق أي ورقة صادرة من الحملة. تواصل مع المكتب للتأكد.</p>
        </section>
      )}
      {v && (
        <section className={`verify-card ${v.state === 'valid' ? 'ok' : 'bad'}`}>
          <h1>{v.state === 'valid' ? `${v.title} صادر من الحملة` : `${v.title}: الحجز ملغي`}</h1>
          <dl>
            <div><dt>الرقم</dt><dd dir="ltr">{v.number}</dd></div>
            <div><dt>التاريخ</dt><dd>{day(v.date)}</dd></div>
            <div><dt>الاسم</dt><dd>{v.name}</dd></div>
            {v.trip && <div><dt>الرحلة</dt><dd>{v.trip}</dd></div>}
            {v.amount != null && <div><dt>المبلغ</dt><dd>{money(v.amount)} ريال</dd></div>}
            {v.held != null && <div><dt>عند المكتب الآن</dt><dd>{v.held ? `${v.held} ${v.held === 1 ? 'مستند' : 'مستندات'}` : 'سُلِّمت كلها لأصحابها'}</dd></div>}
          </dl>
          <p className="reg-hint">تظهر هنا بيانات مختصرة فقط حفاظًا على خصوصية المعتمر.</p>
        </section>
      )}
      {digits && <a className="back" href={`https://wa.me/${digits}`}>تواصل مع المكتب</a>}
      <Link className="adm-link" href="/">الموقع الرئيسي</Link>
    </main>
  )
}
