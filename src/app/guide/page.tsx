import type { Metadata } from 'next'
import Link from 'next/link'
import { GuideChecklist } from '@/components/GuideChecklist'
import { GuideHub } from '@/components/GuideHub'
import { GuideTrip } from '@/components/GuideTrip'
import { PrayerTimes } from '@/components/PrayerTimes'
import { SiteFooter } from '@/components/SiteFooter'
import { getDb } from '@/lib/env'
import { APPS, CHECKLIST, DUAS, FORBIDDEN, MISTAKES, NUMBERS, quranExcerpt, STEPS } from '@/lib/guide'
import { getSettings } from '@/lib/trips'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'دليل المعتمر',
  description: 'خطوات العمرة، والأدعية الواردة بمصادرها، وقائمة التجهيز، وتطبيقات المعتمر وأرقام الطوارئ.',
}

const SECTIONS = [
  ['steps', 'خطوات العمرة'],
  ['duas', 'الأدعية'],
  ['ready', 'قبل السفر'],
  ['ihram', 'محظورات الإحرام'],
  ['madinah', 'المدينة والروضة'],
  ['apps', 'التطبيقات'],
  ['numbers', 'أرقام مهمة'],
] as const

function Ayah({ k }: { k: string }) {
  const q = quranExcerpt(k)
  return (
    <figure className="g-ayah">
      <blockquote lang="ar">﴿{q.text}﴾</blockquote>
      <figcaption>[{q.ref}]</figcaption>
    </figure>
  )
}

export default async function GuidePage() {
  const s = await getSettings(await getDb())
  const digits = (s.phone ?? '').replace(/\D/g, '')
  const byKey = Object.fromEntries(DUAS.map((d) => [d.key, d]))

  return (
    <div className="home guide">
      <header className="h-top">
        <Link href="/" className="h-brand"><img src="/media/emblem.jpg" alt="" width={34} height={35} /><span>حملة سراج الحرمين</span></Link>
        <Link className="h-pill" href="/login">حجزي</Link>
      </header>

      <div className="g-head">
        <h1>دليل المعتمر</h1>
        <p>ما تحتاجه من التجهيز حتى التحلل: الخطوات بترتيبها، والأذكار الواردة بمصادرها، والتطبيقات والأرقام. يعمل الدليل ورفيق العمرة بلا إنترنت بعد أول فتح.</p>
      </div>

      <GuideHub checklistTotal={CHECKLIST.reduce((n, g) => n + g.items.length, 0)} />
      <GuideTrip officePhone={s.phone ?? ''} />
      <PrayerTimes />

      <nav className="g-nav" aria-label="أقسام الدليل">
        {SECTIONS.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
      </nav>

      <main className="g-body">
        <section id="steps" className="h-sec">
          <h2>خطوات العمرة</h2>
          <ol className="g-steps">
            {STEPS.map((st) => (
              <li key={st.title}>
                <h3>{st.title}</h3>
                {st.body.map((p) => <p key={p}>{p}</p>)}
                {st.quran && <Ayah k={st.quran} />}
                {st.say && byKey[st.say] && (
                  <div className="g-say"><b>{byKey[st.say].text}</b><small>{byKey[st.say].source}</small></div>
                )}
              </li>
            ))}
          </ol>
          <p className="h-note">العمرة أركانها: الإحرام، والطواف، والسعي. والحلق أو التقصير واجب. وإن أشكل عليك أمر فاسأل مشرف الحملة قبل أن تجتهد.</p>
        </section>

        <section id="duas" className="h-sec">
          <h2>أدعية وأذكار واردة</h2>
          <p className="h-note">اقتصرنا على ما ثبت بنصه في الصحيحين أو أحدهما، وما سوى ذلك فادعُ فيه بما شئت وبلغتك. <Link href="/guide/duas">افتحها بخط كبير</Link></p>
          <div className="g-duas">
            {DUAS.map((d) => (
              <article key={d.key} className="g-dua">
                <span>{d.when}</span>
                <p>{d.text}</p>
                <small>{d.source}</small>
              </article>
            ))}
          </div>
        </section>

        <section id="ready" className="h-sec">
          <h2>قبل السفر: قائمة التجهيز</h2>
          <p className="h-note">علّم على ما جهّزته، وتبقى العلامات محفوظة على جوالك.</p>
          <GuideChecklist groups={CHECKLIST} />
        </section>

        <section id="ihram" className="h-sec">
          <h2>محظورات الإحرام</h2>
          <p className="h-note">تبدأ من نية الدخول في العمرة عند الميقات، وتنتهي بالحلق أو التقصير.</p>
          <ul className="g-list">{FORBIDDEN.map((f) => <li key={f}>{f}</li>)}</ul>
          <h3 className="g-sub">أخطاء شائعة نتجنبها</h3>
          <ul className="g-list warn">{MISTAKES.map((m) => <li key={m}>{m}</li>)}</ul>
        </section>

        <section id="madinah" className="h-sec">
          <h2>المدينة المنورة والروضة الشريفة</h2>
          <div className="g-card">
            <p>زيارة المسجد النبوي سنّة مستقلة، وليست من أعمال العمرة ولا شرطًا لصحتها. يدخل الزائر المسجد بدعاء دخول المسجد، ويصلي فيه، ثم يسلّم على النبي ﷺ وعلى صاحبيه رضي الله عنهما بأدب وسكينة.</p>
            <p><b>الصلاة في الروضة الشريفة تحتاج إلى تصريح</b> يُحجز مجانًا من تطبيق نسك، وللرجال مواعيد وللنساء مواعيد أخرى. افتح التطبيق مبكرًا قبل وصولك إلى المدينة، فالمواعيد تنفد سريعًا، ولا تدفع لأحد مقابل حجزها.</p>
          </div>
        </section>

        <section id="apps" className="h-sec">
          <h2>تطبيقات تحتاجها</h2>
          <div className="g-apps">
            {APPS.map((a) => (
              <article key={a.name} className="g-app">
                <h3>{a.name}{a.official && <em>رسمي</em>}</h3>
                <p>{a.what}</p>
                <div>{a.links.map((l) => <a key={l.href} href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>)}</div>
              </article>
            ))}
          </div>
          <p className="h-note">ثبّت «نسك» واربط تأشيرتك به فور صدورها، لا يوم الوصول. وإن لم تجد رابطًا لجوالك فابحث عن اسم التطبيق في متجره.</p>
        </section>

        <section id="numbers" className="h-sec">
          <h2>أرقام مهمة</h2>
          <ul className="g-nums">
            {digits && <li className="ours"><span>مكتب الحملة</span><a href={`tel:+${digits}`} dir="ltr">+{digits}</a></li>}
            {NUMBERS.map((n) => <li key={n.number}><span>{n.label}</span><a href={`tel:${n.number}`} dir="ltr">{n.number}</a></li>)}
          </ul>
          {digits && <a className="h-btn g-wa" href={`https://wa.me/${digits}?text=${encodeURIComponent('السلام عليكم، عندي سؤال عن العمرة')}`}>اسأل الحملة على واتساب</a>}
        </section>

        <p className="g-src">مراجعنا: صحيحا البخاري ومسلم، و<a href="https://haj.gov.sa" target="_blank" rel="noopener noreferrer">دليل العمرة والزيارة من وزارة الحج والعمرة</a>. نص القرآن الكريم بالرسم العثماني من مشروع تنزيل.</p>
      </main>

      <SiteFooter settings={s} />
    </div>
  )
}
