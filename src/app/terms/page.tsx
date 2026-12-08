import type { Metadata } from 'next'
import { SiteFooter } from '@/components/SiteFooter'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getDb } from '@/lib/env'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'الشروط وسياسة الإلغاء' }

// Hidden until the campaign settles its cancellation and refund policy: the draft still has blanks, and the
// signed contract has no such terms yet. Set to true once the text is final.
const PUBLISHED = false

export default async function TermsPage() {
  if (!PUBLISHED) notFound()
  const settings = await getSettings(await getDb())
  const phone = settings.phone ?? ''
  return (
    <div className="home acc acc-page">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/login">حجزي</Link>
      </header>
      <div className="acc-head">
        <h1>الشروط وسياسة الإلغاء</h1>
        <p>ما يلزمنا ويلزمك في الحجز والدفع والإلغاء والسفر.</p>
      </div>
      <main className="page-narrow">
        <p className="draft-note">مسودة للمراجعة: البنود بين الأقواس تحددها إدارة الحملة قبل النشر.</p>

        <h2 className="h">الحجز والدفع</h2>
        <ul>
          <li>يُحجز المقعد عند إتمام التسجيل، ويُؤكَّد بعد استلام المبلغ.</li>
          <li>الدفع عبر «فورًا» أو نقدًا في مكتب الحملة.</li>
          <li>لكل رحلة مهلة للدفع تُذكر عند التسجيل. دفع عربون يثبّت المقعد، والحجز الذي تنتهي مهلته بلا دفع قد يُلغى.</li>
        </ul>

        <h2 className="h">الإلغاء والاسترداد</h2>
        <ul>
          <li>الإلغاء قبل السفر بأكثر من [عدد] أيام: يُستردّ [نسبة]% من المبلغ.</li>
          <li>الإلغاء خلال [عدد] أيام من السفر: يُستردّ [نسبة]%.</li>
          <li>بعد إصدار التأشيرة: رسوم التأشيرة [تُستردّ / لا تُستردّ].</li>
          <li>إن ألغت الحملة الرحلة يُستردّ المبلغ كاملًا.</li>
        </ul>

        <h2 className="h">التأشيرة والمستندات</h2>
        <ul>
          <li>يجب أن يكون الجواز ساريًا 6 أشهر على الأقل من تاريخ السفر.</li>
          <li>المطلوب لكل فرد: صورة الجواز، صورة الإقامة، وصورة شخصية بخلفية بيضاء.</li>
          <li>إصدار التأشيرة قرار الجهات السعودية المختصة. عند الرفض: [سياسة الاسترداد عند رفض التأشيرة].</li>
        </ul>

        <h2 className="h">السكن والنقل</h2>
        <ul>
          <li>السكن في غرف رباعية أو خماسية مشتركة يحددها مكتب الحملة، وتُسكَّن العائلة الواحدة معًا قدر الإمكان.</li>
          <li>الفندق المعلن قد يُستبدل بفندق من المستوى نفسه، ونبلّغك قبل السفر.</li>
          <li>يلتزم المعتمر بموعد ومكان التجمع، والحافلة لا تنتظر المتأخرين أكثر من [مدة].</li>
        </ul>

        <h2 className="h">بياناتك</h2>
        <ul>
          <li>نستخدم بياناتك ومستنداتك لتنظيم رحلتك واستخراج تأشيرتك فقط.</li>
          <li>لا يطّلع عليها إلا موظفو الحملة، وتُحذف صور المستندات بعد انتهاء الرحلة بـ[مدة].</li>
        </ul>

        <h2 className="h">التواصل</h2>
        <p style={{ margin: '6px 0 0' }}>
          حملة سراج الحرمين للعمرة · رقم القيد لدى وزارة الأوقاف والشؤون الإسلامية {settings.license_no}<br />
          <a href={`tel:+${phone.replace(/\D/g, '')}`} dir="ltr">{phone}</a> · {settings.office_address}
        </p>
      </main>
      <SiteFooter settings={settings} />
    </div>
  )
}
